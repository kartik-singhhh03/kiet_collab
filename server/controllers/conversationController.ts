import { Request, Response } from "express";
import mongoose from "mongoose";
import Conversation, { directPairKey } from "../models/Conversation.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validateChatMessage } from "../utils/presence.js";
import { createAndEmit } from "./notificationController.js";
import { getIO } from "../sockets/socketHandler.js";

const PARTICIPANT_SELECT = "name avatar availability_status";

function isParticipant(
  conversation: { participants: unknown[] },
  userId: string,
): boolean {
  return conversation.participants.some((p) => {
    if (p && typeof p === "object" && "_id" in (p as object)) {
      return String((p as { _id: unknown })._id) === userId;
    }
    return String(p) === userId;
  });
}

function unreadFor(
  conv: { unread?: Map<string, number> | Record<string, number> },
  userId: string,
): number {
  if (!conv.unread) return 0;
  if (conv.unread instanceof Map) return Number(conv.unread.get(userId) ?? 0);
  return Number((conv.unread as Record<string, number>)[userId] ?? 0);
}

function toPublicConversation(
  conv: Record<string, unknown>,
  viewerId: string,
) {
  const id = String(conv._id ?? conv.id ?? "");
  return {
    ...conv,
    id,
    _id: id,
    unreadCount: unreadFor(
      conv as { unread?: Map<string, number> },
      viewerId,
    ),
  };
}

/* ─── GET /api/conversations ───────────────────────────────────────────────── */

export const listConversations = asyncHandler(
  async (req: Request, res: Response) => {
    const uid = req.user!._id;
    const conversations = await Conversation.find({
      type: "direct",
      participants: uid,
    })
      .populate("participants", PARTICIPANT_SELECT)
      .populate("lastSenderId", "name avatar")
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean();

    sendSuccess(res, {
      data: conversations.map((c) =>
        toPublicConversation(c as Record<string, unknown>, String(uid)),
      ),
      count: conversations.length,
    });
  },
);

/* ─── POST /api/conversations/direct ───────────────────────────────────────── */

export const startDirectConversation = asyncHandler(
  async (req: Request, res: Response) => {
    const { userId } = req.body ?? {};
    if (!userId || !mongoose.isValidObjectId(String(userId))) {
      return sendError(res, "Valid userId is required");
    }
    const otherId = String(userId);
    const me = String(req.user!._id);
    if (otherId === me) {
      return sendError(res, "Cannot start a conversation with yourself", 400);
    }

    const other = await User.findById(otherId).select("_id name");
    if (!other) return sendError(res, "User not found", 404);

    const pairKey = directPairKey(me, otherId);
    let conversation = await Conversation.findOne({ type: "direct", pairKey });
    if (!conversation) {
      try {
        conversation = await Conversation.create({
          type: "direct",
          participants: [req.user!._id, other._id],
          pairKey,
          unread: new Map([
            [me, 0],
            [otherId, 0],
          ]),
        });
      } catch (err: unknown) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code: number }).code === 11000
        ) {
          conversation = await Conversation.findOne({ type: "direct", pairKey });
        } else {
          throw err;
        }
      }
    }

    if (!conversation) return sendError(res, "Unable to create conversation", 500);

    const populated = await Conversation.findById(conversation._id)
      .populate("participants", PARTICIPANT_SELECT)
      .lean();

    sendSuccess(
      res,
      {
        data: toPublicConversation(
          populated as Record<string, unknown>,
          me,
        ),
      },
      conversation.createdAt.getTime() === conversation.updatedAt.getTime()
        ? 201
        : 200,
    );
  },
);

/* ─── GET /api/conversations/:id ───────────────────────────────────────────── */

export const getConversation = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid conversation id", 400);
    }
    const conversation = await Conversation.findById(req.params.id)
      .populate("participants", PARTICIPANT_SELECT)
      .lean();
    if (!conversation) return sendError(res, "Conversation not found", 404);

    if (!isParticipant(conversation, String(req.user!._id))) {
      return sendError(res, "Access denied", 403);
    }

    sendSuccess(res, {
      data: toPublicConversation(
        conversation as Record<string, unknown>,
        String(req.user!._id),
      ),
    });
  },
);

/* ─── GET /api/conversations/:id/messages ──────────────────────────────────── */

export const getConversationMessages = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid conversation id", 400);
    }
    const conversation = await Conversation.findById(req.params.id).lean();
    if (!conversation) return sendError(res, "Conversation not found", 404);
    if (!isParticipant(conversation, String(req.user!._id))) {
      return sendError(res, "Access denied", 403);
    }

    const limit = Math.min(
      100,
      Math.max(1, parseInt(String(req.query.limit ?? "50"), 10) || 50),
    );
    const before = req.query.before
      ? new Date(String(req.query.before))
      : undefined;

    const filter: Record<string, unknown> = {
      conversation_id: conversation._id,
    };
    if (before && !Number.isNaN(before.getTime())) {
      filter.timestamp = { $lt: before };
    }

    const messages = await Message.find(filter)
      .populate("sender_id", "name avatar")
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    // Return chronological ascending for UI
    messages.reverse();

    sendSuccess(res, {
      data: messages,
      meta: { limit, hasMore: messages.length === limit },
    });
  },
);

/* ─── POST /api/conversations/:id/messages ─────────────────────────────────── */

export const postConversationMessage = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid conversation id", 400);
    }
    const text = validateChatMessage(req.body?.message);
    if (!text) return sendError(res, "Valid message is required", 400);

    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) return sendError(res, "Conversation not found", 404);
    if (!isParticipant(conversation, String(req.user!._id))) {
      return sendError(res, "Access denied", 403);
    }

    const saved = await Message.create({
      conversation_id: conversation._id,
      sender_id: req.user!._id,
      message: text,
      timestamp: new Date(),
      readBy: [req.user!._id],
    });

    conversation.lastMessage = text.slice(0, 200);
    conversation.lastMessageAt = saved.timestamp;
    conversation.lastSenderId = req.user!._id as typeof conversation.lastSenderId;

    for (const p of conversation.participants) {
      const pid = String(p);
      if (pid === String(req.user!._id)) {
        conversation.unread.set(pid, 0);
      } else {
        conversation.unread.set(
          pid,
          (conversation.unread.get(pid) ?? 0) + 1,
        );
      }
    }
    await conversation.save();

    const payload = {
      _id: saved._id,
      conversation_id: String(conversation._id),
      sender_id: String(req.user!._id),
      senderName: req.user!.name,
      senderAvatar: req.user!.avatar ?? "",
      message: saved.message,
      timestamp: saved.timestamp.toISOString(),
    };

    const io = getIO();
    if (io) {
      io.to(`conversation:${String(conversation._id)}`).emit(
        "receiveDirectMessage",
        payload,
      );
      for (const p of conversation.participants) {
        const pid = String(p);
        if (pid === String(req.user!._id)) continue;
        io.to(`user:${pid}`).emit("conversationUpdated", {
          conversationId: String(conversation._id),
          lastMessage: conversation.lastMessage,
          lastMessageAt: conversation.lastMessageAt?.toISOString(),
          unreadCount: conversation.unread.get(pid) ?? 0,
          senderId: String(req.user!._id),
        });
        await createAndEmit({
          recipient: pid,
          sender: String(req.user!._id),
          type: "new_message",
          message: `${req.user!.name}: ${text.slice(0, 80)}`,
          related_team: null,
          related_event: null,
        });
      }
    }

    sendSuccess(res, { data: payload }, 201);
  },
);

/* ─── PATCH /api/conversations/:id/read ────────────────────────────────────── */

export const markConversationRead = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid conversation id", 400);
    }
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) return sendError(res, "Conversation not found", 404);
    if (!isParticipant(conversation, String(req.user!._id))) {
      return sendError(res, "Access denied", 403);
    }

    const uid = String(req.user!._id);
    conversation.unread.set(uid, 0);
    await conversation.save();

    await Message.updateMany(
      {
        conversation_id: conversation._id,
        sender_id: { $ne: req.user!._id },
        readBy: { $ne: req.user!._id },
      },
      { $addToSet: { readBy: req.user!._id } },
    );

    sendSuccess(res, {
      data: { conversationId: String(conversation._id), unreadCount: 0 },
    });
  },
);
