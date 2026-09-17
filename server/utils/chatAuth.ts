import mongoose from "mongoose";

/** Membership check against an id list (team members / conversation participants). */
export function isIdInList(
  ids: unknown[] | undefined | null,
  userId: string,
): boolean {
  if (!ids?.length) return false;
  return ids.some((m) => {
    if (m && typeof m === "object" && "_id" in (m as object)) {
      return String((m as { _id: unknown })._id) === userId;
    }
    return String(m) === userId;
  });
}

export function rejectSelfConversation(
  meId: string,
  otherId: string,
): string | null {
  if (!mongoose.isValidObjectId(meId) || !mongoose.isValidObjectId(otherId)) {
    return "Invalid user id";
  }
  if (String(meId) === String(otherId)) {
    return "Cannot start a conversation with yourself";
  }
  return null;
}

export function teamRoom(teamId: string): string {
  return `team:${teamId}`;
}

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function conversationRoom(conversationId: string): string {
  return `conversation:${conversationId}`;
}

/** Socket handshake token extraction (mirrors socketHandler). */
export function extractSocketToken(handshake: {
  auth?: Record<string, unknown>;
  headers?: Record<string, unknown>;
}): string | null {
  const fromAuth = handshake.auth?.token;
  if (typeof fromAuth === "string" && fromAuth) return fromAuth;
  const authHeader = handshake.headers?.authorization;
  if (typeof authHeader === "string") {
    const parts = authHeader.split(" ");
    if (parts[0]?.toLowerCase() === "bearer" && parts[1]) return parts[1];
  }
  return null;
}
