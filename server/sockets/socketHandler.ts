import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User, { IUser } from "../models/User.js";
import Team from "../models/Team.js";
import Message from "../models/Message.js";
import Conversation from "../models/Conversation.js";
import {
  addOnlineUser,
  removeOnlineUser,
  listOnlineUserIds,
  validateChatMessage,
} from "../utils/presence.js";
import {
  isIdInList,
  extractSocketToken,
} from "../utils/chatAuth.js";
import { createAndEmit } from "../controllers/notificationController.js";

interface AuthSocket extends Socket {
  user: IUser;
}

const onlineUsers = new Map<string, Set<string>>();

export function getOnlineUsers(): string[] {
  return listOnlineUserIds(onlineUsers);
}

export function isOnline(userId: string): boolean {
  const s = onlineUsers.get(userId);
  return Boolean(s && s.size > 0);
}

let ioRef: Server | null = null;

export function getIO(): Server | null {
  return ioRef;
}

async function assertTeamMember(
  teamId: string,
  userId: string,
): Promise<boolean> {
  if (!mongoose.isValidObjectId(teamId)) return false;
  const team = await Team.findById(teamId).select("members").lean();
  if (!team) return false;
  return isIdInList(team.members ?? [], userId);
}

async function assertConversationParticipant(
  conversationId: string,
  userId: string,
): Promise<boolean> {
  if (!mongoose.isValidObjectId(conversationId)) return false;
  const conv = await Conversation.findById(conversationId)
    .select("participants")
    .lean();
  if (!conv) return false;
  return isIdInList(conv.participants ?? [], userId);
}

/**
 * Attach Socket.IO with JWT handshake auth.
 * Room joins and messages always verify membership/participation server-side.
 */
export function attachSocketIO(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL ?? "*",
      methods: ["GET", "POST"],
      credentials: true,
    },
    pingTimeout: 60_000,
    pingInterval: 25_000,
  });

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken({
        auth: socket.handshake.auth as Record<string, unknown>,
        headers: socket.handshake.headers as Record<string, unknown>,
      });

      if (!token) return next(new Error("Authentication error: token missing"));

      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as {
        userId: string;
      };

      const user = await User.findById(decoded.userId).select("-password");
      if (!user) return next(new Error("Authentication error: user not found"));

      (socket as AuthSocket).user = user;
      next();
    } catch {
      next(new Error("Authentication error: invalid token"));
    }
  });

  io.on("connection", (rawSocket) => {
    const socket = rawSocket as AuthSocket;
    const userId = String(socket.user._id);

    socket.join(`user:${userId}`);
    const becameOnline = addOnlineUser(onlineUsers, userId, socket.id);

    if (becameOnline) {
      io.emit("userOnline", {
        userId,
        name: socket.user.name,
        avatar: socket.user.avatar,
        onlineAt: new Date().toISOString(),
      });
    }

    // Snapshot so clients don't wait forever for future presence events
    socket.emit("presence:snapshot", {
      onlineUserIds: listOnlineUserIds(onlineUsers),
    });

    /* ── Team room (authorized) ─────────────────────────────────────────── */

    socket.on("joinRoom", async ({ teamId }: { teamId?: string }) => {
      if (!teamId) return;
      const ok = await assertTeamMember(teamId, userId);
      if (!ok) {
        socket.emit("error", { message: "Not a team member" });
        return;
      }
      socket.join(`team:${teamId}`);
    });

    socket.on("leaveRoom", ({ teamId }: { teamId?: string }) => {
      if (!teamId) return;
      socket.leave(`team:${teamId}`);
    });

    socket.on(
      "sendMessage",
      async ({ teamId, message }: { teamId?: string; message?: string }) => {
        const text = validateChatMessage(message);
        if (!teamId || !text) {
          socket.emit("error", { message: "Invalid message" });
          return;
        }

        const ok = await assertTeamMember(teamId, userId);
        if (!ok) {
          socket.emit("error", { message: "Not a team member" });
          return;
        }

        try {
          const timestamp = new Date();
          const saved = await Message.create({
            team_id: teamId,
            sender_id: userId,
            message: text,
            timestamp,
            readBy: [userId],
          });

          const payload = {
            _id: saved._id,
            team_id: teamId,
            sender_id: userId,
            senderName: socket.user.name,
            senderAvatar: socket.user.avatar ?? "",
            message: saved.message,
            timestamp: saved.timestamp.toISOString(),
          };

          io.to(`team:${teamId}`).emit("receiveMessage", payload);
          // Team room receives realtime only — avoid notification spam for active chatters
        } catch (err) {
          console.error("[socket] sendMessage error:", err);
          socket.emit("error", { message: "Failed to send message" });
        }
      },
    );

    socket.on("typing:start", async (payload: {
      teamId?: string;
      conversationId?: string;
    }) => {
      if (payload.teamId) {
        if (!(await assertTeamMember(payload.teamId, userId))) return;
        socket.to(`team:${payload.teamId}`).emit("typing:start", {
          userId,
          name: socket.user.name,
          teamId: payload.teamId,
        });
        return;
      }
      if (payload.conversationId) {
        if (
          !(await assertConversationParticipant(payload.conversationId, userId))
        )
          return;
        socket
          .to(`conversation:${payload.conversationId}`)
          .emit("typing:start", {
            userId,
            name: socket.user.name,
            conversationId: payload.conversationId,
          });
      }
    });

    socket.on("typing:stop", async (payload: {
      teamId?: string;
      conversationId?: string;
    }) => {
      if (payload.teamId) {
        if (!(await assertTeamMember(payload.teamId, userId))) return;
        socket.to(`team:${payload.teamId}`).emit("typing:stop", {
          userId,
          teamId: payload.teamId,
        });
        return;
      }
      if (payload.conversationId) {
        if (
          !(await assertConversationParticipant(payload.conversationId, userId))
        )
          return;
        socket
          .to(`conversation:${payload.conversationId}`)
          .emit("typing:stop", {
            userId,
            conversationId: payload.conversationId,
          });
      }
    });

    /* ── Direct conversation rooms ──────────────────────────────────────── */

    socket.on(
      "joinConversation",
      async ({ conversationId }: { conversationId?: string }) => {
        if (!conversationId) return;
        const ok = await assertConversationParticipant(conversationId, userId);
        if (!ok) {
          socket.emit("error", { message: "Not a conversation participant" });
          return;
        }
        socket.join(`conversation:${conversationId}`);
      },
    );

    socket.on(
      "leaveConversation",
      ({ conversationId }: { conversationId?: string }) => {
        if (!conversationId) return;
        socket.leave(`conversation:${conversationId}`);
      },
    );

    socket.on(
      "sendDirectMessage",
      async ({
        conversationId,
        message,
      }: {
        conversationId?: string;
        message?: string;
      }) => {
        const text = validateChatMessage(message);
        if (!conversationId || !text) {
          socket.emit("error", { message: "Invalid message" });
          return;
        }

        const ok = await assertConversationParticipant(conversationId, userId);
        if (!ok) {
          socket.emit("error", { message: "Not a conversation participant" });
          return;
        }

        try {
          const conversation = await Conversation.findById(conversationId);
          if (!conversation) {
            socket.emit("error", { message: "Conversation not found" });
            return;
          }

          const saved = await Message.create({
            conversation_id: conversation._id,
            sender_id: userId,
            message: text,
            timestamp: new Date(),
            readBy: [userId],
          });

          conversation.lastMessage = text.slice(0, 200);
          conversation.lastMessageAt = saved.timestamp;
          conversation.lastSenderId =
            socket.user._id as typeof conversation.lastSenderId;

          for (const p of conversation.participants) {
            const pid = String(p);
            if (pid === userId) conversation.unread.set(pid, 0);
            else
              conversation.unread.set(
                pid,
                (conversation.unread.get(pid) ?? 0) + 1,
              );
          }
          await conversation.save();

          const payload = {
            _id: saved._id,
            conversation_id: String(conversation._id),
            sender_id: userId,
            senderName: socket.user.name,
            senderAvatar: socket.user.avatar ?? "",
            message: saved.message,
            timestamp: saved.timestamp.toISOString(),
          };

          io.to(`conversation:${conversationId}`).emit(
            "receiveDirectMessage",
            payload,
          );

          for (const p of conversation.participants) {
            const pid = String(p);
            if (pid === userId) continue;
            io.to(`user:${pid}`).emit("conversationUpdated", {
              conversationId: String(conversation._id),
              lastMessage: conversation.lastMessage,
              lastMessageAt: conversation.lastMessageAt?.toISOString(),
              unreadCount: conversation.unread.get(pid) ?? 0,
              senderId: userId,
            });
            await createAndEmit({
              recipient: pid,
              sender: userId,
              type: "new_message",
              message: `${socket.user.name}: ${text.slice(0, 80)}`,
            });
          }
        } catch (err) {
          console.error("[socket] sendDirectMessage error:", err);
          socket.emit("error", { message: "Failed to send message" });
        }
      },
    );

    socket.on("disconnect", () => {
      const wentOffline = removeOnlineUser(onlineUsers, userId, socket.id);
      if (wentOffline) {
        io.emit("userOffline", {
          userId,
          offlineAt: new Date().toISOString(),
        });
      }
    });
  });

  ioRef = io;
  return io;
}

/** Exported for unit tests */
export const __test = {
  assertTeamMember,
  assertConversationParticipant,
  onlineUsers,
};
