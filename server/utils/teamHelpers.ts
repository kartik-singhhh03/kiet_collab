import { Types } from "mongoose";
import Event, { IEvent, EventStatus } from "../models/Event.js";
import Team, { ITeam } from "../models/Team.js";
import User from "../models/User.js";
import { deriveEventStatus } from "./eventHelpers.js";

export type TeamEligibilityFail = {
  ok: false;
  message: string;
  status: number;
};
export type TeamEligibilityOk = { ok: true; event: IEvent; status: EventStatus };

function registrationUserId(entry: unknown): string {
  if (!entry) return "";
  if (typeof entry === "object" && entry !== null && "user" in entry) {
    const u = (entry as { user: unknown }).user;
    if (u && typeof u === "object" && u !== null && "_id" in u) {
      return String((u as { _id: unknown })._id);
    }
    return String(u);
  }
  return String(entry);
}

export function isUserRegisteredForEvent(
  event: { registrations?: unknown[] },
  userId: string,
): boolean {
  if (!event.registrations?.length) return false;
  return event.registrations.some((r) => registrationUserId(r) === userId);
}

/**
 * Whether the event still allows creating/joining teams.
 * Registration deadline is enforced separately for CREATE.
 */
export function canFormTeamsForEvent(
  event: IEvent,
  now: Date = new Date(),
): TeamEligibilityFail | { ok: true; status: EventStatus } {
  if (!event.isPublished) {
    return { ok: false, message: "Event is not published", status: 403 };
  }
  const status = deriveEventStatus(
    event.startDate,
    event.endDate,
    event.status,
    now,
  );
  if (status === "cancelled") {
    return { ok: false, message: "Event is cancelled", status: 400 };
  }
  if (status === "completed") {
    return { ok: false, message: "Event is completed", status: 400 };
  }
  return { ok: true, status };
}

/** Stricter check for creating a brand-new team (must still be within reg window). */
export function canCreateTeamForEvent(
  event: IEvent,
  now: Date = new Date(),
): TeamEligibilityFail | { ok: true; status: EventStatus } {
  const base = canFormTeamsForEvent(event, now);
  if (!base.ok) return base;
  if (event.registrationClosed) {
    return { ok: false, message: "Registration is closed", status: 400 };
  }
  if (now.getTime() > new Date(event.registrationDeadline).getTime()) {
    return {
      ok: false,
      message: "Registration deadline has passed — cannot create new teams",
      status: 400,
    };
  }
  return base;
}

export async function loadEventForTeamOps(
  eventId: string,
): Promise<IEvent | null> {
  if (!Types.ObjectId.isValid(eventId)) return null;
  return Event.findById(eventId);
}

/**
 * Matching rule (case-insensitive):
 * If required_skills is non-empty, the joining student must have
 * ALL of the required skills on their profile.
 */
export function meetsRequiredSkills(
  userSkills: string[] | undefined,
  required: string[] | undefined,
): boolean {
  const req = (required ?? [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!req.length) return true;
  const have = new Set(
    (userSkills ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean),
  );
  return req.every((s) => have.has(s));
}

export function countFemales(
  members: Array<{ gender?: string }>,
): number {
  return members.filter((m) => m.gender === "female").length;
}

/**
 * Female quota: if remaining slots are all needed for females,
 * only female joiners may fill those slots.
 */
export function femaleQuotaBlocksJoin(opts: {
  requiredFemale: number;
  currentFemaleCount: number;
  currentMemberCount: number;
  maxTeamSize: number;
  joinerGender?: string;
}): boolean {
  const {
    requiredFemale,
    currentFemaleCount,
    currentMemberCount,
    maxTeamSize,
    joinerGender,
  } = opts;
  if (requiredFemale <= 0) return false;
  const remainingSlots = maxTeamSize - currentMemberCount;
  const femaleStillNeeded = requiredFemale - currentFemaleCount;
  if (femaleStillNeeded <= 0) return false;
  if (remainingSlots <= femaleStillNeeded && joinerGender !== "female") {
    return true;
  }
  return false;
}

export function validateTeamSizeAgainstEvent(
  teamMax: number,
  eventMin: number,
  eventMax: number,
): string | null {
  if (!Number.isInteger(teamMax) || teamMax < 1) {
    return "max_team_size must be a positive integer";
  }
  if (teamMax < eventMin || teamMax > eventMax) {
    return `max_team_size must be between ${eventMin} and ${eventMax} (event limits)`;
  }
  return null;
}

export function memberIds(team: {
  members: Array<Types.ObjectId | { _id?: unknown } | string>;
}): string[] {
  return team.members.map((m) => {
    if (m && typeof m === "object" && "_id" in m) return String(m._id);
    return String(m);
  });
}

export function isTeamMember(
  team: { members: Array<Types.ObjectId | { _id?: unknown } | string> },
  userId: string,
): boolean {
  return memberIds(team).includes(userId);
}

export function isTeamOwner(
  team: { created_by: Types.ObjectId | { _id?: unknown } | string },
  userId: string,
): boolean {
  const owner =
    team.created_by &&
    typeof team.created_by === "object" &&
    "_id" in team.created_by
      ? String(team.created_by._id)
      : String(team.created_by);
  return owner === userId;
}

/** User already in any team for this event? */
export async function findUserTeamForEvent(
  eventId: string | Types.ObjectId,
  userId: string | Types.ObjectId,
): Promise<ITeam | null> {
  return Team.findOne({ eventId, members: userId });
}

export async function getUserGenderAndSkills(userId: string): Promise<{
  gender?: string;
  skills: string[];
} | null> {
  const user = await User.findById(userId).select("gender skills").lean();
  if (!user) return null;
  return {
    gender: user.gender,
    skills: Array.isArray(user.skills) ? user.skills : [],
  };
}

export function normalizeSkillList(val: unknown): string[] {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : String(val).split(",");
  return arr
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 30);
}

export function toPublicTeam(team: Record<string, unknown> | ITeam) {
  const obj =
    typeof (team as ITeam).toObject === "function"
      ? (team as ITeam).toObject()
      : { ...(team as Record<string, unknown>) };
  const id = String(obj._id ?? obj.id ?? "");
  const members = Array.isArray(obj.members) ? obj.members : [];
  return {
    ...obj,
    id,
    _id: id,
    eventId: obj.eventId
      ? typeof obj.eventId === "object" && obj.eventId !== null && "_id" in (obj.eventId as object)
        ? {
            ...(obj.eventId as object),
            id: String((obj.eventId as { _id: unknown })._id),
          }
        : obj.eventId
      : null,
    memberCount: members.length,
    slotsRemaining: Math.max(
      0,
      Number(obj.max_team_size ?? 0) - members.length,
    ),
  };
}
