import { apiFetch, resolveAssetUrl } from "./api";
import type { AuthUser, UserRole } from "./authUser";

export type EventStatus = "upcoming" | "ongoing" | "completed" | "cancelled";

export type RegistrationState =
  | "open"
  | "registered"
  | "closed"
  | "cancelled"
  | "completed"
  | "unpublished";

export interface EventOrganizer {
  id?: string;
  _id?: string;
  name: string;
  email?: string;
  avatar?: string;
  role?: UserRole;
}

export interface CollabEvent {
  id: string;
  _id?: string;
  title: string;
  description: string;
  banner: string;
  venue: string;
  isOnline: boolean;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  rules: string;
  prizes: string[];
  categories: string[];
  submissionCriteria: string;
  minTeamSize: number;
  maxTeamSize: number;
  organizer: EventOrganizer | string;
  status: EventStatus;
  isPublished: boolean;
  registrationClosed: boolean;
  registrationCount: number;
  isRegistered: boolean;
  registrationOpen: boolean;
  registrationState: RegistrationState;
  createdAt?: string;
  updatedAt?: string;
}

export interface EventParticipantRow {
  registeredAt: string;
  user: {
    id: string;
    name: string;
    email?: string;
    avatar?: string;
    branch?: string;
    department?: string;
    skills?: string[];
  } | null;
}

export interface EventListResponse {
  data: CollabEvent[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

function asArray(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(String);
  return [];
}

export function normalizeEvent(raw: unknown): CollabEvent {
  const e = (raw ?? {}) as Record<string, unknown>;
  const id = String(e.id ?? e._id ?? "");
  const organizerRaw = e.organizer;
  let organizer: EventOrganizer | string = "";
  if (organizerRaw && typeof organizerRaw === "object") {
    const o = organizerRaw as Record<string, unknown>;
    organizer = {
      id: String(o.id ?? o._id ?? ""),
      _id: String(o._id ?? o.id ?? ""),
      name: String(o.name ?? "Organizer"),
      email: typeof o.email === "string" ? o.email : undefined,
      avatar: typeof o.avatar === "string" ? o.avatar : undefined,
      role: o.role as UserRole | undefined,
    };
  } else if (organizerRaw) {
    organizer = String(organizerRaw);
  }

  const status = (
    ["upcoming", "ongoing", "completed", "cancelled"] as const
  ).includes(e.status as EventStatus)
    ? (e.status as EventStatus)
    : "upcoming";

  const registrationState = (
    [
      "open",
      "registered",
      "closed",
      "cancelled",
      "completed",
      "unpublished",
    ] as const
  ).includes(e.registrationState as RegistrationState)
    ? (e.registrationState as RegistrationState)
    : "closed";

  return {
    id,
    _id: id,
    title: String(e.title ?? ""),
    description: String(e.description ?? ""),
    banner: resolveAssetUrl(String(e.banner ?? "")),
    venue: String(e.venue ?? ""),
    isOnline: Boolean(e.isOnline),
    startDate: String(e.startDate ?? ""),
    endDate: String(e.endDate ?? ""),
    registrationDeadline: String(e.registrationDeadline ?? ""),
    rules: String(e.rules ?? ""),
    prizes: asArray(e.prizes),
    categories: asArray(e.categories),
    submissionCriteria: String(e.submissionCriteria ?? ""),
    minTeamSize: Number(e.minTeamSize ?? 1),
    maxTeamSize: Number(e.maxTeamSize ?? 4),
    organizer,
    status,
    isPublished: Boolean(e.isPublished),
    registrationClosed: Boolean(e.registrationClosed),
    registrationCount: Number(e.registrationCount ?? 0),
    isRegistered: Boolean(e.isRegistered),
    registrationOpen: Boolean(e.registrationOpen),
    registrationState,
    createdAt: typeof e.createdAt === "string" ? e.createdAt : undefined,
    updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : undefined,
  };
}

export function organizerId(event: CollabEvent): string {
  if (typeof event.organizer === "string") return event.organizer;
  return String(event.organizer.id ?? event.organizer._id ?? "");
}

export function canManageEvent(user: AuthUser | null, event: CollabEvent): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  if (user.role === "faculty" && organizerId(event) === user.id) return true;
  return false;
}

export function canCreateEvents(user: AuthUser | null): boolean {
  return Boolean(user && (user.role === "admin" || user.role === "faculty"));
}

export function formatEventDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function fetchEvents(
  params: Record<string, string | number | boolean | undefined> = {},
): Promise<EventListResponse> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "" || v === false) continue;
    qs.set(k, String(v));
  }
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await apiFetch<EventListResponse>(`/api/events${suffix}`);
  return {
    data: (res.data ?? []).map(normalizeEvent),
    pagination: res.pagination,
  };
}

export async function fetchEvent(id: string): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>(`/api/events/${id}`);
  return normalizeEvent(res.data);
}

export async function createEvent(form: FormData): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>("/api/events", {
    method: "POST",
    body: form,
  });
  return normalizeEvent(res.data);
}

export async function updateEvent(
  id: string,
  form: FormData,
): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>(`/api/events/${id}`, {
    method: "PATCH",
    body: form,
  });
  return normalizeEvent(res.data);
}

export async function publishEvent(id: string): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>(`/api/events/${id}/publish`, {
    method: "POST",
  });
  return normalizeEvent(res.data);
}

export async function cancelEvent(id: string): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>(`/api/events/${id}/cancel`, {
    method: "POST",
  });
  return normalizeEvent(res.data);
}

export async function registerForEvent(id: string): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>(`/api/events/${id}/register`, {
    method: "POST",
  });
  return normalizeEvent(res.data);
}

export async function unregisterFromEvent(id: string): Promise<CollabEvent> {
  const res = await apiFetch<{ data: unknown }>(`/api/events/${id}/register`, {
    method: "DELETE",
  });
  return normalizeEvent(res.data);
}

export async function fetchParticipants(
  id: string,
  page = 1,
): Promise<{
  data: EventParticipantRow[];
  pagination?: EventListResponse["pagination"];
  meta?: { registrationCount?: number };
}> {
  const res = await apiFetch<{
    data: EventParticipantRow[];
    pagination?: EventListResponse["pagination"];
    meta?: { registrationCount?: number };
  }>(`/api/events/${id}/participants?page=${page}&limit=20`);
  return res;
}
