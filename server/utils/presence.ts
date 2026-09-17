/**
 * Pure presence helpers — unit-testable without Socket.IO.
 * userId → Set of active socketIds
 */

export function addOnlineUser(
  map: Map<string, Set<string>>,
  userId: string,
  socketId: string,
): boolean {
  const wasOffline = !map.has(userId) || map.get(userId)!.size === 0;
  if (!map.has(userId)) map.set(userId, new Set());
  map.get(userId)!.add(socketId);
  return wasOffline;
}

/**
 * Returns true only when the LAST socket for that user is gone.
 */
export function removeOnlineUser(
  map: Map<string, Set<string>>,
  userId: string,
  socketId: string,
): boolean {
  const sockets = map.get(userId);
  if (!sockets) return false;
  sockets.delete(socketId);
  if (sockets.size === 0) {
    map.delete(userId);
    return true;
  }
  return false;
}

export function isUserOnline(
  map: Map<string, Set<string>>,
  userId: string,
): boolean {
  const s = map.get(userId);
  return Boolean(s && s.size > 0);
}

export function listOnlineUserIds(map: Map<string, Set<string>>): string[] {
  return Array.from(map.keys());
}

export function validateChatMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text) return null;
  if (text.length > 2000) return null;
  return text;
}
