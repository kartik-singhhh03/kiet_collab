import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MessageSquare, Send, ArrowLeft } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { getSharedSocket } from "../lib/socket";
import {
  listConversations,
  fetchConversationMessages,
  markConversationRead,
  startDirectConversation,
  sendConversationMessageRest,
  otherParticipant,
  type Conversation,
  type ChatMessageRow,
} from "../lib/chat";
import { ApiError, resolveAssetUrl } from "../lib/api";

const B = {
  card: "#FFFFFF",
  dark: "#28292C",
  muted: "#96979A",
  border: "rgba(40,41,44,0.07)",
  bg: "#F3F3F3",
  green: "#38A169",
  shadow: "0 2px 12px rgba(40,41,44,0.06)",
} as const;
const FONT = "'Inter',-apple-system,BlinkMacSystemFont,sans-serif";

function initials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function DirectChatPage({
  initialUserId,
  initialConversationId,
  onClose,
}: {
  initialUserId?: string;
  initialConversationId?: string;
  onClose?: () => void;
} = {}) {
  const { user } = useAuth();
  const meId = String(user?.id ?? "");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState(initialConversationId || "");
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [text, setText] = useState("");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [typingName, setTypingName] = useState("");
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTyping = useRef(false);

  const active = useMemo(
    () => conversations.find((c) => String(c._id ?? c.id) === activeId),
    [conversations, activeId],
  );
  const peer = active ? otherParticipant(active, meId) : null;
  const peerOnline = peer
    ? onlineIds.has(String(peer._id ?? peer.id))
    : false;

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError("");
    try {
      const list = await listConversations();
      setConversations(list);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to load conversations",
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // Open / create conversation from discovery
  useEffect(() => {
    if (!initialUserId || !meId) return;
    let alive = true;
    (async () => {
      try {
        const conv = await startDirectConversation(initialUserId);
        if (!alive) return;
        setActiveId(String(conv._id ?? conv.id));
        await loadList();
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error ? err.message : "Could not start conversation",
          );
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [initialUserId, meId, loadList]);

  const loadMessages = useCallback(async (id: string) => {
    if (!id) return;
    setLoadingMsgs(true);
    try {
      const rows = await fetchConversationMessages(id, { limit: 80 });
      setMessages(rows);
      await markConversationRead(id);
      setConversations((prev) =>
        prev.map((c) =>
          String(c._id ?? c.id) === id ? { ...c, unreadCount: 0 } : c,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load messages",
      );
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (activeId) void loadMessages(activeId);
  }, [activeId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingName]);

  // Socket lifecycle
  useEffect(() => {
    const sock = getSharedSocket();
    if (!sock) return;

    const onSnapshot = (p: { onlineUserIds?: string[] }) => {
      setOnlineIds(new Set(p.onlineUserIds ?? []));
    };
    const onOnline = (p: { userId: string }) => {
      setOnlineIds((prev) => new Set(prev).add(p.userId));
    };
    const onOffline = (p: { userId: string }) => {
      setOnlineIds((prev) => {
        const n = new Set(prev);
        n.delete(p.userId);
        return n;
      });
    };
    const onMsg = (raw: ChatMessageRow) => {
      const cid = String(raw.conversation_id ?? "");
      if (cid && cid === activeId) {
        setMessages((prev) => {
          if (prev.some((m) => m._id === raw._id)) return prev;
          return [...prev, raw];
        });
        void markConversationRead(cid);
      }
      void loadList();
    };
    const onTypingStart = (p: {
      conversationId?: string;
      userId: string;
      name?: string;
    }) => {
      if (p.conversationId === activeId && p.userId !== meId) {
        setTypingName(p.name || "Someone");
      }
    };
    const onTypingStop = (p: { conversationId?: string; userId: string }) => {
      if (p.conversationId === activeId && p.userId !== meId) {
        setTypingName("");
      }
    };
    const onUpdated = () => {
      void loadList();
    };

    const join = () => {
      if (activeId) sock.emit("joinConversation", { conversationId: activeId });
    };

    sock.on("presence:snapshot", onSnapshot);
    sock.on("userOnline", onOnline);
    sock.on("userOffline", onOffline);
    sock.on("receiveDirectMessage", onMsg);
    sock.on("typing:start", onTypingStart);
    sock.on("typing:stop", onTypingStop);
    sock.on("conversationUpdated", onUpdated);
    sock.on("connect", join);
    join();

    return () => {
      if (activeId) {
        sock.emit("leaveConversation", { conversationId: activeId });
        sock.emit("typing:stop", { conversationId: activeId });
      }
      sock.off("presence:snapshot", onSnapshot);
      sock.off("userOnline", onOnline);
      sock.off("userOffline", onOffline);
      sock.off("receiveDirectMessage", onMsg);
      sock.off("typing:start", onTypingStart);
      sock.off("typing:stop", onTypingStop);
      sock.off("conversationUpdated", onUpdated);
      sock.off("connect", join);
    };
  }, [activeId, meId, loadList]);

  const emitTyping = (start: boolean) => {
    const sock = getSharedSocket();
    if (!sock || !activeId) return;
    if (start) {
      if (!isTyping.current) {
        isTyping.current = true;
        sock.emit("typing:start", { conversationId: activeId });
      }
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => {
        isTyping.current = false;
        sock.emit("typing:stop", { conversationId: activeId });
      }, 1500);
    } else {
      isTyping.current = false;
      sock.emit("typing:stop", { conversationId: activeId });
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !activeId || sending) return;
    setSending(true);
    setText("");
    emitTyping(false);
    try {
      const sock = getSharedSocket();
      if (sock?.connected) {
        sock.emit("sendDirectMessage", {
          conversationId: activeId,
          message: body,
        });
      } else {
        const saved = await sendViaRest(activeId, body);
        setMessages((prev) =>
          prev.some((m) => m._id === saved._id) ? prev : [...prev, saved],
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send failed");
      setText(body);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        height: "min(70vh, 640px)",
        background: B.card,
        border: `1px solid ${B.border}`,
        borderRadius: "1.25rem",
        overflow: "hidden",
        boxShadow: B.shadow,
        fontFamily: FONT,
      }}
    >
      {/* Conversation list */}
      <div
        style={{
          width: 260,
          borderRight: `1px solid ${B.border}`,
          display: "flex",
          flexDirection: "column",
          background: B.bg,
        }}
      >
        <div
          style={{
            padding: "1rem",
            borderBottom: `1px solid ${B.border}`,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: B.muted,
              }}
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <MessageSquare size={16} />
          <strong style={{ fontSize: 14 }}>Messages</strong>
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          {loadingList ? (
            <div style={{ padding: 24, textAlign: "center" }}>
              <Loader2
                size={20}
                style={{ animation: "spin 1s linear infinite" }}
              />
            </div>
          ) : conversations.length === 0 ? (
            <p style={{ padding: 16, fontSize: 13, color: B.muted }}>
              No conversations yet. Message someone from Teammates.
            </p>
          ) : (
            conversations.map((c) => {
              const id = String(c._id ?? c.id);
              const o = otherParticipant(c, meId);
              const activeRow = id === activeId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveId(id)}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    padding: "0.85rem 1rem",
                    border: "none",
                    borderBottom: `1px solid ${B.border}`,
                    background: activeRow ? "#fff" : "transparent",
                    cursor: "pointer",
                    fontFamily: FONT,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 13, color: B.dark }}>
                      {o?.name ?? "Conversation"}
                    </span>
                    {(c.unreadCount ?? 0) > 0 && (
                      <span
                        style={{
                          background: B.dark,
                          color: "#fff",
                          borderRadius: 999,
                          fontSize: 10,
                          fontWeight: 800,
                          padding: "0.1rem 0.4rem",
                        }}
                      >
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                  <p
                    style={{
                      margin: "0.25rem 0 0",
                      fontSize: 12,
                      color: B.muted,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {c.lastMessage || "No messages yet"}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Thread */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {!activeId ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: B.muted,
              fontSize: 14,
            }}
          >
            Select a conversation
          </div>
        ) : (
          <>
            <div
              style={{
                padding: "0.9rem 1.1rem",
                borderBottom: `1px solid ${B.border}`,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: B.dark,
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 800,
                  overflow: "hidden",
                }}
              >
                {peer?.avatar ? (
                  <img
                    src={resolveAssetUrl(peer.avatar)}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  initials(peer?.name || "?")
                )}
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14 }}>
                  {peer?.name ?? "Chat"}
                </div>
                <div style={{ fontSize: 12, color: peerOnline ? B.green : B.muted }}>
                  {peerOnline ? "Online" : "Offline"}
                  {peer?.availability_status
                    ? ` · ${peer.availability_status}`
                    : ""}
                </div>
              </div>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "1rem",
                background: "#fafafa",
              }}
            >
              {loadingMsgs ? (
                <Loader2
                  size={22}
                  style={{
                    color: B.muted,
                    animation: "spin 1s linear infinite",
                    display: "block",
                    margin: "2rem auto",
                  }}
                />
              ) : messages.length === 0 ? (
                <p style={{ textAlign: "center", color: B.muted, fontSize: 13 }}>
                  Say hello — start the conversation.
                </p>
              ) : (
                messages.map((m) => {
                  const sid =
                    typeof m.sender_id === "object"
                      ? String(m.sender_id._id)
                      : String(m.sender_id);
                  const mine = sid === meId;
                  const name =
                    typeof m.sender_id === "object"
                      ? m.sender_id.name
                      : m.senderName;
                  return (
                    <div
                      key={m._id}
                      style={{
                        display: "flex",
                        justifyContent: mine ? "flex-end" : "flex-start",
                        marginBottom: 10,
                      }}
                    >
                      <div
                        style={{
                          maxWidth: "75%",
                          background: mine ? B.dark : "#fff",
                          color: mine ? "#fff" : B.dark,
                          borderRadius: 14,
                          padding: "0.55rem 0.8rem",
                          border: mine ? "none" : `1px solid ${B.border}`,
                          fontSize: 13,
                        }}
                      >
                        {!mine && (
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              opacity: 0.7,
                              marginBottom: 2,
                            }}
                          >
                            {name}
                          </div>
                        )}
                        <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                          {m.message}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            opacity: 0.6,
                            marginTop: 4,
                            textAlign: "right",
                          }}
                        >
                          {formatTime(m.timestamp)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              {typingName && (
                <p style={{ fontSize: 12, color: B.muted, fontStyle: "italic" }}>
                  {typingName} is typing…
                </p>
              )}
              <div ref={bottomRef} />
            </div>

            {error && (
              <p style={{ margin: 0, padding: "0.4rem 1rem", color: "#E53E6A", fontSize: 12 }}>
                {error}
              </p>
            )}

            <div
              style={{
                display: "flex",
                gap: 8,
                padding: "0.75rem 1rem",
                borderTop: `1px solid ${B.border}`,
              }}
            >
              <input
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  emitTyping(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                onBlur={() => emitTyping(false)}
                placeholder="Type a message…"
                style={{
                  flex: 1,
                  border: `1.5px solid ${B.border}`,
                  borderRadius: 999,
                  padding: "0.65rem 1rem",
                  fontFamily: FONT,
                  fontSize: 13,
                  outline: "none",
                }}
              />
              <button
                type="button"
                onClick={() => void send()}
                disabled={sending || !text.trim()}
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: "50%",
                  border: "none",
                  background: sending || !text.trim() ? "rgba(40,41,44,0.15)" : B.dark,
                  color: "#fff",
                  cursor: sending || !text.trim() ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Send size={16} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

async function sendViaRest(id: string, message: string) {
  return sendConversationMessageRest(id, message);
}
