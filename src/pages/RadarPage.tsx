import { useState, useRef, useEffect, useCallback } from "react";
import { Send, UserCheck, X, Zap, Loader2 } from "lucide-react";
import type { Collaborator } from "../lib/teammates";
import InviteTeamModal from "../components/InviteTeamModal";
import { resolveAssetUrl } from "../lib/api";

const B = {
  bg: "#F3F3F3",
  card: "#FFFFFF",
  dark: "#28292C",
  muted: "#96979A",
  border: "rgba(40,41,44,0.07)",
  active: "rgba(40,41,44,0.06)",
  shadow: "0 2px 12px rgba(40,41,44,0.07)",
  shadowH: "0 12px 32px rgba(40,41,44,0.13)",
  green: "#38A169",
} as const;
const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

const CSS = `
@keyframes radarPing {
  0%   { transform: scale(1); opacity: 0.55; }
  70%  { transform: scale(2.4); opacity: 0; }
  100% { transform: scale(2.4); opacity: 0; }
}
@keyframes radarFadeIn {
  from { opacity:0; transform: scale(0.88) translateY(6px); }
  to   { opacity:1; transform: scale(1) translateY(0); }
}
@keyframes centerPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(40,41,44,0.15), 0 4px 20px rgba(40,41,44,0.18); }
  50%       { box-shadow: 0 0 0 10px rgba(40,41,44,0), 0 4px 20px rgba(40,41,44,0.18); }
}
@keyframes dotAppear {
  from { opacity:0; transform: scale(0); }
  to   { opacity:1; transform: scale(1); }
}
@keyframes blipSpin {
  to { transform: rotate(360deg); }
}
.radar-dot { transition: transform 0.18s cubic-bezier(.34,1.56,.64,1); }
.radar-dot:hover { transform: scale(1.7) !important; z-index: 30 !important; }
.radar-mini-card { animation: radarFadeIn 0.22s cubic-bezier(.4,0,.2,1) both; }
.radar-invite-btn { transition: background 0.16s, transform 0.13s, box-shadow 0.16s; }
.radar-invite-btn:hover:not(:disabled) {
  background: #3a3b3f !important;
  transform: translateY(-1px);
  box-shadow: 0 4px 14px rgba(40,41,44,0.22);
}
`;

function StyleInject() {
  useEffect(() => {
    if (document.getElementById("radar-style")) return;
    const el = document.createElement("style");
    el.id = "radar-style";
    el.textContent = CSS;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  return null;
}

export interface RadarUser {
  id: string;
  name: string;
  email?: string;
  avatar?: string;
}

const RADAR_SIZE = 500;
const CENTER = RADAR_SIZE / 2;
const RING_RADII = [92, 162, 225];

function getPos(angle: number, ring: 0 | 1 | 2, radiusNorm?: number) {
  const r =
    typeof radiusNorm === "number"
      ? 40 + radiusNorm * (RING_RADII[2] - 40)
      : RING_RADII[ring];
  const rad = (angle - 90) * (Math.PI / 180);
  return {
    x: CENTER + r * Math.cos(rad),
    y: CENTER + r * Math.sin(rad),
  };
}

function cardOffset(dx: number, dy: number) {
  const h = dx >= 0 ? { left: 18 } : { right: 18 };
  const v = dy >= 0 ? { top: 0 } : { bottom: 0 };
  return { ...h, ...v };
}

function initials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
function namehue(name: string) {
  return (name.charCodeAt(0) * 17 + (name.charCodeAt(1) || 0) * 7) % 360;
}

function MiniCard({
  blip,
  offset,
  onClose,
  onInvite,
  onMessage,
}: {
  blip: Collaborator;
  offset: { left?: number; right?: number; top?: number; bottom?: number };
  onClose: () => void;
  onInvite: (c: Collaborator) => void;
  onMessage?: (userId: string) => void;
}) {
  const year =
    blip.academicYear ??
    (blip.passout_year ? undefined : undefined);
  const yearLabel = year
    ? ["", "1st", "2nd", "3rd", "4th"][year] ?? `${year}th`
    : "";
  const hue = namehue(blip.name);
  const available = blip.availability_status === "available";
  const avatar = resolveAssetUrl(blip.avatar);

  return (
    <div
      className="radar-mini-card"
      style={{
        position: "absolute",
        ...offset,
        width: 230,
        zIndex: 50,
        background: B.card,
        border: `1px solid ${B.border}`,
        borderRadius: "1rem",
        boxShadow: B.shadowH,
        padding: "1rem",
        pointerEvents: "all",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={onClose}
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          background: "none",
          border: "none",
          cursor: "pointer",
          color: B.muted,
          display: "flex",
          padding: 2,
        }}
      >
        <X size={14} />
      </button>

      <div style={{ display: "flex", gap: "0.7rem", marginBottom: "0.75rem" }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: "50%",
            overflow: "hidden",
            background: `hsl(${hue},12%,22%)`,
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            fontWeight: 800,
            flexShrink: 0,
          }}
        >
          {avatar ? (
            <img
              src={avatar}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            initials(blip.name)
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <p
            style={{
              margin: 0,
              fontSize: "0.88rem",
              fontWeight: 800,
              color: B.dark,
              fontFamily: FONT,
            }}
          >
            {blip.name}
          </p>
          <p
            style={{
              margin: "0.1rem 0 0",
              fontSize: "0.72rem",
              color: B.muted,
              fontFamily: FONT,
            }}
          >
            {blip.branch || "—"}
            {yearLabel ? ` · ${yearLabel}` : ""}
          </p>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: "0.55rem",
          fontFamily: FONT,
          fontSize: "0.72rem",
        }}
      >
        <span style={{ fontWeight: 800, color: B.dark }}>
          {blip.compatibilityScore}% match
        </span>
        <span style={{ color: available ? B.green : B.muted, fontWeight: 700 }}>
          {available ? "Available" : blip.availability_status || "—"}
        </span>
      </div>

      {(blip.reasons ?? []).slice(0, 2).map((r) => (
        <p
          key={r}
          style={{
            margin: "0 0 0.25rem",
            fontSize: "0.7rem",
            color: B.muted,
            fontFamily: FONT,
          }}
        >
          · {r}
        </p>
      ))}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 4,
          margin: "0.55rem 0 0.75rem",
        }}
      >
        {(blip.sharedSkills.length
          ? blip.sharedSkills
          : blip.skills ?? []
        )
          .slice(0, 3)
          .map((s) => (
            <span
              key={s}
              style={{
                fontSize: "0.65rem",
                padding: "0.15rem 0.45rem",
                borderRadius: 999,
                background: B.active,
                color: B.dark,
                fontFamily: FONT,
                fontWeight: 600,
              }}
            >
              {s}
            </span>
          ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {onMessage && (
          <button
            type="button"
            onClick={() => onMessage(String(blip.id ?? blip._id))}
            style={{
              width: "100%",
              padding: "0.55rem",
              borderRadius: "999px",
              border: `1px solid ${B.border}`,
              cursor: "pointer",
              background: "#fff",
              color: B.dark,
              fontSize: "0.78rem",
              fontWeight: 700,
              fontFamily: FONT,
            }}
          >
            Message
          </button>
        )}
      <button
        className="radar-invite-btn"
        onClick={() => onInvite(blip)}
        style={{
          width: "100%",
          padding: "0.6rem",
          borderRadius: "999px",
          border: "none",
          cursor: "pointer",
          background: B.dark,
          color: "#fff",
          fontSize: "0.78rem",
          fontWeight: 700,
          fontFamily: FONT,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "0.4rem",
        }}
      >
        <Send size={12} /> Invite
      </button>
      </div>
    </div>
  );
}

function RadarDot({
  blip,
  delay,
  active,
  onActivate,
  onDeactivate,
  onInvite,
  onMessage,
}: {
  blip: Collaborator;
  delay: number;
  active: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  onInvite: (c: Collaborator) => void;
  onMessage?: (userId: string) => void;
}) {
  const ring = (blip.radar?.ring ?? 1) as 0 | 1 | 2;
  const angle = blip.radar?.angle ?? 0;
  const { x, y } = getPos(angle, ring, blip.radar?.radiusNorm);
  const hue = namehue(blip.name);
  const DOT = 11;
  const available = blip.availability_status === "available";
  const offset = cardOffset(x - CENTER, y - CENTER);

  return (
    <div
      style={{
        position: "absolute",
        left: x - DOT / 2,
        top: y - DOT / 2,
        width: DOT,
        height: DOT,
        zIndex: active ? 40 : 10,
        cursor: "pointer",
      }}
    >
      {available && !active && (
        <div
          style={{
            position: "absolute",
            inset: -2,
            borderRadius: "50%",
            background: "rgba(56,161,105,0.35)",
            animation: `radarPing 2.2s ease-out ${delay * 0.8}ms infinite`,
            pointerEvents: "none",
          }}
        />
      )}
      <div
        className="radar-dot"
        onClick={onActivate}
        title={`${blip.name} · ${blip.compatibilityScore}%`}
        style={{
          width: DOT,
          height: DOT,
          borderRadius: "50%",
          background: available ? B.green : `hsl(${hue},8%,55%)`,
          border: active ? `2px solid ${B.dark}` : `2px solid ${B.card}`,
          boxShadow: available
            ? `0 0 0 2px rgba(56,161,105,0.25), 0 2px 6px rgba(40,41,44,0.16)`
            : `0 2px 6px rgba(40,41,44,0.1)`,
          position: "relative",
          zIndex: 2,
          transform: active ? "scale(1.7)" : "scale(1)",
          animation: `dotAppear 0.4s cubic-bezier(.34,1.56,.64,1) ${delay}ms both`,
        }}
      />
      {active && (
        <MiniCard
          blip={blip}
          offset={offset}
          onClose={onDeactivate}
          onInvite={onInvite}
          onMessage={onMessage}
        />
      )}
    </div>
  );
}

function RadarCanvas({
  user,
  candidates,
  onInvite,
  onMessage,
}: {
  user: RadarUser;
  candidates: Collaborator[];
  onInvite: (c: Collaborator) => void;
  onMessage?: (userId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [scanAngle, setScanAngle] = useState(0);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);

  useEffect(() => {
    const animate = (ts: number) => {
      const dt = ts - lastRef.current;
      lastRef.current = ts;
      setScanAngle((a) => (a + dt * 0.045) % 360);
      rafRef.current = requestAnimationFrame(animate);
    };
    rafRef.current = requestAnimationFrame((ts) => {
      lastRef.current = ts;
      rafRef.current = requestAnimationFrame(animate);
    });
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const dismiss = useCallback(() => setActiveId(null), []);
  const ini = initials(user.name);
  const avatar = resolveAssetUrl(user.avatar);

  return (
    <div
      style={{
        position: "relative",
        width: RADAR_SIZE,
        height: RADAR_SIZE,
        borderRadius: "50%",
        overflow: "visible",
        flexShrink: 0,
      }}
      onClick={() => {
        if (activeId !== null) dismiss();
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(243,243,243,1) 0%, rgba(255,255,255,1) 55%, rgba(243,243,243,0.9) 100%)",
          border: `1px solid ${B.border}`,
        }}
      />
      {RING_RADII.map((r, i) => (
        <div
          key={r}
          style={{
            position: "absolute",
            left: CENTER - r,
            top: CENTER - r,
            width: r * 2,
            height: r * 2,
            borderRadius: "50%",
            border: `1px ${i === 2 ? "solid" : "dashed"} rgba(40,41,44,${0.08 + i * 0.04})`,
            pointerEvents: "none",
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          overflow: "hidden",
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `conic-gradient(from ${scanAngle}deg at center, transparent 0deg, rgba(40,41,44,0.08) 22deg, rgba(40,41,44,0.04) 44deg, transparent 60deg)`,
          }}
        />
      </div>

      {candidates.map((b, i) => {
        const id = String(b.id ?? b._id);
        return (
          <RadarDot
            key={id}
            blip={b}
            delay={i * 60}
            active={activeId === id}
            onActivate={() => setActiveId(id)}
            onDeactivate={dismiss}
            onInvite={onInvite}
            onMessage={onMessage}
          />
        );
      })}

      <div
        style={{
          position: "absolute",
          left: CENTER - 34,
          top: CENTER - 34,
          width: 68,
          height: 68,
          borderRadius: "50%",
          background: B.dark,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "1.1rem",
          fontWeight: 900,
          fontFamily: FONT,
          zIndex: 20,
          animation: "centerPulse 2.5s ease-in-out infinite",
          border: `3.5px solid ${B.card}`,
          overflow: "hidden",
        }}
      >
        {avatar ? (
          <img
            src={avatar}
            alt={user.name}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          ini
        )}
        <span
          style={{
            position: "absolute",
            top: 72,
            left: "50%",
            transform: "translateX(-50%)",
            fontSize: "0.65rem",
            fontWeight: 700,
            color: B.muted,
            fontFamily: FONT,
            whiteSpace: "nowrap",
          }}
        >
          YOU
        </span>
      </div>
    </div>
  );
}

export default function RadarPage({
  user,
  candidates = [],
  loading = false,
  error = "",
  eventId,
  onMessage,
}: {
  user: RadarUser;
  candidates?: Collaborator[];
  loading?: boolean;
  error?: string;
  eventId?: string;
  onMessage?: (userId: string) => void;
}) {
  const [inviteTarget, setInviteTarget] = useState<Collaborator | null>(null);
  const [inviteOk, setInviteOk] = useState("");
  const available = candidates.filter(
    (b) => b.availability_status === "available",
  ).length;

  return (
    <>
      <StyleInject />
      {inviteTarget && (
        <InviteTeamModal
          toUser={{
            id: String(inviteTarget.id ?? inviteTarget._id),
            name: inviteTarget.name,
          }}
          currentUserId={user.id}
          eventId={eventId}
          onClose={() => setInviteTarget(null)}
          onSent={() => {
            setInviteOk(`Invite sent to ${inviteTarget.name}`);
            setTimeout(() => setInviteOk(""), 3000);
          }}
        />
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.6rem",
              marginBottom: "0.25rem",
            }}
          >
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: "0.6rem",
                background: B.dark,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Zap size={14} color="#fff" />
            </div>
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
              Radar Discovery
            </h1>
          </div>
          <p style={{ fontSize: "0.82rem", color: B.muted, fontFamily: FONT, margin: 0 }}>
            Positions are derived from real compatibility — closer means a stronger match.
          </p>
        </div>

        {inviteOk && (
          <p style={{ fontFamily: FONT, fontSize: 13, color: B.green, fontWeight: 700 }}>
            <UserCheck size={14} style={{ verticalAlign: -2 }} /> {inviteOk}
          </p>
        )}

        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
          {[
            { val: candidates.length, label: "Nearby" },
            { val: available, label: "Available", accent: true },
          ].map(({ val, label, accent }) => (
            <div
              key={label}
              style={{
                flex: 1,
                minWidth: 80,
                background: B.card,
                border: `1px solid ${B.border}`,
                borderRadius: "1rem",
                padding: "0.85rem 1rem",
                boxShadow: B.shadow,
              }}
            >
              <p
                style={{
                  fontSize: "1.45rem",
                  fontWeight: 900,
                  color: accent ? B.green : B.dark,
                  fontFamily: FONT,
                  margin: 0,
                }}
              >
                {val}
              </p>
              <p
                style={{
                  fontSize: "0.72rem",
                  color: B.muted,
                  fontFamily: FONT,
                  margin: "0.2rem 0 0",
                }}
              >
                {label}
              </p>
            </div>
          ))}
        </div>

        {error && (
          <p style={{ color: "#E53E6A", fontFamily: FONT, fontSize: 13 }}>{error}</p>
        )}

        <div
          style={{
            display: "flex",
            gap: "2rem",
            alignItems: "flex-start",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              background: B.card,
              border: `1px solid ${B.border}`,
              borderRadius: "1.5rem",
              boxShadow: "0 4px 24px rgba(40,41,44,0.06)",
              padding: "2rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: RADAR_SIZE,
              minWidth: RADAR_SIZE,
              position: "relative",
            }}
          >
            {loading ? (
              <Loader2
                size={28}
                style={{ color: B.muted, animation: "blipSpin 1s linear infinite" }}
              />
            ) : candidates.length === 0 ? (
              <p
                style={{
                  fontFamily: FONT,
                  color: B.muted,
                  fontSize: 14,
                  textAlign: "center",
                  maxWidth: 260,
                }}
              >
                No collaborators match your current filters.
              </p>
            ) : (
              <RadarCanvas
                user={user}
                candidates={candidates}
                onInvite={setInviteTarget}
                onMessage={onMessage}
              />
            )}
          </div>

          <div
            style={{
              flex: 1,
              minWidth: 200,
              display: "flex",
              flexDirection: "column",
              gap: "1.25rem",
            }}
          >
            <div
              style={{
                background: B.card,
                border: `1px solid ${B.border}`,
                borderRadius: "1.25rem",
                boxShadow: B.shadow,
                padding: "1.4rem 1.5rem",
              }}
            >
              <p
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  color: B.muted,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  fontFamily: FONT,
                  marginBottom: "1rem",
                }}
              >
                Legend
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                <div style={{ display: "flex", gap: "0.7rem", alignItems: "center" }}>
                  <div
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: "50%",
                      background: B.green,
                    }}
                  />
                  <div>
                    <p style={{ margin: 0, fontSize: "0.8rem", fontWeight: 700, fontFamily: FONT }}>
                      Available
                    </p>
                    <p style={{ margin: 0, fontSize: "0.7rem", color: B.muted, fontFamily: FONT }}>
                      Open to collaborate
                    </p>
                  </div>
                </div>
                <div style={{ borderTop: `1px solid ${B.border}`, paddingTop: "0.85rem" }}>
                  <p
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: B.muted,
                      fontFamily: FONT,
                      letterSpacing: "0.05em",
                      textTransform: "uppercase",
                      marginBottom: "0.6rem",
                    }}
                  >
                    Rings (by score)
                  </p>
                  {["Close ≥70%", "Medium ≥40%", "Far <40%"].map((l, i) => (
                    <div
                      key={l}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.65rem",
                        marginBottom: "0.45rem",
                      }}
                    >
                      <div
                        style={{
                          width: 22,
                          height: 1,
                          border: `1px ${i === 2 ? "solid" : "dashed"} rgba(40,41,44,${0.15 + i * 0.06})`,
                        }}
                      />
                      <span style={{ fontSize: "0.72rem", color: B.muted, fontFamily: FONT }}>
                        {l}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
