import { apiFetch } from "./api";

export interface ChatParticipant {
  _id: string;
  id?: string;
  name: string;
  avatar?: string;
  availability_status?: string;
}

export interface Conversation {
  _id: string;
  id?: string;
  type: "direct" | "team";
  participants: ChatParticipant[];
  lastMessage?: string;
  lastMessageAt?: string;
  lastSenderId?: ChatParticipant | string;
  unreadCount: number;
  updatedAt?: string;
}

export interface ChatMessageRow {
  _id: string;
  conversation_id?: string;
  team_id?: string;
  sender_id:
    | string
    | { _id: string; name?: string; avatar?: string };
  senderName?: string;
  senderAvatar?: string;
  message: string;
  timestamp: string;
}

export async function listConversations(): Promise<Conversation[]> {
  const res = await apiFetch<{ data: Conversation[] }>("/api/conversations");
  return Array.isArray(res.data) ? res.data : [];
}

export async function startDirectConversation(
  userId: string,
): Promise<Conversation> {
  const res = await apiFetch<{ data: Conversation }>(
    "/api/conversations/direct",
    {
      method: "POST",
      body: JSON.stringify({ userId }),
    },
  );
  return res.data;
}

export async function fetchConversation(
  id: string,
): Promise<Conversation> {
  const res = await apiFetch<{ data: Conversation }>(
    `/api/conversations/${id}`,
  );
  return res.data;
}

export async function fetchConversationMessages(
  id: string,
  opts?: { limit?: number; before?: string },
): Promise<ChatMessageRow[]> {
  const q = new URLSearchParams();
  if (opts?.limit) q.set("limit", String(opts.limit));
  if (opts?.before) q.set("before", opts.before);
  const suffix = q.toString() ? `?${q}` : "";
  const res = await apiFetch<{ data: ChatMessageRow[] }>(
    `/api/conversations/${id}/messages${suffix}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

export async function sendConversationMessageRest(
  id: string,
  message: string,
): Promise<ChatMessageRow> {
  const res = await apiFetch<{ data: ChatMessageRow }>(
    `/api/conversations/${id}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ message }),
    },
  );
  return res.data;
}

export async function markConversationRead(id: string): Promise<void> {
  await apiFetch(`/api/conversations/${id}/read`, { method: "PATCH" });
}

export function otherParticipant(
  conv: Conversation,
  meId: string,
): ChatParticipant | null {
  const other = (conv.participants ?? []).find(
    (p) => String(p._id ?? p.id) !== meId,
  );
  return other ?? null;
}
