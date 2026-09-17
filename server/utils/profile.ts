import { AvailabilityStatus, BRANCHES, IUser } from "../models/User.js";

export const AVAILABILITY_STATUSES: readonly AvailabilityStatus[] = [
  "available",
  "busy",
  "away",
];

const FORBIDDEN_PROFILE_FIELDS = new Set([
  "role",
  "email",
  "password",
  "points",
  "badges",
  "onboardingCompleted",
  "profileCompleted",
  "_id",
  "id",
  "userId",
  "createdAt",
  "updatedAt",
  "__v",
]);

const SCALAR_FIELDS = [
  "name",
  "bio",
  "department",
  "branch",
  "passout_year",
  "gender",
  "availability_status",
  "github_url",
  "linkedin_url",
  "website_url",
] as const;

export type ProfileScalar = (typeof SCALAR_FIELDS)[number];

export interface ProfileUpdates {
  name?: string;
  bio?: string;
  department?: string;
  branch?: string;
  passout_year?: number;
  gender?: string;
  availability_status?: AvailabilityStatus;
  github_url?: string;
  linkedin_url?: string;
  website_url?: string;
  skills?: string[];
  interests?: string[];
  avatar?: string;
}

function asRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object") return {};
  return body as Record<string, unknown>;
}

/** Coerce a value to a trimmed, non-empty string array */
export function normaliseArray(val: unknown): string[] {
  if (!val) return [];
  const arr = Array.isArray(val) ? val : String(val).split(",");
  return arr
    .map((s: unknown) => String(s).trim())
    .filter(Boolean)
    .slice(0, 30);
}

export function stripForbiddenFields(
  body: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...body };
  for (const key of FORBIDDEN_PROFILE_FIELDS) {
    delete out[key];
  }
  return out;
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function isGithubHandleOrUrl(value: string): boolean {
  if (!value) return true;
  if (/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(value)) return true;
  try {
    const u = new URL(value);
    return (
      (u.protocol === "http:" || u.protocol === "https:") &&
      /(^|\.)github\.com$/i.test(u.hostname)
    );
  } catch {
    return false;
  }
}

function isLinkedinHandleOrUrl(value: string): boolean {
  if (!value) return true;
  if (/^[A-Za-z0-9_-]{3,100}$/.test(value)) return true;
  try {
    const u = new URL(value);
    return (
      (u.protocol === "http:" || u.protocol === "https:") &&
      /(^|\.)linkedin\.com$/i.test(u.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Multipart forms send `skills[]` rather than `skills`.
 * Also coerce numeric strings from FormData.
 */
export function normaliseProfileBody(
  raw: unknown,
): Record<string, unknown> {
  const body = stripForbiddenFields(asRecord(raw));

  if (body.skills === undefined && body["skills[]"] !== undefined) {
    body.skills = body["skills[]"];
  }
  if (body.interests === undefined && body["interests[]"] !== undefined) {
    body.interests = body["interests[]"];
  }
  delete body["skills[]"];
  delete body["interests[]"];

  if (typeof body.passout_year === "string" && body.passout_year.trim()) {
    body.passout_year = Number(body.passout_year);
  }

  return body;
}

export function validateProfilePayload(
  body: Record<string, unknown>,
): string | null {
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) return "name is required";
    if (name.length > 100) return "name must be 100 characters or fewer";
  }

  if (body.bio !== undefined) {
    const bio = String(body.bio);
    if (bio.length > 1000) return "bio must be 1000 characters or fewer";
  }

  if (body.department !== undefined) {
    const dept = String(body.department);
    if (dept.length > 120) return "department must be 120 characters or fewer";
  }

  if (body.branch !== undefined) {
    const branch = String(body.branch).trim();
    if (branch && !(BRANCHES as readonly string[]).includes(branch) && branch !== "Other") {
      // Allow known branches; also allow empty (cleared) values
      if (branch.length > 40) return "branch is invalid";
    }
  }

  if (body.passout_year !== undefined) {
    const year = Number(body.passout_year);
    const currentYear = new Date().getFullYear();
    if (
      !Number.isInteger(year) ||
      year < currentYear - 10 ||
      year > currentYear + 10
    ) {
      return `passout_year must be between ${currentYear - 10} and ${currentYear + 10}`;
    }
  }

  if (body.availability_status !== undefined) {
    const status = String(body.availability_status);
    if (!AVAILABILITY_STATUSES.includes(status as AvailabilityStatus)) {
      return "availability_status must be available, busy, or away";
    }
  }

  if (body.github_url !== undefined && !isGithubHandleOrUrl(String(body.github_url).trim())) {
    return "github_url must be a GitHub username or https://github.com/… URL";
  }

  if (
    body.linkedin_url !== undefined &&
    !isLinkedinHandleOrUrl(String(body.linkedin_url).trim())
  ) {
    return "linkedin_url must be a LinkedIn handle or https://linkedin.com/in/… URL";
  }

  if (body.website_url !== undefined) {
    const site = String(body.website_url).trim();
    if (site && !isHttpUrl(site)) {
      return "website_url must be a valid http(s) URL";
    }
  }

  if (body.gender !== undefined) {
    const gender = String(body.gender);
    if (!["male", "female", "other", "prefer_not_to_say"].includes(gender)) {
      return "gender is invalid";
    }
  }

  return null;
}

export function buildProfileUpdates(
  body: Record<string, unknown>,
  current: { skills?: string[]; interests?: string[] },
): ProfileUpdates {
  const updates: ProfileUpdates = {};

  for (const key of SCALAR_FIELDS) {
    if (body[key] === undefined) continue;
    if (key === "name" || key === "bio" || key === "department" || key === "branch") {
      updates[key] = String(body[key]).trim();
    } else if (key === "passout_year") {
      updates.passout_year = Number(body[key]);
    } else if (key === "availability_status") {
      updates.availability_status = String(body[key]) as AvailabilityStatus;
    } else {
      updates[key] = String(body[key]).trim();
    }
  }

  if (body.skills !== undefined) {
    updates.skills = normaliseArray(body.skills);
  } else {
    const toAdd = normaliseArray(body.addSkills);
    const toRemove = normaliseArray(body.removeSkills).map((s) => s.toLowerCase());
    if (toAdd.length || toRemove.length) {
      let merged = [...(current.skills ?? [])];
      if (toAdd.length) merged = [...new Set([...merged, ...toAdd])];
      if (toRemove.length) {
        merged = merged.filter((s) => !toRemove.includes(s.toLowerCase()));
      }
      updates.skills = merged;
    }
  }

  if (body.interests !== undefined) {
    updates.interests = normaliseArray(body.interests);
  } else {
    const toAdd = normaliseArray(body.addInterests);
    const toRemove = normaliseArray(body.removeInterests).map((s) =>
      s.toLowerCase(),
    );
    if (toAdd.length || toRemove.length) {
      let merged = [...(current.interests ?? [])];
      if (toAdd.length) merged = [...new Set([...merged, ...toAdd])];
      if (toRemove.length) {
        merged = merged.filter((s) => !toRemove.includes(s.toLowerCase()));
      }
      updates.interests = merged;
    }
  }

  return updates;
}

/** True when the student has finished first-login onboarding. */
export function isOnboardingComplete(user: {
  onboardingCompleted?: boolean;
  role?: string;
}): boolean {
  if (user.role && user.role !== "student") return true;
  return Boolean(user.onboardingCompleted);
}

/**
 * Required profile fields that must be present to mark onboarding complete.
 * Branch + passout year are auto-filled from email, so we also require
 * a bio or at least one skill so the student actually reviews the form.
 */
export function hasRequiredOnboardingFields(user: {
  name?: string;
  branch?: string;
  passout_year?: number;
  bio?: string;
  skills?: string[];
}): boolean {
  const name = String(user.name ?? "").trim();
  const branch = String(user.branch ?? "").trim();
  const bio = String(user.bio ?? "").trim();
  const skills = user.skills ?? [];
  const year = Number(user.passout_year);
  return Boolean(
    name &&
      branch &&
      Number.isInteger(year) &&
      year > 0 &&
      (bio.length > 0 || skills.length > 0),
  );
}

export function toPublicUser(user: IUser | Record<string, unknown>): Record<string, unknown> {
  const obj = (user as IUser).toObject
    ? (user as IUser).toObject()
    : { ...(user as Record<string, unknown>) };
  delete obj.password;
  delete obj.__v;
  const id = String(obj.id ?? obj._id ?? "");
  const onboardingCompleted = Boolean(obj.onboardingCompleted);
  return {
    ...obj,
    id,
    _id: id,
    onboardingCompleted,
    profileCompleted: onboardingCompleted,
  };
}
