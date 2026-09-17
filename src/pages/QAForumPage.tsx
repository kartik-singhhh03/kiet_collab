import { useCallback, useEffect, useRef, useState } from "react";
import {
  Search,
  ChevronUp,
  MessageSquare,
  Tag,
  X,
  Plus,
  Clock,
  Award,
  Send,
  Loader2,
  Lock,
  Trash2,
  Check,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ApiError, resolveAssetUrl } from "../lib/api";
import {
  listForumQuestions,
  fetchForumQuestion,
  createForumQuestion,
  upvoteForumQuestion,
  upvoteForumAnswer,
  addForumAnswer,
  acceptForumAnswer,
  deleteForumQuestion,
  deleteForumAnswer,
  closeForumQuestion,
  reopenForumQuestion,
  authorName,
  authorIdOf,
  authorRep,
  type ForumQuestion,
  type ForumAnswer,
} from "../lib/forum";

const B = {
  bg: "#F3F3F3",
  card: "#FFFFFF",
  dark: "#28292C",
  muted: "#96979A",
  border: "rgba(40,41,44,0.07)",
  active: "rgba(40,41,44,0.05)",
  shadow: "0 2px 12px rgba(40,41,44,0.06)",
  green: "#059669",
} as const;
const FONT = "'Inter',-apple-system,BlinkMacSystemFont,sans-serif";

const CSS = `
.qa-fade{animation:qaFade .35s cubic-bezier(.4,0,.2,1) both}
@keyframes qaFade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
.qa-card{transition:box-shadow .2s,border-color .2s;cursor:pointer}
.qa-card:hover{box-shadow:0 10px 32px rgba(40,41,44,0.1)!important;border-color:rgba(40,41,44,0.13)!important}
.qa-upvote{transition:background .15s,transform .13s,color .15s}
.qa-upvote:hover{background:rgba(40,41,44,0.07)!important;transform:translateY(-1px)}
.qa-upvote.active{background:#28292C!important;color:#fff!important}
.qa-btn{transition:background .15s,transform .12s}
.qa-btn:hover{background:#3a3b3f!important;transform:translateY(-1px)}
.qa-overlay{animation:qaOv .22s ease both}
@keyframes qaOv{from{opacity:0}to{opacity:1}}
.qa-modal{animation:qaMod .28s cubic-bezier(.34,1.2,.64,1) both}
@keyframes qaMod{from{opacity:0;transform:scale(.96) translateY(8px)}to{opacity:1;transform:scale(1) translateY(0)}}
.qa-input:focus{outline:none;border-color:#28292C!important;box-shadow:0 0 0 3px rgba(40,41,44,0.07)}
`;

function StyleInject() {
  useEffect(() => {
    if (document.getElementById("qa-style")) return;
    const el = document.createElement("style");
    el.id = "qa-style";
    el.textContent = CSS;
    document.head.appendChild(el);
  }, []);
  return null;
}

function timeAgo(iso?: string) {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function namehue(s: string) {
  return (s.charCodeAt(0) * 19 + (s.charCodeAt(1) ?? 7) * 11) % 360;
}

function Av({
  name,
  avatar,
  size = 28,
}: {
  name: string;
  avatar?: string;
  size?: number;
}) {
  const src = resolveAssetUrl(avatar);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
        }}
      />
    );
  }
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        flexShrink: 0,
        background: `hsl(${namehue(name)},14%,22%)`,
        color: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: size * 0.36,
        fontWeight: 800,
        fontFamily: FONT,
      }}
    >
      {initials || "?"}
    </div>
  );
}

function VoteBtn({
  votes,
  voted,
  onVote,
  disabled,
}: {
  votes: number;
  voted: boolean;
  onVote: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onVote();
      }}
      className={`qa-upvote${voted ? " active" : ""}`}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "0.2rem",
        padding: "0.5rem 0.65rem",
        borderRadius: "0.75rem",
        border: "none",
        background: voted ? B.dark : "transparent",
        color: voted ? "#fff" : B.dark,
        cursor: disabled ? "not-allowed" : "pointer",
        fontFamily: FONT,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <ChevronUp size={16} strokeWidth={2.5} />
      <span style={{ fontSize: "0.8rem", fontWeight: 800 }}>{votes}</span>
    </button>
  );
}

function TagPill({
  label,
  onClick,
}: {
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      style={{
        padding: "0.18rem 0.6rem",
        borderRadius: "999px",
        background: B.active,
        color: B.muted,
        fontSize: "0.68rem",
        fontWeight: 700,
        fontFamily: FONT,
        border: `1px solid ${B.border}`,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      {label}
    </button>
  );
}

function AskModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (q: ForumQuestion) => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tagRef = useRef<HTMLInputElement>(null);

  const addTag = () => {
    const t = tagInput.trim().toLowerCase().replace(/\s+/g, "-");
    if (t && !tags.includes(t) && tags.length < 5) {
      setTags([...tags, t]);
      setTagInput("");
    }
  };

  const submit = async () => {
    if (!title.trim() || !body.trim() || tags.length === 0 || busy) return;
    setBusy(true);
    setError("");
    try {
      const q = await createForumQuestion({
        title: title.trim(),
        body: body.trim(),
        tags,
      });
      onCreated(q);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to post");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="qa-overlay"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 900,
        background: "rgba(20,20,24,0.48)",
        backdropFilter: "blur(5px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
    >
      <div
        className="qa-modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: B.card,
          borderRadius: "1.5rem",
          width: "100%",
          maxWidth: 540,
          boxShadow: "0 24px 64px rgba(40,41,44,0.18)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "1.4rem 1.5rem",
            borderBottom: `1px solid ${B.border}`,
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <p
            style={{
              fontFamily: FONT,
              fontSize: "1rem",
              fontWeight: 900,
              color: B.dark,
            }}
          >
            Ask a Question
          </p>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: B.active,
              border: "none",
              borderRadius: "50%",
              width: 30,
              height: 30,
              cursor: "pointer",
            }}
          >
            <X size={14} />
          </button>
        </div>
        <div
          style={{
            padding: "1.4rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          {error && (
            <p style={{ color: "#b91c1c", fontSize: 13, fontFamily: FONT }}>
              {error}
            </p>
          )}
          <div>
            <label
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                fontFamily: FONT,
                display: "block",
                marginBottom: 6,
              }}
            >
              Title
            </label>
            <input
              className="qa-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Be specific and clear (min 10 chars)"
              style={{
                width: "100%",
                padding: "0.65rem 0.9rem",
                borderRadius: "0.75rem",
                border: `1.5px solid ${B.border}`,
                fontFamily: FONT,
                fontSize: "0.85rem",
                boxSizing: "border-box",
                background: B.bg,
              }}
            />
          </div>
          <div>
            <label
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                fontFamily: FONT,
                display: "block",
                marginBottom: 6,
              }}
            >
              Details
            </label>
            <textarea
              className="qa-input"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              placeholder="Describe the problem (min 20 chars)…"
              style={{
                width: "100%",
                padding: "0.65rem 0.9rem",
                borderRadius: "0.75rem",
                border: `1.5px solid ${B.border}`,
                fontFamily: FONT,
                fontSize: "0.83rem",
                resize: "vertical",
                boxSizing: "border-box",
                background: B.bg,
                lineHeight: 1.6,
              }}
            />
          </div>
          <div>
            <label
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                fontFamily: FONT,
                display: "block",
                marginBottom: 6,
              }}
            >
              Tags (1–5)
            </label>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0.4rem",
                padding: "0.5rem 0.75rem",
                borderRadius: "0.75rem",
                border: `1.5px solid ${B.border}`,
                background: B.bg,
              }}
              onClick={() => tagRef.current?.focus()}
            >
              {tags.map((t) => (
                <span
                  key={t}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "0.18rem 0.55rem",
                    borderRadius: 999,
                    background: B.dark,
                    color: "#fff",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                  }}
                >
                  {t}
                  <button
                    type="button"
                    onClick={() => setTags(tags.filter((x) => x !== t))}
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "rgba(255,255,255,0.6)",
                      padding: 0,
                    }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              <input
                ref={tagRef}
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder={tags.length === 0 ? "Add tag & Enter" : ""}
                style={{
                  border: "none",
                  outline: "none",
                  background: "none",
                  fontFamily: FONT,
                  fontSize: "0.8rem",
                  minWidth: 120,
                  flex: 1,
                }}
              />
            </div>
          </div>
        </div>
        <div
          style={{
            padding: "1rem 1.5rem",
            borderTop: `1px solid ${B.border}`,
            display: "flex",
            justifyContent: "flex-end",
            gap: "0.6rem",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "0.6rem 1.2rem",
              borderRadius: 999,
              border: `1.5px solid ${B.border}`,
              background: "none",
              fontFamily: FONT,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={
              busy || !title.trim() || !body.trim() || tags.length === 0
            }
            className="qa-btn"
            style={{
              padding: "0.6rem 1.4rem",
              borderRadius: 999,
              border: "none",
              background: B.dark,
              color: "#fff",
              fontFamily: FONT,
              fontWeight: 700,
              cursor: "pointer",
              opacity:
                busy || !title.trim() || !body.trim() || tags.length === 0
                  ? 0.5
                  : 1,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            Post Question
          </button>
        </div>
      </div>
    </div>
  );
}

function AnswerCard({
  ans,
  canAccept,
  canDelete,
  onVote,
  onAccept,
  onDelete,
}: {
  ans: ForumAnswer;
  canAccept: boolean;
  canDelete: boolean;
  onVote: () => void;
  onAccept: () => void;
  onDelete: () => void;
}) {
  const name = authorName(ans.authorId);
  const avatar =
    typeof ans.authorId === "object" ? ans.authorId.avatar : undefined;
  const rep = authorRep(ans.authorId, ans.authorReputation);

  return (
    <div style={{ display: "flex", gap: "0.85rem", paddingTop: "1.1rem" }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <VoteBtn
          votes={ans.voteCount}
          voted={ans.currentUserHasUpvoted}
          onVote={onVote}
        />
        {ans.isAccepted && (
          <div title="Accepted" style={{ marginTop: 6, color: B.green }}>
            <Award size={16} />
          </div>
        )}
      </div>
      <div
        style={{
          flex: 1,
          borderLeft: `2px solid ${ans.isAccepted ? B.green : B.border}`,
          paddingLeft: "1rem",
          minWidth: 0,
        }}
      >
        {ans.isAccepted && (
          <span
            style={{
              fontSize: "0.68rem",
              fontWeight: 700,
              color: B.green,
              background: "rgba(5,150,105,0.08)",
              padding: "0.18rem 0.6rem",
              borderRadius: 999,
              display: "inline-block",
              marginBottom: 8,
              fontFamily: FONT,
            }}
          >
            ✓ Accepted Answer
          </span>
        )}
        <p
          style={{
            fontSize: "0.85rem",
            color: B.dark,
            fontFamily: FONT,
            lineHeight: 1.75,
            margin: 0,
            whiteSpace: "pre-wrap",
          }}
        >
          {ans.body}
        </p>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            marginTop: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <Av name={name} avatar={avatar} size={22} />
          <span
            style={{
              fontSize: "0.72rem",
              fontWeight: 700,
              fontFamily: FONT,
            }}
          >
            {name}
          </span>
          <span style={{ fontSize: "0.7rem", color: B.muted, fontFamily: FONT }}>
            · {rep} rep · {timeAgo(ans.createdAt)}
          </span>
          <span style={{ flex: 1 }} />
          {canAccept && !ans.isAccepted && (
            <button
              type="button"
              onClick={onAccept}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "0.3rem 0.7rem",
                borderRadius: 999,
                border: `1px solid ${B.green}`,
                background: "rgba(5,150,105,0.08)",
                color: B.green,
                fontSize: 11,
                fontWeight: 700,
                fontFamily: FONT,
                cursor: "pointer",
              }}
            >
              <Check size={12} /> Accept
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                color: B.muted,
                padding: 4,
              }}
              title="Delete answer"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const TABS = [
  { id: "all", label: "All" },
  { id: "unanswered", label: "Unanswered" },
  { id: "accepted", label: "Solved" },
  { id: "votes", label: "Popular" },
] as const;

export default function QAForumPage() {
  const { user } = useAuth();
  const meId = user?._id ? String(user._id) : "";
  const isMod = user?.role === "admin" || user?.role === "faculty";

  const [questions, setQuestions] = useState<ForumQuestion[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pages: 1,
    total: 0,
    hasNext: false,
  });
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  const [tag, setTag] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ForumQuestion | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [showAsk, setShowAsk] = useState(false);
  const [ansBody, setAnsBody] = useState("");
  const [ansBusy, setAnsBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadList = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError("");
      try {
        const answered =
          tab === "unanswered"
            ? "unanswered"
            : tab === "accepted"
              ? "accepted"
              : "any";
        const sort = tab === "votes" ? "votes" : "newest";
        const res = await listForumQuestions({
          page,
          limit: 15,
          q: searchDebounced || undefined,
          tag: tag || undefined,
          answered,
          sort,
        });
        setQuestions(res.data ?? []);
        setPagination({
          page: res.pagination.page,
          pages: res.pagination.pages,
          total: res.pagination.total,
          hasNext: res.pagination.hasNext,
        });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    },
    [searchDebounced, tag, tab],
  );

  useEffect(() => {
    void loadList(1);
  }, [loadList]);

  const openDetail = async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setError("");
    try {
      const q = await fetchForumQuestion(id);
      setDetail(q);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load");
      setSelectedId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!selectedId) return;
    const q = await fetchForumQuestion(selectedId);
    setDetail(q);
  };

  const popularTags = Array.from(
    new Set(questions.flatMap((q) => q.tags ?? [])),
  ).slice(0, 8);

  return (
    <>
      <StyleInject />
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {error && (
          <p
            style={{
              color: "#b91c1c",
              fontFamily: FONT,
              fontSize: 13,
              margin: 0,
            }}
          >
            {error}
          </p>
        )}

        {selectedId ? (
          detailLoading || !detail ? (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                padding: 48,
              }}
            >
              <Loader2 className="animate-spin" />
            </div>
          ) : (
            <div className="qa-fade">
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setDetail(null);
                  void loadList(pagination.page);
                }}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: B.muted,
                  fontFamily: FONT,
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  marginBottom: "1.25rem",
                  padding: 0,
                }}
              >
                ← Back to Questions
              </button>

              <div
                style={{
                  background: B.card,
                  borderRadius: "1.25rem",
                  border: `1px solid ${B.border}`,
                  boxShadow: B.shadow,
                  padding: "1.5rem",
                  marginBottom: "1.5rem",
                }}
              >
                <div style={{ display: "flex", gap: "1rem" }}>
                  <VoteBtn
                    votes={detail.voteCount}
                    voted={detail.currentUserHasUpvoted}
                    onVote={async () => {
                      try {
                        const r = await upvoteForumQuestion(
                          String(detail._id),
                        );
                        setDetail({
                          ...detail,
                          voteCount: r.voteCount,
                          currentUserHasUpvoted: r.currentUserHasUpvoted,
                        });
                      } catch (err) {
                        setError(
                          err instanceof ApiError
                            ? err.message
                            : "Vote failed",
                        );
                      }
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        marginBottom: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      {detail.hasAcceptedAnswer && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            color: B.green,
                            background: "rgba(5,150,105,0.08)",
                            padding: "0.18rem 0.6rem",
                            borderRadius: 999,
                            fontFamily: FONT,
                          }}
                        >
                          ✓ Solved
                        </span>
                      )}
                      {detail.isClosed && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            color: "#b45309",
                            background: "rgba(180,83,9,0.1)",
                            padding: "0.18rem 0.6rem",
                            borderRadius: 999,
                            fontFamily: FONT,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <Lock size={11} /> Closed
                        </span>
                      )}
                      {detail.tags.map((t) => (
                        <TagPill key={t} label={t} />
                      ))}
                    </div>
                    <h2
                      style={{
                        fontSize: "1.1rem",
                        fontWeight: 900,
                        color: B.dark,
                        fontFamily: FONT,
                        margin: "0 0 0.75rem",
                      }}
                    >
                      {detail.title}
                    </h2>
                    <p
                      style={{
                        fontSize: "0.85rem",
                        fontFamily: FONT,
                        lineHeight: 1.8,
                        margin: 0,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {detail.body}
                    </p>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: 16,
                        flexWrap: "wrap",
                      }}
                    >
                      <Av
                        name={authorName(detail.authorId)}
                        avatar={
                          typeof detail.authorId === "object"
                            ? detail.authorId.avatar
                            : undefined
                        }
                        size={22}
                      />
                      <span
                        style={{
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          fontFamily: FONT,
                        }}
                      >
                        {authorName(detail.authorId)}
                      </span>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          color: B.muted,
                          fontFamily: FONT,
                        }}
                      >
                        · {authorRep(detail.authorId, detail.authorReputation)}{" "}
                        rep · {timeAgo(detail.createdAt)} · {detail.views} views
                      </span>
                      <span style={{ flex: 1 }} />
                      {(authorIdOf(detail.authorId) === meId || isMod) && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                if (detail.isClosed)
                                  await reopenForumQuestion(String(detail._id));
                                else
                                  await closeForumQuestion(String(detail._id));
                                await refreshDetail();
                              } catch (err) {
                                setError(
                                  err instanceof ApiError
                                    ? err.message
                                    : "Failed",
                                );
                              }
                            }}
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              fontFamily: FONT,
                              padding: "0.3rem 0.7rem",
                              borderRadius: 999,
                              border: `1px solid ${B.border}`,
                              background: B.card,
                              cursor: "pointer",
                            }}
                          >
                            {detail.isClosed ? "Reopen" : "Close"}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!confirm("Delete this question?")) return;
                              try {
                                await deleteForumQuestion(String(detail._id));
                                setSelectedId(null);
                                setDetail(null);
                                void loadList(1);
                              } catch (err) {
                                setError(
                                  err instanceof ApiError
                                    ? err.message
                                    : "Delete failed",
                                );
                              }
                            }}
                            style={{
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              color: B.muted,
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: B.card,
                  borderRadius: "1.25rem",
                  border: `1px solid ${B.border}`,
                  boxShadow: B.shadow,
                  padding: "1.25rem 1.5rem",
                  marginBottom: "1.25rem",
                }}
              >
                <p
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 800,
                    fontFamily: FONT,
                    marginBottom: 8,
                  }}
                >
                  {(detail.answers ?? []).length} Answers
                </p>
                {(detail.answers ?? []).length === 0 && (
                  <p
                    style={{
                      fontSize: "0.82rem",
                      color: B.muted,
                      fontFamily: FONT,
                    }}
                  >
                    No answers yet — be the first to help!
                  </p>
                )}
                {(detail.answers ?? []).map((ans, i) => (
                  <div key={String(ans._id ?? ans.id)}>
                    {i > 0 && (
                      <div
                        style={{
                          height: 1,
                          background: B.border,
                          margin: "0.25rem 0",
                        }}
                      />
                    )}
                    <AnswerCard
                      ans={ans}
                      canAccept={Boolean(
                        detail.currentUserCanAccept &&
                          authorIdOf(ans.authorId) !== meId,
                      )}
                      canDelete={
                        authorIdOf(ans.authorId) === meId || isMod
                      }
                      onVote={async () => {
                        try {
                          const r = await upvoteForumAnswer(
                            String(detail._id),
                            String(ans._id ?? ans.id),
                          );
                          setDetail({
                            ...detail,
                            answers: (detail.answers ?? []).map((a) =>
                              String(a._id ?? a.id) ===
                              String(ans._id ?? ans.id)
                                ? {
                                    ...a,
                                    voteCount: r.voteCount,
                                    currentUserHasUpvoted:
                                      r.currentUserHasUpvoted,
                                  }
                                : a,
                            ),
                          });
                        } catch (err) {
                          setError(
                            err instanceof ApiError
                              ? err.message
                              : "Vote failed",
                          );
                        }
                      }}
                      onAccept={async () => {
                        try {
                          await acceptForumAnswer(
                            String(detail._id),
                            String(ans._id ?? ans.id),
                          );
                          await refreshDetail();
                        } catch (err) {
                          setError(
                            err instanceof ApiError
                              ? err.message
                              : "Accept failed",
                          );
                        }
                      }}
                      onDelete={async () => {
                        if (!confirm("Delete this answer?")) return;
                        try {
                          await deleteForumAnswer(
                            String(detail._id),
                            String(ans._id ?? ans.id),
                          );
                          await refreshDetail();
                        } catch (err) {
                          setError(
                            err instanceof ApiError
                              ? err.message
                              : "Delete failed",
                          );
                        }
                      }}
                    />
                  </div>
                ))}
              </div>

              <div
                style={{
                  background: B.card,
                  borderRadius: "1.25rem",
                  border: `1px solid ${B.border}`,
                  boxShadow: B.shadow,
                  padding: "1.25rem 1.5rem",
                }}
              >
                {detail.isClosed ? (
                  <p
                    style={{
                      fontFamily: FONT,
                      color: "#b45309",
                      fontWeight: 700,
                      fontSize: 14,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      margin: 0,
                    }}
                  >
                    <Lock size={16} /> Question is closed — new answers are
                    disabled.
                  </p>
                ) : (
                  <>
                    <p
                      style={{
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        fontFamily: FONT,
                        marginBottom: 12,
                      }}
                    >
                      Your Answer
                    </p>
                    <textarea
                      className="qa-input"
                      value={ansBody}
                      onChange={(e) => setAnsBody(e.target.value)}
                      rows={5}
                      placeholder="Write a clear, helpful answer…"
                      style={{
                        width: "100%",
                        padding: "0.75rem 1rem",
                        borderRadius: "0.875rem",
                        border: `1.5px solid ${B.border}`,
                        fontFamily: FONT,
                        fontSize: "0.83rem",
                        resize: "vertical",
                        lineHeight: 1.7,
                        boxSizing: "border-box",
                        background: B.bg,
                      }}
                    />
                    <button
                      type="button"
                      disabled={ansBusy || ansBody.trim().length < 10}
                      className="qa-btn"
                      onClick={async () => {
                        setAnsBusy(true);
                        try {
                          await addForumAnswer(
                            String(detail._id),
                            ansBody.trim(),
                          );
                          setAnsBody("");
                          await refreshDetail();
                        } catch (err) {
                          setError(
                            err instanceof ApiError
                              ? err.message
                              : "Failed to post",
                          );
                        } finally {
                          setAnsBusy(false);
                        }
                      }}
                      style={{
                        marginTop: 12,
                        padding: "0.65rem 1.4rem",
                        borderRadius: 999,
                        border: "none",
                        background: B.dark,
                        color: "#fff",
                        fontFamily: FONT,
                        fontWeight: 700,
                        cursor: "pointer",
                        opacity:
                          ansBusy || ansBody.trim().length < 10 ? 0.5 : 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Send size={13} /> Post Answer
                    </button>
                  </>
                )}
              </div>
            </div>
          )
        ) : (
          <>
            <div
              className="qa-fade"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "0.75rem",
              }}
            >
              <div>
                <h1
                  style={{
                    fontSize: "1.3rem",
                    fontWeight: 900,
                    color: B.dark,
                    letterSpacing: "-0.04em",
                    fontFamily: FONT,
                    margin: 0,
                  }}
                >
                  Q&A Forum
                </h1>
                <p
                  style={{
                    fontSize: "0.8rem",
                    color: B.muted,
                    fontFamily: FONT,
                    marginTop: 4,
                  }}
                >
                  {pagination.total} questions · Ask the community for help
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAsk(true)}
                className="qa-btn"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "0.65rem 1.25rem",
                  borderRadius: 999,
                  border: "none",
                  background: B.dark,
                  color: "#fff",
                  fontFamily: FONT,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Plus size={15} /> Ask Question
              </button>
            </div>

            <div
              className="qa-fade"
              style={{
                background: B.card,
                borderRadius: "1.125rem",
                border: `1px solid ${B.border}`,
                boxShadow: B.shadow,
                padding: "0.85rem 1.25rem",
                display: "flex",
                gap: "0.75rem",
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <div style={{ position: "relative", flex: 1, minWidth: 180 }}>
                <Search
                  size={13}
                  style={{
                    position: "absolute",
                    left: "0.8rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: B.muted,
                  }}
                />
                <input
                  className="qa-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search questions, tags…"
                  style={{
                    width: "100%",
                    padding: "0.52rem 0.85rem 0.52rem 2.2rem",
                    borderRadius: "0.7rem",
                    border: `1.5px solid ${B.border}`,
                    background: B.bg,
                    fontFamily: FONT,
                    fontSize: "0.8rem",
                    boxSizing: "border-box",
                  }}
                />
              </div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    style={{
                      padding: "0.45rem 0.9rem",
                      borderRadius: 999,
                      border: "none",
                      background: tab === t.id ? B.dark : "none",
                      color: tab === t.id ? "#fff" : B.muted,
                      fontFamily: FONT,
                      fontSize: "0.76rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {popularTags.length > 0 && (
              <div
                style={{
                  display: "flex",
                  gap: 6,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <Tag size={12} style={{ color: B.muted }} />
                {popularTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTag(tag === t ? "" : t)}
                    style={{
                      padding: "0.2rem 0.7rem",
                      borderRadius: 999,
                      border: `1.5px solid ${tag === t ? B.dark : B.border}`,
                      background: tag === t ? B.dark : B.card,
                      color: tag === t ? "#fff" : B.muted,
                      fontFamily: FONT,
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}

            {loading ? (
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  padding: 48,
                }}
              >
                <Loader2 className="animate-spin" />
              </div>
            ) : questions.length === 0 ? (
              <div
                style={{
                  background: B.card,
                  borderRadius: "1.125rem",
                  border: `1px solid ${B.border}`,
                  padding: "3rem",
                  textAlign: "center",
                }}
              >
                <p
                  style={{
                    color: B.muted,
                    fontFamily: FONT,
                    fontSize: "0.85rem",
                  }}
                >
                  No questions match your filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setTag("");
                    setTab("all");
                  }}
                  style={{
                    marginTop: 12,
                    background: "none",
                    border: "none",
                    color: B.dark,
                    fontFamily: FONT,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
              >
                {questions.map((q) => (
                  <div
                    key={String(q._id)}
                    className="qa-card qa-fade"
                    onClick={() => void openDetail(String(q._id))}
                    style={{
                      background: B.card,
                      borderRadius: "1.125rem",
                      border: `1px solid ${B.border}`,
                      boxShadow: B.shadow,
                      padding: "1.1rem 1.25rem",
                      display: "flex",
                      gap: 14,
                    }}
                  >
                    <VoteBtn
                      votes={q.voteCount}
                      voted={q.currentUserHasUpvoted}
                      onVote={async () => {
                        try {
                          const r = await upvoteForumQuestion(String(q._id));
                          setQuestions((prev) =>
                            prev.map((x) =>
                              String(x._id) === String(q._id)
                                ? {
                                    ...x,
                                    voteCount: r.voteCount,
                                    currentUserHasUpvoted:
                                      r.currentUserHasUpvoted,
                                  }
                                : x,
                            ),
                          );
                        } catch (err) {
                          setError(
                            err instanceof ApiError
                              ? err.message
                              : "Vote failed",
                          );
                        }
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          marginBottom: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        {q.hasAcceptedAnswer && (
                          <span
                            style={{
                              fontSize: "0.65rem",
                              fontWeight: 700,
                              color: B.green,
                              background: "rgba(5,150,105,0.09)",
                              padding: "0.18rem 0.55rem",
                              borderRadius: 999,
                              fontFamily: FONT,
                            }}
                          >
                            ✓ Solved
                          </span>
                        )}
                        {q.isClosed && (
                          <span
                            style={{
                              fontSize: "0.65rem",
                              fontWeight: 700,
                              color: "#b45309",
                              fontFamily: FONT,
                            }}
                          >
                            Closed
                          </span>
                        )}
                      </div>
                      <h3
                        style={{
                          fontSize: "0.92rem",
                          fontWeight: 800,
                          fontFamily: FONT,
                          margin: "0 0 6px",
                        }}
                      >
                        {q.title}
                      </h3>
                      <p
                        style={{
                          fontSize: "0.8rem",
                          color: B.muted,
                          fontFamily: FONT,
                          margin: "0 0 10px",
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {q.body}
                      </p>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        {q.tags.map((t) => (
                          <TagPill
                            key={t}
                            label={t}
                            onClick={() => setTag(t)}
                          />
                        ))}
                        <span style={{ flex: 1 }} />
                        <Av
                          name={authorName(q.authorId)}
                          avatar={
                            typeof q.authorId === "object"
                              ? q.authorId.avatar
                              : undefined
                          }
                          size={18}
                        />
                        <span
                          style={{
                            fontSize: "0.7rem",
                            color: B.muted,
                            fontFamily: FONT,
                          }}
                        >
                          {authorName(q.authorId)} ·{" "}
                          {authorRep(q.authorId, q.authorReputation)} rep
                        </span>
                        <Clock size={11} color={B.muted} />
                        <span
                          style={{
                            fontSize: "0.7rem",
                            color: B.muted,
                            fontFamily: FONT,
                          }}
                        >
                          {timeAgo(q.createdAt)}
                        </span>
                        <span
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                            fontFamily: FONT,
                            background: B.active,
                            padding: "0.15rem 0.5rem",
                            borderRadius: 999,
                          }}
                        >
                          <MessageSquare size={11} /> {q.answerCount}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {pagination.pages > 1 && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => void loadList(pagination.page - 1)}
                  style={{
                    padding: "0.4rem 0.9rem",
                    borderRadius: 999,
                    border: `1px solid ${B.border}`,
                    background: B.card,
                    fontFamily: FONT,
                    fontWeight: 700,
                    cursor: "pointer",
                    opacity: pagination.page <= 1 ? 0.4 : 1,
                  }}
                >
                  Prev
                </button>
                <span
                  style={{
                    fontFamily: FONT,
                    fontSize: 13,
                    color: B.muted,
                    alignSelf: "center",
                  }}
                >
                  Page {pagination.page} / {pagination.pages}
                </span>
                <button
                  type="button"
                  disabled={!pagination.hasNext}
                  onClick={() => void loadList(pagination.page + 1)}
                  style={{
                    padding: "0.4rem 0.9rem",
                    borderRadius: 999,
                    border: `1px solid ${B.border}`,
                    background: B.card,
                    fontFamily: FONT,
                    fontWeight: 700,
                    cursor: "pointer",
                    opacity: !pagination.hasNext ? 0.4 : 1,
                  }}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {showAsk && (
        <AskModal
          onClose={() => setShowAsk(false)}
          onCreated={(q) => {
            void openDetail(String(q._id));
          }}
        />
      )}
    </>
  );
}
