import { useEffect, useState } from "react";
import {
  createTeamInvite,
  loadOwnedInviteTeams,
  type CollabTeam,
} from "../lib/teammates";
import { ApiError } from "../lib/api";

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

/**
 * Team-aware invite: user must pick an owned team before POST /api/invites.
 */
export default function InviteTeamModal({
  toUser,
  currentUserId,
  eventId,
  onClose,
  onSent,
}: {
  toUser: { id: string; name: string };
  currentUserId: string;
  eventId?: string;
  onClose: () => void;
  onSent?: () => void;
}) {
  const [teams, setTeams] = useState<CollabTeam[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [teamId, setTeamId] = useState("");
  const [message, setMessage] = useState("Hey! Want to join our team?");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const owned = await loadOwnedInviteTeams(currentUserId, eventId);
        if (!alive) return;
        setTeams(owned);
        if (owned.length === 1) setTeamId(String(owned[0]._id ?? owned[0].id));
      } catch (err) {
        if (alive) {
          setError(
            err instanceof ApiError || err instanceof Error
              ? err.message
              : "Could not load your teams",
          );
        }
      } finally {
        if (alive) setLoadingTeams(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [currentUserId, eventId]);

  const send = async () => {
    if (!teamId) {
      setError("Select a team to invite into.");
      return;
    }
    setSending(true);
    setError("");
    try {
      await createTeamInvite({
        toUserId: toUser.id,
        teamId,
        message: message.trim(),
      });
      onSent?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to send invite",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 300,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 400,
          background: "#fff",
          borderRadius: "1.25rem",
          padding: "1.5rem",
          boxShadow: "0 12px 40px rgba(40,41,44,0.18)",
          fontFamily: FONT,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          style={{
            margin: "0 0 0.35rem",
            fontSize: "1.05rem",
            fontWeight: 800,
            color: "#28292C",
          }}
        >
          Invite {toUser.name}
        </h3>
        <p style={{ margin: "0 0 1rem", fontSize: "0.8rem", color: "#96979A" }}>
          Choose a team you own. The recipient must be registered for that
          team&apos;s event.
        </p>

        {loadingTeams ? (
          <p style={{ fontSize: "0.85rem", color: "#96979A" }}>Loading teams…</p>
        ) : teams.length === 0 ? (
          <p style={{ fontSize: "0.85rem", color: "#E53E6A", marginBottom: "1rem" }}>
            You need to create or own a team before inviting collaborators.
          </p>
        ) : (
          <>
            <label
              style={{
                display: "block",
                fontSize: "0.72rem",
                fontWeight: 700,
                color: "#96979A",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: "0.35rem",
              }}
            >
              Invite to
            </label>
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              style={{
                width: "100%",
                padding: "0.65rem 0.85rem",
                borderRadius: "0.65rem",
                border: "1.5px solid rgba(40,41,44,0.1)",
                marginBottom: "0.75rem",
                fontFamily: FONT,
              }}
            >
              <option value="">Select team…</option>
              {teams.map((t) => {
                const id = String(t._id ?? t.id);
                const eventTitle =
                  typeof t.eventId === "object" && t.eventId
                    ? (t.eventId as { title?: string }).title
                    : t.hackathon_name;
                return (
                  <option key={id} value={id}>
                    {t.team_name}
                    {eventTitle ? ` · ${eventTitle}` : ""}
                  </option>
                );
              })}
            </select>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              style={{
                width: "100%",
                padding: "0.65rem 0.85rem",
                borderRadius: "0.65rem",
                border: "1.5px solid rgba(40,41,44,0.1)",
                fontFamily: FONT,
                resize: "vertical",
                boxSizing: "border-box",
              }}
            />
          </>
        )}

        {error && (
          <p style={{ fontSize: "0.78rem", color: "#E53E6A", marginTop: "0.65rem" }}>
            {error}
          </p>
        )}

        <div
          style={{
            display: "flex",
            gap: "0.65rem",
            justifyContent: "flex-end",
            marginTop: "1.1rem",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: 999,
              border: "1px solid rgba(40,41,44,0.12)",
              background: "transparent",
              cursor: "pointer",
              fontFamily: FONT,
              fontWeight: 600,
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={sending || teams.length === 0 || !teamId}
            onClick={() => void send()}
            style={{
              padding: "0.55rem 1.1rem",
              borderRadius: 999,
              border: "none",
              background:
                sending || teams.length === 0 || !teamId
                  ? "rgba(40,41,44,0.15)"
                  : "#28292C",
              color: "#fff",
              cursor:
                sending || teams.length === 0 || !teamId
                  ? "not-allowed"
                  : "pointer",
              fontFamily: FONT,
              fontWeight: 700,
            }}
          >
            {sending ? "Sending…" : "Send Invite"}
          </button>
        </div>
      </div>
    </div>
  );
}
