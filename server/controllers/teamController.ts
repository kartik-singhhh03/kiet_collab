import { Request, Response } from "express";
import mongoose from "mongoose";
import Team from "../models/Team.js";
import Event from "../models/Event.js";
import Invite from "../models/Invite.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  canCreateTeamForEvent,
  canFormTeamsForEvent,
  countFemales,
  femaleQuotaBlocksJoin,
  findUserTeamForEvent,
  getUserGenderAndSkills,
  isTeamMember,
  isTeamOwner,
  isUserRegisteredForEvent,
  meetsRequiredSkills,
  memberIds,
  normalizeSkillList,
  toPublicTeam,
  validateTeamSizeAgainstEvent,
} from "../utils/teamHelpers.js";

const MEMBER_SELECT = "name avatar gender branch department skills";
const OWNER_SELECT = "name avatar";
const EVENT_SELECT =
  "title status isPublished minTeamSize maxTeamSize startDate endDate registrationDeadline";

/* ─── POST /api/teams/create ───────────────────────────────────────────────── */

export const createTeam = asyncHandler(async (req: Request, res: Response) => {
  const {
    team_name,
    eventId,
    required_skills,
    required_female_members,
    max_team_size,
  } = req.body ?? {};

  if (!team_name?.trim()) return sendError(res, "team_name is required");
  if (!eventId || !mongoose.isValidObjectId(String(eventId))) {
    return sendError(res, "Valid eventId is required");
  }

  const event = await Event.findById(eventId);
  if (!event) return sendError(res, "Event not found", 404);

  const formation = canCreateTeamForEvent(event);
  if (!formation.ok) return sendError(res, formation.message, formation.status);

  const uid = String(req.user!._id);
  if (!isUserRegisteredForEvent(event, uid)) {
    return sendError(
      res,
      "You must be registered for this event to create a team",
      403,
    );
  }

  const existingMembership = await findUserTeamForEvent(event._id, req.user!._id);
  if (existingMembership) {
    return sendError(
      res,
      "You already belong to a team for this event",
      409,
    );
  }

  const parsedMax = Number(max_team_size ?? event.maxTeamSize);
  const sizeErr = validateTeamSizeAgainstEvent(
    parsedMax,
    event.minTeamSize,
    event.maxTeamSize,
  );
  if (sizeErr) return sendError(res, sizeErr);

  const parsedFemale = Number(required_female_members ?? 0);
  if (!Number.isInteger(parsedFemale) || parsedFemale < 0) {
    return sendError(res, "required_female_members must be a non-negative integer");
  }
  if (parsedFemale > parsedMax) {
    return sendError(
      res,
      "required_female_members cannot exceed max_team_size",
    );
  }

  const name = String(team_name).trim();
  if (name.length < 3 || name.length > 50) {
    return sendError(res, "team_name must be between 3 and 50 characters");
  }

  const dup = await Team.findOne({ eventId: event._id, team_name: name });
  if (dup) {
    return sendError(
      res,
      `A team named "${name}" already exists for this event`,
      409,
    );
  }

  const skills = normalizeSkillList(required_skills);

  try {
    const team = await Team.create({
      team_name: name,
      eventId: event._id,
      hackathon_name: event.title, // denormalized display only
      created_by: req.user!._id,
      members: [req.user!._id],
      required_skills: skills,
      required_female_members: parsedFemale,
      max_team_size: parsedMax,
    });

    const populated = await Team.findById(team._id)
      .populate("members", MEMBER_SELECT)
      .populate("created_by", OWNER_SELECT)
      .populate("eventId", EVENT_SELECT)
      .lean();

    sendSuccess(res, { data: toPublicTeam(populated as Record<string, unknown>) }, 201);
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: number }).code === 11000
    ) {
      return sendError(
        res,
        `A team named "${name}" already exists for this event`,
        409,
      );
    }
    throw err;
  }
});

/* ─── POST /api/teams/join/:teamId ─────────────────────────────────────────── */

export const joinTeam = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.teamId)) {
    return sendError(res, "Invalid team id", 400);
  }

  const team = await Team.findById(req.params.teamId);
  if (!team) return sendError(res, "Team not found", 404);

  const event = await Event.findById(team.eventId);
  if (!event) return sendError(res, "Event not found", 404);

  const formation = canFormTeamsForEvent(event);
  if (!formation.ok) return sendError(res, formation.message, formation.status);

  const uid = String(req.user!._id);
  if (!isUserRegisteredForEvent(event, uid)) {
    return sendError(
      res,
      "You must be registered for this event to join a team",
      403,
    );
  }

  if (isTeamMember(team, uid)) {
    return sendError(res, "You are already a member of this team", 400);
  }

  const otherTeam = await findUserTeamForEvent(team.eventId, req.user!._id);
  if (otherTeam) {
    return sendError(
      res,
      "You already belong to another team for this event",
      409,
    );
  }

  const profile = await getUserGenderAndSkills(uid);
  if (!profile) return sendError(res, "User not found", 404);

  if (!meetsRequiredSkills(profile.skills, team.required_skills)) {
    return sendError(
      res,
      `You must have all required skills: ${team.required_skills.join(", ")}`,
      400,
    );
  }

  // Pre-check female quota with populated genders
  if (team.required_female_members > 0) {
    const populated = await Team.findById(team._id)
      .populate("members", "gender")
      .lean();
    const females = countFemales(
      (populated?.members ?? []) as Array<{ gender?: string }>,
    );
    if (
      femaleQuotaBlocksJoin({
        requiredFemale: team.required_female_members,
        currentFemaleCount: females,
        currentMemberCount: team.members.length,
        maxTeamSize: team.max_team_size,
        joinerGender: profile.gender,
      })
    ) {
      return sendError(
        res,
        "Team requires more female members for remaining slots",
        400,
      );
    }
  }

  // Atomic conditional add — capacity + not already member
  const updated = await Team.findOneAndUpdate(
    {
      _id: team._id,
      members: { $ne: req.user!._id },
      $expr: { $lt: [{ $size: "$members" }, "$max_team_size"] },
    },
    { $addToSet: { members: req.user!._id } },
    { new: true },
  )
    .populate("members", MEMBER_SELECT)
    .populate("created_by", OWNER_SELECT)
    .populate("eventId", EVENT_SELECT);

  if (!updated) {
    const again = await Team.findById(team._id);
    if (again && isTeamMember(again, uid)) {
      return sendError(res, "You are already a member of this team", 400);
    }
    if (again && again.members.length >= again.max_team_size) {
      return sendError(res, `Team is full (max ${again.max_team_size} members)`, 400);
    }
    return sendError(res, "Unable to join team", 400);
  }

  // Decline pending invites to this user for this event (they're now on a team)
  await Invite.updateMany(
    {
      toUserId: req.user!._id,
      eventId: team.eventId,
      status: "pending",
    },
    { $set: { status: "declined" } },
  );

  sendSuccess(res, { data: toPublicTeam(updated) });
});

/* ─── DELETE /api/teams/remove/:teamId/:userId ─────────────────────────────── */

export const removeMember = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.teamId)) {
      return sendError(res, "Invalid team id", 400);
    }
    const team = await Team.findById(req.params.teamId);
    if (!team) return sendError(res, "Team not found", 404);

    const actorId = String(req.user!._id);
    const isAdmin = req.user!.role === "admin";
    if (!isTeamOwner(team, actorId) && !isAdmin) {
      return sendError(res, "Only the team owner can remove members", 403);
    }

    const targetId = String(req.params.userId);
    if (targetId === String(team.created_by)) {
      return sendError(res, "Team owner cannot be removed — transfer ownership by leaving", 400);
    }
    if (!isTeamMember(team, targetId)) {
      return sendError(res, "User is not a member of this team", 404);
    }

    if (team.required_female_members > 0) {
      const leavingUser = await User.findById(targetId).select("gender").lean();
      if (leavingUser?.gender === "female") {
        const populated = await team.populate("members", "gender");
        const femaleCount = countFemales(populated.members as Array<{ gender?: string }>);
        if (femaleCount - 1 < team.required_female_members) {
          return sendError(
            res,
            "Cannot remove member: team would fall below required female member count",
            400,
          );
        }
      }
    }

    const updated = await Team.findOneAndUpdate(
      { _id: team._id, members: targetId },
      { $pull: { members: targetId } },
      { new: true },
    )
      .populate("members", MEMBER_SELECT)
      .populate("created_by", OWNER_SELECT)
      .populate("eventId", EVENT_SELECT);

    if (!updated) return sendError(res, "Unable to remove member", 400);

    // Cancel pending invites FROM this team that are no longer relevant
    sendSuccess(res, {
      message: "Member removed successfully",
      data: toPublicTeam(updated),
    });
  },
);

/* ─── GET /api/teams/user/my-teams ─────────────────────────────────────────── */

export const getMyTeams = asyncHandler(async (req: Request, res: Response) => {
  const teams = await Team.find({ members: req.user!._id })
    .populate("members", MEMBER_SELECT)
    .populate("created_by", OWNER_SELECT)
    .populate("eventId", EVENT_SELECT)
    .sort({ createdAt: -1 })
    .lean();

  sendSuccess(res, {
    data: teams.map((t) => toPublicTeam(t as Record<string, unknown>)),
    count: teams.length,
  });
});

/* ─── GET /api/teams/event/:eventId ────────────────────────────────────────── */

export const getTeamsForEvent = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.eventId)) {
      return sendError(res, "Invalid event id", 400);
    }
    const event = await Event.findById(req.params.eventId).lean();
    if (!event) return sendError(res, "Event not found", 404);

    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(50, parseInt(String(req.query.limit ?? "20"), 10) || 20);
    const availableOnly =
      req.query.available === "true" || req.query.available === "1";

    const filter: Record<string, unknown> = { eventId: event._id };
    // Visibility: unpublished events — only registered users / staff see teams
    if (!event.isPublished) {
      const uid = req.user ? String(req.user._id) : "";
      const isStaff =
        req.user &&
        (req.user.role === "admin" || req.user.role === "faculty");
      if (!isStaff && !isUserRegisteredForEvent(event, uid)) {
        return sendError(res, "Event not found", 404);
      }
    }

    let teams = await Team.find(filter)
      .populate("members", MEMBER_SELECT)
      .populate("created_by", OWNER_SELECT)
      .populate("eventId", EVENT_SELECT)
      .sort({ createdAt: -1 })
      .lean();

    if (availableOnly) {
      teams = teams.filter((t) => t.members.length < t.max_team_size);
    }

    const total = teams.length;
    const slice = teams.slice((page - 1) * limit, page * limit);

    sendSuccess(res, {
      data: slice.map((t) => toPublicTeam(t as Record<string, unknown>)),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
      },
      meta: {
        eventId: String(event._id),
        eventTitle: event.title,
        viewerRegistered: req.user
          ? isUserRegisteredForEvent(event, String(req.user._id))
          : false,
      },
    });
  },
);

/* ─── GET /api/teams/:teamId ───────────────────────────────────────────────── */

export const getTeam = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.teamId)) {
    return sendError(res, "Invalid team id", 400);
  }
  const team = await Team.findById(req.params.teamId)
    .populate("members", MEMBER_SELECT)
    .populate("created_by", OWNER_SELECT)
    .populate("eventId", EVENT_SELECT)
    .lean();

  if (!team) return sendError(res, "Team not found", 404);
  sendSuccess(res, { data: toPublicTeam(team as Record<string, unknown>) });
});

/* ─── GET /api/teams/:teamId/messages ──────────────────────────────────────── */

export const getTeamMessages = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.teamId)) {
      return sendError(res, "Invalid team id", 400);
    }
    const team = await Team.findById(req.params.teamId).lean();
    if (!team) return sendError(res, "Team not found", 404);

    if (!isTeamMember(team, String(req.user!._id))) {
      return sendError(res, "Access denied: not a team member", 403);
    }

    const limit = Math.min(200, parseInt(String(req.query.limit || "100"), 10));
    const before = req.query.before
      ? new Date(String(req.query.before))
      : undefined;

    const query: Record<string, unknown> = { team_id: req.params.teamId };
    if (before) query.timestamp = { $lt: before };

    const messages = await Message.find(query)
      .populate("sender_id", "name avatar")
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    // Chronological ascending for the chat UI
    messages.reverse();

    sendSuccess(res, {
      data: messages,
      meta: { limit, hasMore: messages.length === limit },
    });
  },
);

/* ─── DELETE /api/teams/:teamId ────────────────────────────────────────────── */

export const deleteTeam = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.teamId)) {
    return sendError(res, "Invalid team id", 400);
  }
  const team = await Team.findById(req.params.teamId);
  if (!team) return sendError(res, "Team not found", 404);

  const actorId = String(req.user!._id);
  const isAdmin = req.user!.role === "admin";
  if (!isTeamOwner(team, actorId) && !isAdmin) {
    return sendError(res, "Only the team owner or admin can delete the team", 403);
  }

  await Invite.deleteMany({ teamId: team._id });
  // Preserve messages for Phase 5 — do not cascade-delete chat history here
  // (existing code deleted messages; Phase 3 says don't add destructive chat cleanup.
  //  We stop deleting messages to avoid destroying chat infra prematurely.)
  await team.deleteOne();
  sendSuccess(res, { message: "Team deleted successfully" });
});

/* ─── DELETE /api/teams/leave/:teamId ──────────────────────────────────────── */

export const leaveTeam = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.teamId)) {
    return sendError(res, "Invalid team id", 400);
  }
  const team = await Team.findById(req.params.teamId);
  if (!team) return sendError(res, "Team not found", 404);

  const uid = String(req.user!._id);
  if (!isTeamMember(team, uid)) {
    return sendError(res, "You are not a member of this team", 400);
  }

  const isOwner = isTeamOwner(team, uid);

  if (isOwner) {
    const others = memberIds(team).filter((id) => id !== uid);
    if (others.length === 0) {
      await Invite.deleteMany({ teamId: team._id });
      await team.deleteOne();
      return sendSuccess(res, {
        message: "You left and the empty team was deleted",
        data: null,
      });
    }

    // Transfer ownership to the next member (stable: first remaining by current order)
    const newOwnerId = others[0];
    const remaining = team.members.filter((m) => String(m) !== uid);
    team.created_by = new mongoose.Types.ObjectId(newOwnerId);
    team.members = remaining as typeof team.members;
    await team.save();

    const populated = await Team.findById(team._id)
      .populate("members", MEMBER_SELECT)
      .populate("created_by", OWNER_SELECT)
      .populate("eventId", EVENT_SELECT)
      .lean();

    return sendSuccess(res, {
      message: "You left the team; ownership transferred",
      data: toPublicTeam(populated as Record<string, unknown>),
    });
  }

  // Female quota guard for non-owner leave
  if (team.required_female_members > 0) {
    const leaving = await User.findById(uid).select("gender").lean();
    if (leaving?.gender === "female") {
      const populated = await team.populate("members", "gender");
      const femaleCount = countFemales(
        populated.members as Array<{ gender?: string }>,
      );
      if (femaleCount - 1 < team.required_female_members) {
        return sendError(
          res,
          "Cannot leave: team would fall below required female member count",
          400,
        );
      }
    }
  }

  const updated = await Team.findOneAndUpdate(
    { _id: team._id, members: req.user!._id },
    { $pull: { members: req.user!._id } },
    { new: true },
  )
    .populate("members", MEMBER_SELECT)
    .populate("created_by", OWNER_SELECT)
    .populate("eventId", EVENT_SELECT);

  if (!updated) return sendError(res, "Unable to leave team", 400);
  sendSuccess(res, {
    message: "You have left the team",
    data: toPublicTeam(updated),
  });
});
