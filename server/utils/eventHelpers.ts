import { EventStatus } from "../models/Event.js";

export const EVENT_STATUSES: readonly EventStatus[] = [
  "upcoming",
  "ongoing",
  "completed",
  "cancelled",
];

export const MAX_TEAM_SIZE = 20;
export const MAX_TITLE = 200;
export const MAX_DESCRIPTION = 10000;
export const MAX_RULES = 10000;
export const MAX_CRITERIA = 5000;
export const MAX_VENUE = 300;
export const MAX_PRIZES = 20;
export const MAX_CATEGORIES = 15;

export interface EventPayloadInput {
  title?: unknown;
  description?: unknown;
  venue?: unknown;
  isOnline?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  registrationDeadline?: unknown;
  submissionDeadline?: unknown;
  rules?: unknown;
  prizes?: unknown;
  categories?: unknown;
  submissionCriteria?: unknown;
  minTeamSize?: unknown;
  maxTeamSize?: unknown;
  status?: unknown;
  isPublished?: unknown;
  registrationClosed?: unknown;
}

export interface NormalizedEventFields {
  title?: string;
  description?: string;
  venue?: string;
  isOnline?: boolean;
  startDate?: Date;
  endDate?: Date;
  registrationDeadline?: Date;
  submissionDeadline?: Date;
  rules?: string;
  prizes?: string[];
  categories?: string[];
  submissionCriteria?: string;
  minTeamSize?: number;
  maxTeamSize?: number;
  status?: EventStatus;
  isPublished?: boolean;
  registrationClosed?: boolean;
}

function asBool(val: unknown): boolean | undefined {
  if (val === undefined) return undefined;
  if (typeof val === "boolean") return val;
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return undefined;
}

function asStringArray(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, Math.max(MAX_PRIZES, MAX_CATEGORIES));
  }
  return String(val)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, Math.max(MAX_PRIZES, MAX_CATEGORIES));
}

function parseDate(val: unknown, field: string): Date {
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) {
    throw new Error(`${field} must be a valid date`);
  }
  return d;
}

/**
 * Coerce multipart / JSON body into typed event fields.
 * Does not include organizer, banner, or registrations — those are server-derived.
 */
export function normalizeEventBody(
  body: EventPayloadInput,
  { partial = false }: { partial?: boolean } = {},
): NormalizedEventFields {
  const out: NormalizedEventFields = {};

  if (body.title !== undefined || !partial) {
    if (body.title !== undefined) out.title = String(body.title).trim();
  }
  if (body.description !== undefined) {
    out.description = String(body.description);
  }
  if (body.venue !== undefined) out.venue = String(body.venue).trim();
  if (body.isOnline !== undefined) out.isOnline = asBool(body.isOnline) ?? false;
  if (body.rules !== undefined) out.rules = String(body.rules);
  if (body.submissionCriteria !== undefined) {
    out.submissionCriteria = String(body.submissionCriteria);
  }
  if (body.prizes !== undefined || (body as Record<string, unknown>)["prizes[]"] !== undefined) {
    const raw = body.prizes ?? (body as Record<string, unknown>)["prizes[]"];
    out.prizes = asStringArray(raw).slice(0, MAX_PRIZES);
  }
  if (
    body.categories !== undefined ||
    (body as Record<string, unknown>)["categories[]"] !== undefined
  ) {
    const raw =
      body.categories ?? (body as Record<string, unknown>)["categories[]"];
    out.categories = asStringArray(raw).slice(0, MAX_CATEGORIES);
  }

  if (body.startDate !== undefined) {
    out.startDate = parseDate(body.startDate, "startDate");
  }
  if (body.endDate !== undefined) {
    out.endDate = parseDate(body.endDate, "endDate");
  }
  if (body.registrationDeadline !== undefined) {
    out.registrationDeadline = parseDate(
      body.registrationDeadline,
      "registrationDeadline",
    );
  }
  if (body.submissionDeadline !== undefined && body.submissionDeadline !== "") {
    out.submissionDeadline = parseDate(
      body.submissionDeadline,
      "submissionDeadline",
    );
  }

  if (body.minTeamSize !== undefined) {
    out.minTeamSize = Number(body.minTeamSize);
  }
  if (body.maxTeamSize !== undefined) {
    out.maxTeamSize = Number(body.maxTeamSize);
  }

  if (body.isPublished !== undefined) {
    out.isPublished = asBool(body.isPublished);
  }
  if (body.registrationClosed !== undefined) {
    out.registrationClosed = asBool(body.registrationClosed);
  }
  if (body.status !== undefined) {
    out.status = String(body.status) as EventStatus;
  }

  return out;
}

export function validateEventFields(
  fields: NormalizedEventFields,
  {
    requireAll = false,
    existing,
  }: {
    requireAll?: boolean;
    existing?: {
      startDate?: Date;
      endDate?: Date;
      registrationDeadline?: Date;
      submissionDeadline?: Date;
      minTeamSize?: number;
      maxTeamSize?: number;
      status?: EventStatus;
      registrationCount?: number;
    };
  } = {},
): string | null {
  if (requireAll || fields.title !== undefined) {
    if (!fields.title || !fields.title.trim()) return "title is required";
    if (fields.title.length > MAX_TITLE) {
      return `title must be ${MAX_TITLE} characters or fewer`;
    }
  }

  if (fields.description !== undefined && fields.description.length > MAX_DESCRIPTION) {
    return `description must be ${MAX_DESCRIPTION} characters or fewer`;
  }
  if (fields.rules !== undefined && fields.rules.length > MAX_RULES) {
    return `rules must be ${MAX_RULES} characters or fewer`;
  }
  if (
    fields.submissionCriteria !== undefined &&
    fields.submissionCriteria.length > MAX_CRITERIA
  ) {
    return `submissionCriteria must be ${MAX_CRITERIA} characters or fewer`;
  }
  if (fields.venue !== undefined && fields.venue.length > MAX_VENUE) {
    return `venue must be ${MAX_VENUE} characters or fewer`;
  }

  const start = fields.startDate ?? existing?.startDate;
  const end = fields.endDate ?? existing?.endDate;
  const deadline =
    fields.registrationDeadline ?? existing?.registrationDeadline;
  const submissionDeadline =
    fields.submissionDeadline ?? existing?.submissionDeadline;

  if (requireAll) {
    if (!start) return "startDate is required";
    if (!end) return "endDate is required";
    if (!deadline) return "registrationDeadline is required";
  }

  if (start && end && start.getTime() >= end.getTime()) {
    return "startDate must be before endDate";
  }
  if (deadline && start && deadline.getTime() > start.getTime()) {
    return "registrationDeadline must not be after startDate";
  }
  if (submissionDeadline && start && submissionDeadline.getTime() < start.getTime()) {
    return "submissionDeadline must be on or after startDate";
  }

  const min = fields.minTeamSize ?? existing?.minTeamSize ?? 1;
  const max = fields.maxTeamSize ?? existing?.maxTeamSize ?? 4;

  if (fields.minTeamSize !== undefined || fields.maxTeamSize !== undefined || requireAll) {
    if (!Number.isInteger(min) || min < 1 || min > MAX_TEAM_SIZE) {
      return `minTeamSize must be an integer between 1 and ${MAX_TEAM_SIZE}`;
    }
    if (!Number.isInteger(max) || max < 1 || max > MAX_TEAM_SIZE) {
      return `maxTeamSize must be an integer between 1 and ${MAX_TEAM_SIZE}`;
    }
    if (min > max) return "minTeamSize must be <= maxTeamSize";
  }

  if (fields.status !== undefined) {
    if (!EVENT_STATUSES.includes(fields.status)) {
      return "status must be upcoming, ongoing, completed, or cancelled";
    }
  }

  // Prevent resurrecting a cancelled/completed event into open registration without care
  if (
    existing?.status === "completed" &&
    fields.status &&
    fields.status !== "completed" &&
    fields.status !== "cancelled"
  ) {
    return "completed events cannot be reopened";
  }

  if (
    existing &&
    (existing.registrationCount ?? 0) > 0 &&
    fields.minTeamSize !== undefined &&
    fields.maxTeamSize !== undefined &&
    fields.maxTeamSize < existing.maxTeamSize! &&
    fields.maxTeamSize < 1
  ) {
    // no-op safeguard; real constraint is min<=max already
  }

  return null;
}

/**
 * Derive lifecycle status from dates unless the event is cancelled.
 * cancelled is always sticky until an admin/organizer explicitly changes it
 * (we only allow cancel via dedicated path / status=cancelled).
 */
export function deriveEventStatus(
  startDate: Date,
  endDate: Date,
  current: EventStatus,
  now: Date = new Date(),
): EventStatus {
  if (current === "cancelled") return "cancelled";
  const t = now.getTime();
  if (t < startDate.getTime()) return "upcoming";
  if (t <= endDate.getTime()) return "ongoing";
  return "completed";
}

export function canRegisterForEvent(
  event: {
    status: EventStatus;
    isPublished: boolean;
    registrationClosed: boolean;
    registrationDeadline: Date;
    startDate: Date;
    endDate: Date;
  },
  now: Date = new Date(),
): { ok: true } | { ok: false; message: string; status: number } {
  if (!event.isPublished) {
    return { ok: false, message: "Event is not published", status: 403 };
  }
  if (event.status === "cancelled") {
    return { ok: false, message: "Event is cancelled", status: 400 };
  }
  if (event.status === "completed" || now.getTime() > event.endDate.getTime()) {
    return { ok: false, message: "Event is completed", status: 400 };
  }
  if (event.registrationClosed) {
    return { ok: false, message: "Registration is closed", status: 400 };
  }
  if (now.getTime() > event.registrationDeadline.getTime()) {
    return {
      ok: false,
      message: "Registration deadline has passed",
      status: 400,
    };
  }
  return { ok: true };
}

export function canUnregisterFromEvent(
  event: {
    status: EventStatus;
    registrationDeadline: Date;
    registrationClosed: boolean;
  },
  now: Date = new Date(),
): { ok: true } | { ok: false; message: string; status: number } {
  if (event.status === "cancelled") {
    return { ok: false, message: "Event is cancelled", status: 400 };
  }
  if (event.status === "completed") {
    return { ok: false, message: "Event is completed", status: 400 };
  }
  if (event.status === "ongoing") {
    return {
      ok: false,
      message: "Cannot unregister after the event has started",
      status: 400,
    };
  }
  if (now.getTime() > event.registrationDeadline.getTime()) {
    return {
      ok: false,
      message: "Cannot unregister after the registration deadline",
      status: 400,
    };
  }
  return { ok: true };
}

export function uploadedBannerUrl(
  file: Express.Multer.File | undefined,
): string | undefined {
  if (!file) return undefined;
  const anyFile = file as Express.Multer.File & { path?: string };
  if (anyFile.path && /^https?:\/\//i.test(anyFile.path)) return anyFile.path;
  if (file.filename) return `/uploads/events/${file.filename}`;
  return undefined;
}
