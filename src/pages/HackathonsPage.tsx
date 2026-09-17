import { useCallback, useEffect, useState, type FormEvent, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trophy,
  Users,
  X,
  Edit3,
  Megaphone,
  Ban,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  type CollabEvent,
  type EventParticipantRow,
  type EventStatus,
  canCreateEvents,
  canManageEvent,
  cancelEvent,
  createEvent,
  fetchEvent,
  fetchEvents,
  fetchParticipants,
  formatEventDate,
  publishEvent,
  registerForEvent,
  unregisterFromEvent,
  updateEvent,
} from "../lib/events";
import {
  type CollabTeam,
  createTeam,
  fetchMyTeams,
  fetchTeamsForEvent,
  joinTeam,
  teamEventId,
} from "../lib/teams";
import { ApiError } from "../lib/api";

const B = {
  bg: "#F3F3F3",
  card: "#FFFFFF",
  dark: "#28292C",
  muted: "#96979A",
  border: "rgba(40,41,44,0.07)",
  green: "#38A169",
  amber: "#D97706",
  rose: "#E53E6A",
  shadow: "0 2px 12px rgba(40,41,44,0.06)",
} as const;
const FONT = "'Inter',-apple-system,BlinkMacSystemFont,sans-serif";

type View =
  | { mode: "list" }
  | { mode: "detail"; id: string }
  | { mode: "create" }
  | { mode: "edit"; id: string }
  | { mode: "manage"; id: string };

type StatusFilter = "all" | EventStatus;

function StatusChip({ status }: { status: EventStatus }) {
  const map: Record<EventStatus, { label: string; bg: string; color: string }> = {
    upcoming: { label: "Upcoming", bg: "rgba(56,161,105,0.10)", color: B.green },
    ongoing: { label: "Ongoing", bg: "rgba(217,119,6,0.10)", color: B.amber },
    completed: { label: "Completed", bg: "rgba(40,41,44,0.07)", color: B.muted },
    cancelled: { label: "Cancelled", bg: "rgba(229,62,106,0.10)", color: B.rose },
  };
  const s = map[status];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "0.22rem 0.7rem",
        borderRadius: 999,
        background: s.bg,
        color: s.color,
        fontSize: "0.72rem",
        fontWeight: 700,
        fontFamily: FONT,
      }}
    >
      {s.label}
    </span>
  );
}

function registrationLabel(event: CollabEvent): string {
  switch (event.registrationState) {
    case "registered":
      return "Registered";
    case "open":
      return "Register";
    case "cancelled":
      return "Event Cancelled";
    case "completed":
      return "Event Completed";
    case "unpublished":
      return "Not Published";
    default:
      return "Registration Closed";
  }
}

/* ─── Event Form ─────────────────────────────────── */
interface FormState {
  title: string;
  description: string;
  venue: string;
  isOnline: boolean;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  rules: string;
  prizes: string;
  categories: string;
  submissionCriteria: string;
  minTeamSize: number;
  maxTeamSize: number;
  isPublished: boolean;
}

function toLocalInput(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function emptyForm(): FormState {
  const now = new Date();
  const start = new Date(now.getTime() + 7 * 86400000);
  const end = new Date(start.getTime() + 86400000);
  const deadline = new Date(start.getTime() - 2 * 86400000);
  return {
    title: "",
    description: "",
    venue: "",
    isOnline: false,
    startDate: toLocalInput(start.toISOString()),
    endDate: toLocalInput(end.toISOString()),
    registrationDeadline: toLocalInput(deadline.toISOString()),
    rules: "",
    prizes: "",
    categories: "",
    submissionCriteria: "",
    minTeamSize: 1,
    maxTeamSize: 4,
    isPublished: false,
  };
}

function formFromEvent(e: CollabEvent): FormState {
  return {
    title: e.title,
    description: e.description,
    venue: e.venue,
    isOnline: e.isOnline,
    startDate: toLocalInput(e.startDate),
    endDate: toLocalInput(e.endDate),
    registrationDeadline: toLocalInput(e.registrationDeadline),
    rules: e.rules,
    prizes: e.prizes.join(", "),
    categories: e.categories.join(", "),
    submissionCriteria: e.submissionCriteria,
    minTeamSize: e.minTeamSize,
    maxTeamSize: e.maxTeamSize,
    isPublished: e.isPublished,
  };
}

function EventForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  submitLabel: string;
  onSubmit: (form: FormData) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const [banner, setBanner] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((p) => ({ ...p, [k]: v }));

  const validate = (): string => {
    if (!form.title.trim()) return "Title is required";
    if (!form.startDate || !form.endDate || !form.registrationDeadline) {
      return "All schedule dates are required";
    }
    const start = new Date(form.startDate).getTime();
    const end = new Date(form.endDate).getTime();
    const deadline = new Date(form.registrationDeadline).getTime();
    if (!(start < end)) return "Start date must be before end date";
    if (deadline > start) return "Registration deadline must not be after start";
    if (form.minTeamSize < 1 || form.maxTeamSize < 1) return "Team sizes must be positive";
    if (form.minTeamSize > form.maxTeamSize) return "Min team size must be ≤ max";
    if (banner && banner.size > 5 * 1024 * 1024) return "Banner must be 5MB or smaller";
    return "";
  };

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    const v = validate();
    if (v) {
      setError(v);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("title", form.title.trim());
      fd.append("description", form.description);
      fd.append("venue", form.venue.trim());
      fd.append("isOnline", String(form.isOnline));
      fd.append("startDate", new Date(form.startDate).toISOString());
      fd.append("endDate", new Date(form.endDate).toISOString());
      fd.append(
        "registrationDeadline",
        new Date(form.registrationDeadline).toISOString(),
      );
      fd.append("rules", form.rules);
      fd.append("submissionCriteria", form.submissionCriteria);
      fd.append("minTeamSize", String(form.minTeamSize));
      fd.append("maxTeamSize", String(form.maxTeamSize));
      fd.append("isPublished", String(form.isPublished));
      form.prizes
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((p) => fd.append("prizes[]", p));
      form.categories
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((c) => fd.append("categories[]", c));
      if (banner) fd.append("banner", banner);
      await onSubmit(fd);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setLoading(false);
    }
  };

  const field = (label: string, children: ReactNode) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={labelStyle}>{label}</span>
      {children}
    </label>
  );

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        background: B.card,
        border: `1px solid ${B.border}`,
        borderRadius: "1.25rem",
        padding: "1.75rem",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
        boxShadow: B.shadow,
        maxWidth: 720,
      }}
    >
      {field(
        "Title *",
        <input
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
          style={inputStyle}
          required
        />,
      )}
      {field(
        "Description",
        <textarea
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          rows={4}
          style={{ ...inputStyle, resize: "vertical" }}
        />,
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {field(
          "Registration deadline *",
          <input
            type="datetime-local"
            value={form.registrationDeadline}
            onChange={(e) => set("registrationDeadline", e.target.value)}
            style={inputStyle}
            required
          />,
        )}
        {field(
          "Start *",
          <input
            type="datetime-local"
            value={form.startDate}
            onChange={(e) => set("startDate", e.target.value)}
            style={inputStyle}
            required
          />,
        )}
        {field(
          "End *",
          <input
            type="datetime-local"
            value={form.endDate}
            onChange={(e) => set("endDate", e.target.value)}
            style={inputStyle}
            required
          />,
        )}
        {field(
          "Venue",
          <input
            value={form.venue}
            onChange={(e) => set("venue", e.target.value)}
            style={inputStyle}
            disabled={form.isOnline}
            placeholder={form.isOnline ? "Online event" : "KIET Auditorium"}
          />,
        )}
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: FONT, fontSize: 14 }}>
        <input
          type="checkbox"
          checked={form.isOnline}
          onChange={(e) => set("isOnline", e.target.checked)}
        />
        Online event
      </label>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {field(
          "Min team size",
          <input
            type="number"
            min={1}
            max={20}
            value={form.minTeamSize}
            onChange={(e) => set("minTeamSize", Number(e.target.value))}
            style={inputStyle}
          />,
        )}
        {field(
          "Max team size",
          <input
            type="number"
            min={1}
            max={20}
            value={form.maxTeamSize}
            onChange={(e) => set("maxTeamSize", Number(e.target.value))}
            style={inputStyle}
          />,
        )}
      </div>

      {field(
        "Categories (comma-separated)",
        <input
          value={form.categories}
          onChange={(e) => set("categories", e.target.value)}
          style={inputStyle}
          placeholder="AI/ML, Web, IoT"
        />,
      )}
      {field(
        "Prizes (comma-separated)",
        <input
          value={form.prizes}
          onChange={(e) => set("prizes", e.target.value)}
          style={inputStyle}
          placeholder="₹30,000, ₹15,000"
        />,
      )}
      {field(
        "Rules",
        <textarea
          value={form.rules}
          onChange={(e) => set("rules", e.target.value)}
          rows={3}
          style={{ ...inputStyle, resize: "vertical" }}
        />,
      )}
      {field(
        "Submission criteria",
        <textarea
          value={form.submissionCriteria}
          onChange={(e) => set("submissionCriteria", e.target.value)}
          rows={3}
          style={{ ...inputStyle, resize: "vertical" }}
        />,
      )}
      {field(
        "Banner image",
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setBanner(e.target.files?.[0] ?? null)}
        />,
      )}

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: FONT, fontSize: 14 }}>
        <input
          type="checkbox"
          checked={form.isPublished}
          onChange={(e) => set("isPublished", e.target.checked)}
        />
        Publish immediately (visible to students)
      </label>

      {error && (
        <div style={{ color: B.rose, fontSize: 13, fontFamily: FONT }}>{error}</div>
      )}

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <button type="button" onClick={onCancel} style={secondaryBtn} disabled={loading}>
          Cancel
        </button>
        <button type="submit" style={primaryBtn} disabled={loading}>
          {loading ? (
            <>
              <Loader2 size={16} style={{ animation: "spin .8s linear infinite" }} /> Saving…
            </>
          ) : (
            submitLabel
          )}
        </button>
      </div>
    </form>
  );
}

/* ─── Event teams (Phase 3) ─────────────────────── */
function EventTeamsSection({
  event,
  onCreated,
}: {
  event: CollabEvent;
  onCreated?: () => void;
}) {
  const [teams, setTeams] = useState<CollabTeam[]>([]);
  const [myTeams, setMyTeams] = useState<CollabTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createMax, setCreateMax] = useState(event.maxTeamSize);
  const [createErr, setCreateErr] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [eventTeams, mine] = await Promise.all([
        fetchTeamsForEvent(event.id, { limit: 50 }),
        fetchMyTeams().catch(() => [] as CollabTeam[]),
      ]);
      setTeams(eventTeams.data);
      setMyTeams(
        mine.filter((t) => teamEventId(t) === event.id || teamEventId(t) === event._id),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load teams");
      setTeams([]);
    } finally {
      setLoading(false);
    }
  }, [event.id, event._id]);

  useEffect(() => {
    void load();
  }, [load]);

  const myTeamForEvent = myTeams[0] ?? null;

  const handleJoin = async (teamId: string) => {
    setBusyId(teamId);
    setError("");
    try {
      await joinTeam(teamId);
      await load();
      onCreated?.();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Join failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async () => {
    if (!createName.trim()) {
      setCreateErr("Team name is required");
      return;
    }
    setCreating(true);
    setCreateErr("");
    try {
      await createTeam({
        team_name: createName.trim(),
        eventId: event.id,
        max_team_size: createMax,
        required_female_members: 0,
        required_skills: [],
      });
      setShowCreate(false);
      setCreateName("");
      await load();
      onCreated?.();
    } catch (err) {
      setCreateErr(
        err instanceof ApiError || err instanceof Error ? err.message : "Create failed",
      );
    } finally {
      setCreating(false);
    }
  };

  const sizeOptions = Array.from(
    { length: Math.max(1, event.maxTeamSize - event.minTeamSize + 1) },
    (_, i) => event.minTeamSize + i,
  );

  return (
    <Section title="Teams">
      {!event.isRegistered ? (
        <p style={{ ...bodyText, margin: 0 }}>
          Register for this event before joining or creating a team.
        </p>
      ) : (
        <>
          {myTeamForEvent && (
            <p style={{ ...bodyText, margin: "0 0 0.75rem" }}>
              Your team: <strong>{myTeamForEvent.team_name}</strong> (
              {myTeamForEvent.members?.length ?? 0}/{myTeamForEvent.max_team_size})
            </p>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {!myTeamForEvent && event.status !== "cancelled" && event.status !== "completed" && (
              <button
                type="button"
                style={secondaryBtn}
                onClick={() => setShowCreate((v) => !v)}
              >
                <Plus size={14} /> Create Team
              </button>
            )}
            <button type="button" style={secondaryBtn} onClick={() => void load()}>
              Refresh teams
            </button>
          </div>

          {showCreate && (
            <div
              style={{
                border: `1px solid ${B.border}`,
                borderRadius: 12,
                padding: 12,
                marginBottom: 12,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="Team name"
                style={{
                  fontFamily: FONT,
                  padding: "0.55rem 0.75rem",
                  borderRadius: 8,
                  border: `1.5px solid ${B.border}`,
                }}
              />
              <label style={{ fontFamily: FONT, fontSize: 13, color: B.muted }}>
                Max size{" "}
                <select
                  value={createMax}
                  onChange={(e) => setCreateMax(Number(e.target.value))}
                >
                  {sizeOptions.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              {createErr && <ErrorText text={createErr} />}
              <button
                type="button"
                style={primaryBtn}
                disabled={creating}
                onClick={() => void handleCreate()}
              >
                {creating ? "Creating…" : "Create"}
              </button>
            </div>
          )}

          {loading ? (
            <p style={bodyText}>Loading teams…</p>
          ) : teams.length === 0 ? (
            <p style={{ ...bodyText, margin: 0 }}>No teams yet for this event.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {teams.map((t) => {
                const id = String(t._id ?? t.id);
                const count = t.members?.length ?? t.memberCount ?? 0;
                const full = count >= t.max_team_size;
                const alreadyIn = myTeamForEvent && String(myTeamForEvent._id) === id;
                return (
                  <div
                    key={id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      alignItems: "center",
                      padding: "0.7rem 0.85rem",
                      borderRadius: 10,
                      border: `1px solid ${B.border}`,
                      background: B.bg,
                    }}
                  >
                    <div>
                      <div style={{ fontFamily: FONT, fontWeight: 700, color: B.dark }}>
                        {t.team_name}
                      </div>
                      <div style={{ fontFamily: FONT, fontSize: 12, color: B.muted }}>
                        {count}/{t.max_team_size} members
                        {t.required_skills?.length
                          ? ` · ${t.required_skills.join(", ")}`
                          : ""}
                      </div>
                    </div>
                    {!myTeamForEvent && !full && (
                      <button
                        type="button"
                        style={secondaryBtn}
                        disabled={busyId === id}
                        onClick={() => void handleJoin(id)}
                      >
                        {busyId === id ? "Joining…" : "Join"}
                      </button>
                    )}
                    {alreadyIn && (
                      <span style={{ fontSize: 12, color: B.green, fontFamily: FONT, fontWeight: 700 }}>
                        Your team
                      </span>
                    )}
                    {full && !alreadyIn && (
                      <span style={{ fontSize: 12, color: B.muted, fontFamily: FONT }}>Full</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {error && <ErrorText text={error} />}
        </>
      )}
    </Section>
  );
}

/* ─── Main Page ──────────────────────────────────── */
export default function HackathonsPage() {
  const { user } = useAuth();
  const [view, setView] = useState<View>({ mode: "list" });
  const [events, setEvents] = useState<CollabEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [managedOnly, setManagedOnly] = useState(false);
  const [detail, setDetail] = useState<CollabEvent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState("");
  const [participants, setParticipants] = useState<EventParticipantRow[]>([]);
  const [editSeed, setEditSeed] = useState<CollabEvent | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchEvents({
        status: filter === "all" ? undefined : filter,
        managed: managedOnly && canCreateEvents(user) ? true : undefined,
        limit: 50,
      });
      setEvents(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load events");
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [filter, managedOnly, user]);

  useEffect(() => {
    if (view.mode === "list") void loadList();
  }, [view.mode, loadList]);

  const openDetail = async (id: string) => {
    setView({ mode: "detail", id });
    setDetailLoading(true);
    setActionError("");
    try {
      const ev = await fetchEvent(id);
      setDetail(ev);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load event");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const openManage = async (id: string) => {
    setView({ mode: "manage", id });
    setDetailLoading(true);
    try {
      const [ev, parts] = await Promise.all([
        fetchEvent(id),
        fetchParticipants(id),
      ]);
      setDetail(ev);
      setParticipants(parts.data ?? []);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!detail) return;
    setActionLoading(true);
    setActionError("");
    try {
      const updated = await registerForEvent(detail.id);
      setDetail(updated);
      setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setActionLoading(false);
    }
  };

  const handleUnregister = async () => {
    if (!detail) return;
    setActionLoading(true);
    setActionError("");
    try {
      const updated = await unregisterFromEvent(detail.id);
      setDetail(updated);
      setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unregister failed");
    } finally {
      setActionLoading(false);
    }
  };

  /* ── Create ── */
  if (view.mode === "create") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <BackBtn onClick={() => setView({ mode: "list" })} label="Back to events" />
        <h1 style={pageTitle}>Create event</h1>
        <EventForm
          initial={emptyForm()}
          submitLabel="Create event"
          onCancel={() => setView({ mode: "list" })}
          onSubmit={async (fd) => {
            const created = await createEvent(fd);
            setView({ mode: "detail", id: created.id });
            setDetail(created);
          }}
        />
      </div>
    );
  }

  /* ── Edit ── */
  if (view.mode === "edit" && editSeed) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <BackBtn
          onClick={() => openDetail(editSeed.id)}
          label="Back to event"
        />
        <h1 style={pageTitle}>Edit event</h1>
        <EventForm
          initial={formFromEvent(editSeed)}
          submitLabel="Save changes"
          onCancel={() => openDetail(editSeed.id)}
          onSubmit={async (fd) => {
            const updated = await updateEvent(editSeed.id, fd);
            setEditSeed(null);
            setDetail(updated);
            setView({ mode: "detail", id: updated.id });
          }}
        />
      </div>
    );
  }

  /* ── Manage participants ── */
  if (view.mode === "manage") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <BackBtn
          onClick={() => (detail ? openDetail(detail.id) : setView({ mode: "list" }))}
          label="Back to event"
        />
        <h1 style={pageTitle}>Participants</h1>
        {detail && (
          <p style={{ color: B.muted, fontFamily: FONT, fontSize: 14, margin: 0 }}>
            {detail.title} · {detail.registrationCount} registered
          </p>
        )}
        {detailLoading ? (
          <LoadingBlock />
        ) : participants.length === 0 ? (
          <EmptyBlock text="No registrations yet." />
        ) : (
          <div
            style={{
              background: B.card,
              borderRadius: "1rem",
              border: `1px solid ${B.border}`,
              overflow: "hidden",
            }}
          >
            {participants.map((p, i) => (
              <div
                key={p.user?.id ?? i}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "0.9rem 1.1rem",
                  borderBottom: `1px solid ${B.border}`,
                  fontFamily: FONT,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: B.dark }}>
                    {p.user?.name ?? "Unknown"}
                  </div>
                  <div style={{ fontSize: 12, color: B.muted }}>
                    {p.user?.email}
                    {p.user?.branch ? ` · ${p.user.branch}` : ""}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: B.muted }}>
                  {formatEventDate(p.registeredAt)}
                </div>
              </div>
            ))}
          </div>
        )}
        {actionError && <ErrorText text={actionError} />}
      </div>
    );
  }

  /* ── Detail ── */
  if (view.mode === "detail") {
    const ev = detail;
    const manage = canManageEvent(user, ev ?? ({ organizer: "" } as CollabEvent));
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", maxWidth: 820 }}>
        <BackBtn onClick={() => setView({ mode: "list" })} label="Back to events" />
        {detailLoading || !ev ? (
          <LoadingBlock />
        ) : (
          <>
            {ev.banner ? (
              <img
                src={ev.banner}
                alt=""
                style={{
                  width: "100%",
                  maxHeight: 280,
                  objectFit: "cover",
                  borderRadius: "1.25rem",
                  border: `1px solid ${B.border}`,
                }}
              />
            ) : null}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <StatusChip status={ev.status} />
              {!ev.isPublished && (
                <span style={{ fontSize: 12, color: B.amber, fontWeight: 700, fontFamily: FONT }}>
                  Draft · not visible to students
                </span>
              )}
            </div>
            <h1 style={{ ...pageTitle, fontSize: "1.55rem" }}>{ev.title}</h1>
            <p style={{ color: B.muted, fontFamily: FONT, lineHeight: 1.65, margin: 0 }}>
              {ev.description || "No description provided."}
            </p>

            <MetaGrid
              items={[
                { icon: <Calendar size={14} />, label: "Starts", value: formatEventDate(ev.startDate) },
                { icon: <Calendar size={14} />, label: "Ends", value: formatEventDate(ev.endDate) },
                {
                  icon: <Calendar size={14} />,
                  label: "Reg. deadline",
                  value: formatEventDate(ev.registrationDeadline),
                },
                {
                  icon: <MapPin size={14} />,
                  label: "Location",
                  value: ev.isOnline ? "Online" : ev.venue || "TBA",
                },
                {
                  icon: <Users size={14} />,
                  label: "Team size",
                  value: `${ev.minTeamSize}–${ev.maxTeamSize}`,
                },
                {
                  icon: <Trophy size={14} />,
                  label: "Registrations",
                  value: String(ev.registrationCount),
                },
              ]}
            />

            {typeof ev.organizer === "object" && (
              <p style={{ fontFamily: FONT, fontSize: 13, color: B.muted }}>
                Organized by <strong style={{ color: B.dark }}>{ev.organizer.name}</strong>
              </p>
            )}

            {ev.categories.length > 0 && (
              <TagRow tags={ev.categories} />
            )}
            {ev.prizes.length > 0 && (
              <Section title="Prizes">
                <ul style={{ margin: 0, paddingLeft: 18, fontFamily: FONT, color: B.dark }}>
                  {ev.prizes.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </Section>
            )}
            {ev.rules && (
              <Section title="Rules">
                <p style={bodyText}>{ev.rules}</p>
              </Section>
            )}
            {ev.submissionCriteria && (
              <Section title="Submission criteria">
                <p style={bodyText}>{ev.submissionCriteria}</p>
              </Section>
            )}

            <EventTeamsSection event={ev} />

            {actionError && <ErrorText text={actionError} />}

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {user?.role === "student" || user?.role === "faculty" || user?.role === "admin" ? (
                ev.isRegistered ? (
                  <>
                    <button style={{ ...primaryBtn, background: B.green }} disabled>
                      <CheckCircle2 size={16} /> Registered
                    </button>
                    {ev.registrationState === "registered" && ev.status === "upcoming" && (
                      <button
                        style={secondaryBtn}
                        disabled={actionLoading}
                        onClick={() => void handleUnregister()}
                      >
                        Unregister
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    style={primaryBtn}
                    disabled={
                      actionLoading ||
                      !ev.registrationOpen ||
                      ev.registrationState !== "open"
                    }
                    onClick={() => void handleRegister()}
                  >
                    {actionLoading ? "Working…" : registrationLabel(ev)}
                    {ev.registrationState === "open" && <ArrowUpRight size={14} />}
                  </button>
                )
              ) : null}

              {manage && (
                <>
                  <button
                    style={secondaryBtn}
                    onClick={() => {
                      setEditSeed(ev);
                      setView({ mode: "edit", id: ev.id });
                    }}
                  >
                    <Edit3 size={14} /> Edit
                  </button>
                  <button style={secondaryBtn} onClick={() => void openManage(ev.id)}>
                    <Users size={14} /> Participants ({ev.registrationCount})
                  </button>
                  {!ev.isPublished && (
                    <button
                      style={secondaryBtn}
                      disabled={actionLoading}
                      onClick={async () => {
                        setActionLoading(true);
                        try {
                          const u = await publishEvent(ev.id);
                          setDetail(u);
                        } catch (err) {
                          setActionError(
                            err instanceof Error ? err.message : "Publish failed",
                          );
                        } finally {
                          setActionLoading(false);
                        }
                      }}
                    >
                      <Megaphone size={14} /> Publish
                    </button>
                  )}
                  {ev.status !== "cancelled" && (
                    <button
                      style={{ ...secondaryBtn, color: B.rose, borderColor: "rgba(229,62,106,0.35)" }}
                      disabled={actionLoading}
                      onClick={async () => {
                        if (!confirm("Cancel this event? Students will no longer be able to register.")) return;
                        setActionLoading(true);
                        try {
                          const u = await cancelEvent(ev.id);
                          setDetail(u);
                        } catch (err) {
                          setActionError(
                            err instanceof Error ? err.message : "Cancel failed",
                          );
                        } finally {
                          setActionLoading(false);
                        }
                      }}
                    >
                      <Ban size={14} /> Cancel event
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  /* ── List ── */
  const visibleEvents = events.filter((ev) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      ev.title.toLowerCase().includes(q) ||
      ev.description.toLowerCase().includes(q) ||
      ev.categories.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.35rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          alignItems: "flex-start",
        }}
      >
        <div>
          <h1 style={pageTitle}>Hackathons & Events</h1>
          <p style={{ margin: "0.25rem 0 0", color: B.muted, fontSize: 13, fontFamily: FONT }}>
            Browse published events, register before the deadline, or manage your own.
          </p>
        </div>
        {canCreateEvents(user) && (
          <button style={primaryBtn} onClick={() => setView({ mode: "create" })}>
            <Plus size={16} /> Create event
          </button>
        )}
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div
          style={{
            flex: 1,
            minWidth: 220,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: B.card,
            border: `1.5px solid ${B.border}`,
            borderRadius: "0.875rem",
            padding: "0.65rem 1rem",
          }}
        >
          <Search size={16} style={{ color: B.muted }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events…"
            style={{
              border: "none",
              outline: "none",
              flex: 1,
              fontFamily: FONT,
              fontSize: 14,
              background: "transparent",
            }}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              style={{ border: "none", background: "none", cursor: "pointer", color: B.muted }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        {(
          [
            ["all", "All"],
            ["upcoming", "Upcoming"],
            ["ongoing", "Ongoing"],
            ["completed", "Completed"],
            ["cancelled", "Cancelled"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            style={{
              padding: "0.5rem 0.9rem",
              borderRadius: 999,
              border: `1.5px solid ${filter === id ? B.dark : B.border}`,
              background: filter === id ? B.dark : B.card,
              color: filter === id ? "#fff" : B.dark,
              fontWeight: 700,
              fontSize: 12,
              fontFamily: FONT,
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
        {canCreateEvents(user) && (
          <button
            onClick={() => setManagedOnly((p) => !p)}
            style={{
              padding: "0.5rem 0.9rem",
              borderRadius: 999,
              border: `1.5px solid ${managedOnly ? B.dark : B.border}`,
              background: managedOnly ? B.dark : B.card,
              color: managedOnly ? "#fff" : B.dark,
              fontWeight: 700,
              fontSize: 12,
              fontFamily: FONT,
              cursor: "pointer",
            }}
          >
            My events
          </button>
        )}
      </div>

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorText text={error} />
      ) : visibleEvents.length === 0 ? (
        <EmptyBlock text="No events found. Try another filter, or create one if you’re faculty/admin." />
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
            gap: "1rem",
          }}
        >
          {visibleEvents.map((ev) => (
            <button
              key={ev.id}
              onClick={() => void openDetail(ev.id)}
              style={{
                textAlign: "left",
                background: B.card,
                border: `1px solid ${B.border}`,
                borderRadius: "1.15rem",
                padding: 0,
                overflow: "hidden",
                cursor: "pointer",
                boxShadow: B.shadow,
                fontFamily: FONT,
              }}
            >
              {ev.banner ? (
                <img
                  src={ev.banner}
                  alt=""
                  style={{ width: "100%", height: 140, objectFit: "cover", display: "block" }}
                />
              ) : (
                <div
                  style={{
                    height: 100,
                    background: "rgba(40,41,44,0.05)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: B.muted,
                  }}
                >
                  <Trophy size={28} />
                </div>
              )}
              <div style={{ padding: "1rem 1.1rem 1.15rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                  <StatusChip status={ev.status} />
                  {!ev.isPublished && (
                    <span style={{ fontSize: 11, color: B.amber, fontWeight: 700 }}>Draft</span>
                  )}
                </div>
                <div style={{ fontWeight: 800, color: B.dark, fontSize: 15, marginBottom: 6 }}>
                  {ev.title}
                </div>
                <div style={{ fontSize: 12, color: B.muted, marginBottom: 8 }}>
                  {formatEventDate(ev.startDate)}
                </div>
                <div style={{ fontSize: 12, color: B.muted, display: "flex", gap: 10 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Users size={12} /> {ev.registrationCount}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <MapPin size={12} /> {ev.isOnline ? "Online" : ev.venue || "TBA"}
                  </span>
                </div>
                {ev.isRegistered && (
                  <div style={{ marginTop: 8, fontSize: 12, fontWeight: 700, color: B.green }}>
                    You’re registered
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

/* ─── Small UI helpers ───────────────────────────── */
function BackBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        border: "none",
        background: "none",
        color: B.muted,
        cursor: "pointer",
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: 13,
        padding: 0,
        width: "fit-content",
      }}
    >
      <ArrowLeft size={14} /> {label}
    </button>
  );
}

function LoadingBlock() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        color: B.muted,
        fontFamily: FONT,
        padding: "2rem 0",
      }}
    >
      <Loader2 size={18} style={{ animation: "spin .8s linear infinite" }} /> Loading…
    </div>
  );
}

function EmptyBlock({ text }: { text: string }) {
  return (
    <div
      style={{
        padding: "2.5rem 1.5rem",
        textAlign: "center",
        background: B.card,
        borderRadius: "1rem",
        border: `1px dashed ${B.border}`,
        color: B.muted,
        fontFamily: FONT,
        fontSize: 14,
      }}
    >
      {text}
    </div>
  );
}

function ErrorText({ text }: { text: string }) {
  return (
    <div
      style={{
        padding: "0.75rem 1rem",
        background: "rgba(229,62,106,0.06)",
        border: "1px solid rgba(229,62,106,0.2)",
        borderRadius: "0.75rem",
        color: B.rose,
        fontFamily: FONT,
        fontSize: 13,
      }}
    >
      {text}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div
      style={{
        background: B.card,
        border: `1px solid ${B.border}`,
        borderRadius: "1rem",
        padding: "1.1rem 1.25rem",
      }}
    >
      <h3
        style={{
          margin: "0 0 0.6rem",
          fontSize: 13,
          fontWeight: 800,
          fontFamily: FONT,
          color: B.dark,
        }}
      >
        {title}
      </h3>
      {children}
    </div>
  );
}

function TagRow({ tags }: { tags: string[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {tags.map((t) => (
        <span
          key={t}
          style={{
            padding: "0.25rem 0.65rem",
            borderRadius: 999,
            background: "rgba(40,41,44,0.07)",
            fontSize: 12,
            fontWeight: 600,
            fontFamily: FONT,
            color: B.dark,
          }}
        >
          {t}
        </span>
      ))}
    </div>
  );
}

function MetaGrid({
  items,
}: {
  items: { icon: ReactNode; label: string; value: string }[];
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
        gap: 10,
      }}
    >
      {items.map((it) => (
        <div
          key={it.label}
          style={{
            background: B.card,
            border: `1px solid ${B.border}`,
            borderRadius: "0.9rem",
            padding: "0.85rem 1rem",
            fontFamily: FONT,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              color: B.muted,
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
              marginBottom: 4,
            }}
          >
            {it.icon} {it.label}
          </div>
          <div style={{ color: B.dark, fontWeight: 700, fontSize: 13 }}>{it.value}</div>
        </div>
      ))}
    </div>
  );
}

const pageTitle: CSSProperties = {
  fontSize: "1.3rem",
  fontWeight: 900,
  color: B.dark,
  fontFamily: FONT,
  letterSpacing: "-0.04em",
  margin: 0,
};

const labelStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: B.muted,
  fontFamily: FONT,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
};

const inputStyle: CSSProperties = {
  border: `1.5px solid ${B.border}`,
  borderRadius: "0.75rem",
  padding: "0.7rem 0.9rem",
  fontSize: 14,
  fontFamily: FONT,
  color: B.dark,
  background: "rgba(40,41,44,0.02)",
  outline: "none",
};

const primaryBtn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "0.7rem 1.2rem",
  borderRadius: 999,
  border: "none",
  background: B.dark,
  color: "#fff",
  fontWeight: 700,
  fontSize: 13,
  fontFamily: FONT,
  cursor: "pointer",
};

const secondaryBtn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "0.7rem 1.1rem",
  borderRadius: 999,
  border: `1.5px solid ${B.border}`,
  background: B.card,
  color: B.dark,
  fontWeight: 700,
  fontSize: 13,
  fontFamily: FONT,
  cursor: "pointer",
};

const bodyText: CSSProperties = {
  margin: 0,
  whiteSpace: "pre-wrap",
  fontFamily: FONT,
  fontSize: 14,
  color: B.dark,
  lineHeight: 1.65,
};
