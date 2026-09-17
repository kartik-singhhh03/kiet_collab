import { Request, Response } from "express";
import path from "path";
import fs from "fs";
import mongoose from "mongoose";
import User from "../models/User.js";
import Team from "../models/Team.js";
import Event, { IEvent } from "../models/Event.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  extractPublicId,
  deleteFromCloudinary,
} from "../utils/cloudinaryHelper.js";
import {
  normaliseProfileBody,
  validateProfilePayload,
  buildProfileUpdates,
  toPublicUser,
  hasRequiredOnboardingFields,
} from "../utils/profile.js";
import {
  computeCompatibility,
  radarCoordinates,
} from "../utils/matching.js";
import { computeAcademicYear } from "../models/User.js";

function uploadedAvatarUrl(file: Express.Multer.File | undefined): string | undefined {
  if (!file) return undefined;
  const anyFile = file as Express.Multer.File & { path?: string };
  // Cloudinary storage exposes the hosted URL on `path`
  if (anyFile.path && /^https?:\/\//i.test(anyFile.path)) {
    return anyFile.path;
  }
  if (file.filename) {
    return `/uploads/avatars/${file.filename}`;
  }
  return undefined;
}

async function removeOldAvatar(url?: string): Promise<void> {
  if (!url) return;
  if (url.startsWith("/uploads/")) {
    const fp = path.join(process.cwd(), url.replace(/^\//, ""));
    await fs.promises.unlink(fp).catch(() => undefined);
    return;
  }
  if (url.includes("cloudinary") || url.includes("res.cloudinary.com")) {
    await deleteFromCloudinary(extractPublicId(url));
  }
}

async function applyProfile(req: Request, completeOnboarding: boolean) {
  const body = normaliseProfileBody(req.body ?? {});
  const validationError = validateProfilePayload(body);
  if (validationError) {
    return { error: validationError, status: 400 as const };
  }

  const updates = buildProfileUpdates(body, {
    skills: req.user?.skills,
    interests: req.user?.interests,
  });

  const newAvatar = uploadedAvatarUrl(req.file);
  if (newAvatar) {
    await removeOldAvatar(req.user?.avatar);
    updates.avatar = newAvatar;
  }

  const user = await User.findByIdAndUpdate(req.user!._id, updates, {
    new: true,
    runValidators: true,
  }).select("-password -__v");

  if (!user) {
    return { error: "User not found", status: 404 as const };
  }

  if (completeOnboarding) {
    if (!hasRequiredOnboardingFields(user)) {
      return {
        error:
          "Complete your name, branch, passout year, and add a bio or at least one skill to finish onboarding",
        status: 400 as const,
      };
    }
    if (!user.onboardingCompleted) {
      user.onboardingCompleted = true;
      await user.save({ validateModifiedOnly: true });
    }
  }

  return { user };
}

// ─── GET /api/users/me ──────────────────────────────────────────────────────
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).select("-password -__v");
  if (!user) return sendError(res, "User not found", 404);
  sendSuccess(res, { data: toPublicUser(user) });
});

// ─── PUT /api/users/me ──────────────────────────────────────────────────────
export const updateMe = asyncHandler(async (req: Request, res: Response) => {
  const result = await applyProfile(req, false);
  if ("error" in result && result.error) {
    return sendError(res, result.error, result.status ?? 400);
  }
  sendSuccess(res, { data: toPublicUser(result.user!) });
});

// ─── POST /api/users/me/onboarding ──────────────────────────────────────────
/** First-login profile completion. Sets onboardingCompleted when valid. */
export const completeOnboarding = asyncHandler(
  async (req: Request, res: Response) => {
    if (req.user?.onboardingCompleted) {
      const user = await User.findById(req.user._id).select("-password -__v");
      if (!user) return sendError(res, "User not found", 404);
      return sendSuccess(res, {
        message: "Onboarding already completed",
        data: toPublicUser(user),
      });
    }

    const result = await applyProfile(req, true);
    if ("error" in result && result.error) {
      return sendError(res, result.error, result.status ?? 400);
    }
    sendSuccess(res, {
      message: "Onboarding completed",
      data: toPublicUser(result.user!),
    });
  },
);

// ─── GET /api/users/search ────────────────────────────────────────────────────
/**
 * Collaborator discovery.
 * Query: q, skills, interests, branch, department, passout_year | academicYear,
 *        availability_status | availability, gender, eventId, teamId,
 *        sort=compatibility|points|activity, page, limit
 *
 * Reference profile is ALWAYS the JWT user (never client-supplied userId).
 */
export const searchUsers = asyncHandler(async (req: Request, res: Response) => {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(
    40,
    Math.max(1, parseInt(String(req.query.limit ?? "20"), 10) || 20),
  );
  const sortMode = String(req.query.sort ?? "compatibility").toLowerCase();

  const viewerId = String(req.user!._id);
  const viewer = await User.findById(viewerId)
    .select("skills interests availability_status name")
    .lean();
  if (!viewer) return sendError(res, "User not found", 404);

  const parseList = (raw: unknown) =>
    String(raw ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const filterSkills = parseList(req.query.skills);
  const filterInterests = parseList(req.query.interests);

  const query: Record<string, unknown> = {
    _id: { $ne: req.user!._id },
    role: "student",
  };

  if (filterSkills.length) {
    query.skills = {
      $in: filterSkills.map((s) => new RegExp(`^${escapeRegex(s)}$`, "i")),
    };
  }
  if (filterInterests.length) {
    query.interests = {
      $in: filterInterests.map((s) => new RegExp(`^${escapeRegex(s)}$`, "i")),
    };
  }
  if (req.query.gender) query.gender = req.query.gender;
  if (req.query.branch) query.branch = req.query.branch;
  if (req.query.department) {
    query.department = {
      $regex: escapeRegex(String(req.query.department)),
      $options: "i",
    };
  }
  if (req.query.passout_year) {
    query.passout_year = Number(req.query.passout_year);
  }
  if (req.query.academicYear || req.query.year) {
    const year = Number(req.query.academicYear ?? req.query.year);
    if (year >= 1 && year <= 4) {
      const now = new Date();
      const cal = now.getFullYear();
      const mon = now.getMonth() + 1;
      const sessionStart = mon >= 7 ? cal : cal - 1;
      query.passout_year = sessionStart + (5 - year);
    }
  }

  const avail =
    req.query.availability_status ?? req.query.availability ?? undefined;
  if (avail && ["available", "busy", "away"].includes(String(avail))) {
    query.availability_status = String(avail);
  }

  const qText = String(req.query.q ?? "").trim();
  if (qText) {
    query.$or = [
      { name: { $regex: escapeRegex(qText), $options: "i" } },
      { bio: { $regex: escapeRegex(qText), $options: "i" } },
      { skills: { $regex: escapeRegex(qText), $options: "i" } },
      { interests: { $regex: escapeRegex(qText), $options: "i" } },
    ];
  }

  let requiredSkills: string[] = [];
  let teamEventId: string | null = null;
  const teamIdRaw = String(req.query.teamId ?? "").trim();
  if (teamIdRaw) {
    if (!mongoose.isValidObjectId(teamIdRaw)) {
      return sendError(res, "Invalid teamId", 400);
    }
    const team = await Team.findById(teamIdRaw).lean();
    if (!team) return sendError(res, "Team not found", 404);
    requiredSkills = Array.isArray(team.required_skills)
      ? team.required_skills
      : [];
    teamEventId = String(team.eventId);
  }

  let event: IEvent | null = null;
  const eventIdRaw = String(req.query.eventId ?? teamEventId ?? "").trim();
  if (eventIdRaw) {
    if (!mongoose.isValidObjectId(eventIdRaw)) {
      return sendError(res, "Invalid eventId", 400);
    }
    event = await Event.findById(eventIdRaw);
    if (!event) return sendError(res, "Event not found", 404);
  }

  const registeredOnly =
    req.query.registeredOnly === "true" || req.query.registeredOnly === "1";
  if (registeredOnly && event) {
    const registeredIds = (event.registrations ?? []).map((r) => {
      if (r && typeof r === "object" && "user" in r) {
        return (r as { user: unknown }).user;
      }
      return r;
    });
    query._id = { $ne: req.user!._id, $in: registeredIds };
  }

  const POOL = Math.min(200, Math.max(limit * 5, 60));
  const dbSort: Record<string, 1 | -1> =
    sortMode === "points"
      ? { points: -1, lastActive: -1 }
      : { lastActive: -1, points: -1 };

  const [pool, total] = await Promise.all([
    User.find(query)
      .select("-password -__v")
      .sort(dbSort)
      .limit(POOL)
      .lean(),
    User.countDocuments(query),
  ]);

  let registeredSet = new Set<string>();
  let inTeamSet = new Set<string>();
  if (event) {
    registeredSet = new Set(
      (event.registrations ?? []).map((r) => {
        if (r && typeof r === "object" && "user" in r) {
          const u = (r as { user: unknown }).user;
          if (u && typeof u === "object" && u !== null && "_id" in u) {
            return String((u as { _id: unknown })._id);
          }
          return String(u);
        }
        return String(r);
      }),
    );
    const eventTeams = await Team.find({ eventId: event._id })
      .select("members")
      .lean();
    for (const t of eventTeams) {
      for (const m of t.members ?? []) {
        inTeamSet.add(String(m));
      }
    }
  }

  type Scored = Record<string, unknown> & {
    compatibilityScore: number;
    matchScore: number;
    radar?: { angle: number; ring: 0 | 1 | 2; radiusNorm: number };
  };

  const scored: Scored[] = pool.map((u) => {
    const explanation = computeCompatibility(
      {
        skills: viewer.skills,
        interests: viewer.interests,
        availability_status: viewer.availability_status,
      },
      {
        skills: u.skills,
        interests: u.interests,
        availability_status: u.availability_status,
      },
      { requiredSkills },
    );
    const publicUser = toPublicUser(u);
    delete (publicUser as { email?: string }).email;
    if (publicUser.academicYear === undefined && u.passout_year) {
      publicUser.academicYear = computeAcademicYear(Number(u.passout_year));
    }

    const uid = String(u._id);
    const eventEligibility = event
      ? {
          registeredForEvent: registeredSet.has(uid),
          alreadyInTeamForEvent: inTeamSet.has(uid),
          availableToJoinTeam: registeredSet.has(uid) && !inTeamSet.has(uid),
        }
      : undefined;

    return {
      ...publicUser,
      compatibilityScore: explanation.compatibilityScore,
      matchScore: explanation.compatibilityScore / 100,
      sharedSkills: explanation.sharedSkills,
      sharedInterests: explanation.sharedInterests,
      matchedRequiredSkills: explanation.matchedRequiredSkills,
      missingRequiredSkills: explanation.missingRequiredSkills,
      reasons: explanation.reasons,
      availability: explanation.availability,
      radar: radarCoordinates(uid, explanation.compatibilityScore),
      eventEligibility,
    };
  });

  if (sortMode === "compatibility" || !["points", "activity"].includes(sortMode)) {
    scored.sort((a, b) => {
      if (b.compatibilityScore !== a.compatibilityScore) {
        return b.compatibilityScore - a.compatibilityScore;
      }
      return String(a.id).localeCompare(String(b.id));
    });
  }

  const bandCounts = { 0: 0, 1: 0, 2: 0 };
  for (const row of scored) {
    const ring = (row.radar as { ring: 0 | 1 | 2 }).ring;
    const idx = bandCounts[ring]++;
    row.radar = radarCoordinates(
      String(row.id ?? row._id),
      row.compatibilityScore,
      idx,
    );
  }

  const skip = (page - 1) * limit;
  const pageRows = scored.slice(skip, skip + limit);
  const scoredTotal =
    sortMode === "compatibility" || !["points", "activity"].includes(sortMode)
      ? scored.length
      : total;

  sendSuccess(res, {
    data: pageRows,
    pagination: {
      page,
      limit,
      total: scoredTotal,
      pages: Math.ceil(scoredTotal / limit) || 1,
      poolSize: pool.length,
      truncated: total > POOL,
    },
    meta: {
      sort: sortMode,
      teamId: teamIdRaw || null,
      eventId: event ? String(event._id) : null,
      requiredSkills,
      viewerId,
    },
  });
});

// ─── GET /api/users/:id ─────────────────────────────────────────────────────
export const getUserById = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.params.id).select("-password -__v");
  if (!user) return sendError(res, "User not found", 404);
  sendSuccess(res, { data: toPublicUser(user) });
});

// ─── GET /api/users  (admin — paginated list) ────────────────────────────────
export const listUsers = asyncHandler(async (req: Request, res: Response) => {
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(50, parseInt(req.query.limit as string) || 20);
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find().select("-password -__v").skip(skip).limit(limit).lean(),
    User.countDocuments(),
  ]);

  sendSuccess(res, {
    data: users.map((u) => toPublicUser(u)),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

// ─── DELETE /api/users/:id  (admin only) ─────────────────────────────────────
export const deleteUser = asyncHandler(async (req: Request, res: Response) => {
  if (String(req.user!._id) === String(req.params.id)) {
    return sendError(res, "You cannot delete your own account from this endpoint", 400);
  }
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return sendError(res, "User not found", 404);
  sendSuccess(res, { message: "User deleted" });
});

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
