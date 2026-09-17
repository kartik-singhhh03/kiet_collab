import { Request, Response } from "express";
import mongoose from "mongoose";
import Invite from "../models/Invite.js";
import Team from "../models/Team.js";
import Event from "../models/Event.js";
import User from "../models/User.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createAndEmit } from "./notificationController.js";
import {
  canFormTeamsForEvent,
  countFemales,
  femaleQuotaBlocksJoin,
  findUserTeamForEvent,
  getUserGenderAndSkills,
  isTeamMember,
  isTeamOwner,
  isUserRegisteredForEvent,
  meetsRequiredSkills,
  toPublicTeam,
} from "../utils/teamHelpers.js";

const MEMBER_SELECT = "name avatar gender branch department skills";
const OWNER_SELECT = "name avatar";
const EVENT_SELECT =
  "title status isPublished minTeamSize maxTeamSize startDate endDate registrationDeadline";

async function populateInvite(inviteId: mongoose.Types.ObjectId | string) {
  return Invite.findById(inviteId)
    .populate("fromUserId", "name avatar")
    .populate("toUserId", "name avatar")
    .populate("eventId", "title status isPublished")
    .populate("teamId", "team_name max_team_size members")
    .lean();
}

/* ─── POST /api/invites ────────────────────────────────────────────────────── */

export const createInvite = asyncHandler(
  async (req: Request, res: Response) => {
    const { toUserId, teamId, message } = req.body ?? {};

    if (!toUserId || !mongoose.isValidObjectId(String(toUserId))) {
      return sendError(res, "Valid toUserId is required");
    }
    if (!teamId || !mongoose.isValidObjectId(String(teamId))) {
      return sendError(res, "Valid teamId is required");
    }

    if (String(toUserId) === String(req.user!._id)) {
      return sendError(res, "Cannot invite yourself", 400);
    }

    const team = await Team.findById(teamId);
    if (!team) return sendError(res, "Team not found", 404);

    // Derive event from team — do not trust client eventId
    const event = await Event.findById(team.eventId);
    if (!event) return sendError(res, "Event not found", 404);

    const formation = canFormTeamsForEvent(event);
    if (!formation.ok) return sendError(res, formation.message, formation.status);

    const senderId = String(req.user!._id);
    if (!isTeamOwner(team, senderId)) {
      return sendError(res, "Only the team owner can send invitations", 403);
    }

    if (team.members.length >= team.max_team_size) {
      return sendError(res, "Team is full", 400);
    }

    const recipient = await User.findById(toUserId).select(
      "name avatar gender skills role",
    );
    if (!recipient) return sendError(res, "Recipient not found", 404);

    if (!isUserRegisteredForEvent(event, String(toUserId))) {
      return sendError(
        res,
        "Recipient must be registered for this event",
        400,
      );
    }

    if (isTeamMember(team, String(toUserId))) {
      return sendError(res, "User is already a member of this team", 400);
    }

    const recipientOtherTeam = await findUserTeamForEvent(
      team.eventId,
      toUserId,
    );
    if (recipientOtherTeam) {
      return sendError(
        res,
        "Recipient already belongs to another team for this event",
        409,
      );
    }

    const pending = await Invite.findOne({
      teamId: team._id,
      toUserId,
      status: "pending",
    });
    if (pending) {
      return sendError(
        res,
        "A pending invitation already exists for this user on this team",
        409,
      );
    }

    let invite;
    try {
      invite = await Invite.create({
        fromUserId: req.user!._id,
        toUserId,
        eventId: team.eventId,
        teamId: team._id,
        message: message?.trim() || undefined,
        status: "pending",
      });
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: number }).code === 11000
      ) {
        return sendError(
          res,
          "A pending invitation already exists for this user on this team",
          409,
        );
      }
      throw err;
    }

    await createAndEmit({
      recipient: String(toUserId),
      sender: String(req.user!._id),
      type: "team_invite",
      message: `${req.user!.name} invited you to join "${team.team_name}" for ${event.title}`,
      related_invite: String(invite._id),
      related_team: String(team._id),
      related_event: String(team.eventId),
    });

    const populated = await populateInvite(invite._id);
    sendSuccess(res, { data: populated }, 201);
  },
);

/* ─── GET /api/invites/received ────────────────────────────────────────────── */

export const getReceivedInvites = asyncHandler(
  async (req: Request, res: Response) => {
    const status = (req.query.status as string) || "pending";
    const filter: Record<string, unknown> = { toUserId: req.user!._id };
    if (status !== "all") filter.status = status;

    const invites = await Invite.find(filter)
      .populate("fromUserId", "name avatar")
      .populate("eventId", "title status isPublished")
      .populate("teamId", "team_name max_team_size members")
      .sort({ createdAt: -1 })
      .lean();

    sendSuccess(res, { data: invites, count: invites.length });
  },
);

/* ─── GET /api/invites/sent ────────────────────────────────────────────────── */

export const getSentInvites = asyncHandler(
  async (req: Request, res: Response) => {
    const status = (req.query.status as string) || "pending";
    const filter: Record<string, unknown> = { fromUserId: req.user!._id };
    if (status !== "all") filter.status = status;

    const invites = await Invite.find(filter)
      .populate("toUserId", "name avatar")
      .populate("eventId", "title status isPublished")
      .populate("teamId", "team_name max_team_size members")
      .sort({ createdAt: -1 })
      .lean();

    sendSuccess(res, { data: invites, count: invites.length });
  },
);

/* ─── PATCH /api/invites/:id/accept ────────────────────────────────────────── */

export const acceptInvite = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid invite id", 400);
    }

    const invite = await Invite.findById(req.params.id);
    if (!invite) return sendError(res, "Invite not found", 404);

    if (String(invite.toUserId) !== String(req.user!._id)) {
      return sendError(res, "Only the recipient can accept this invite", 403);
    }
    if (invite.status !== "pending") {
      return sendError(res, `Invite is already ${invite.status}`, 400);
    }

    if (!invite.teamId) {
      return sendError(
        res,
        "This invitation is missing a team reference and cannot be accepted",
        400,
      );
    }

    const team = await Team.findById(invite.teamId);
    if (!team) {
      invite.status = "declined";
      await invite.save();
      return sendError(res, "Team no longer exists", 404);
    }

    // Integrity: invite.eventId must match team.eventId
    if (String(team.eventId) !== String(invite.eventId)) {
      return sendError(res, "Invite event/team mismatch", 400);
    }

    const event = await Event.findById(team.eventId);
    if (!event) return sendError(res, "Event not found", 404);

    const formation = canFormTeamsForEvent(event);
    if (!formation.ok) return sendError(res, formation.message, formation.status);

    const uid = String(req.user!._id);
    if (!isUserRegisteredForEvent(event, uid)) {
      return sendError(
        res,
        "You must be registered for this event to accept the invite",
        403,
      );
    }

    if (isTeamMember(team, uid)) {
      invite.status = "accepted";
      await invite.save();
      return sendSuccess(res, {
        message: "You are already a member of this team",
        data: { invite, alreadyMember: true },
      });
    }

    const otherTeam = await findUserTeamForEvent(team.eventId, req.user!._id);
    if (otherTeam && String(otherTeam._id) !== String(team._id)) {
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

    // Prefer a transaction when the Mongo topology supports it
    const session = await mongoose.startSession();
    let updatedTeam = null;
    let acceptedInvite = invite;

    try {
      session.startTransaction();

      updatedTeam = await Team.findOneAndUpdate(
        {
          _id: team._id,
          members: { $ne: req.user!._id },
          $expr: { $lt: [{ $size: "$members" }, "$max_team_size"] },
        },
        { $addToSet: { members: req.user!._id } },
        { new: true, session },
      );

      if (!updatedTeam) {
        await session.abortTransaction();
        const again = await Team.findById(team._id);
        if (again && again.members.length >= again.max_team_size) {
          return sendError(res, "Team is full", 400);
        }
        return sendError(res, "Unable to join team", 400);
      }

      const claimed = await Invite.findOneAndUpdate(
        { _id: invite._id, status: "pending", toUserId: req.user!._id },
        { $set: { status: "accepted" } },
        { new: true, session },
      );

      if (!claimed) {
        await session.abortTransaction();
        return sendError(res, "Invite is no longer pending", 400);
      }
      acceptedInvite = claimed;

      // Decline other pending invites for this user on this event
      await Invite.updateMany(
        {
          toUserId: req.user!._id,
          eventId: team.eventId,
          status: "pending",
          _id: { $ne: invite._id },
        },
        { $set: { status: "declined" } },
        { session },
      );

      await session.commitTransaction();
    } catch (txErr) {
      await session.abortTransaction().catch(() => undefined);

      // Fallback without transaction (standalone MongoDB)
      updatedTeam = await Team.findOneAndUpdate(
        {
          _id: team._id,
          members: { $ne: req.user!._id },
          $expr: { $lt: [{ $size: "$members" }, "$max_team_size"] },
        },
        { $addToSet: { members: req.user!._id } },
        { new: true },
      );

      if (!updatedTeam) {
        const again = await Team.findById(team._id);
        if (again && again.members.length >= again.max_team_size) {
          return sendError(res, "Team is full", 400);
        }
        return sendError(res, "Unable to join team", 400);
      }

      const claimed = await Invite.findOneAndUpdate(
        { _id: invite._id, status: "pending", toUserId: req.user!._id },
        { $set: { status: "accepted" } },
        { new: true },
      );

      if (!claimed) {
        // Rollback membership add
        await Team.updateOne(
          { _id: team._id },
          { $pull: { members: req.user!._id } },
        );
        return sendError(res, "Invite is no longer pending", 400);
      }
      acceptedInvite = claimed;

      await Invite.updateMany(
        {
          toUserId: req.user!._id,
          eventId: team.eventId,
          status: "pending",
          _id: { $ne: invite._id },
        },
        { $set: { status: "declined" } },
      );
    } finally {
      session.endSession();
    }

    await createAndEmit({
      recipient: String(invite.fromUserId),
      sender: String(req.user!._id),
      type: "invite_accepted",
      message: `${req.user!.name} accepted your invitation to "${team.team_name}"`,
      related_invite: String(invite._id),
      related_team: String(team._id),
      related_event: String(team.eventId),
    });

    const populatedTeam = await Team.findById(updatedTeam!._id)
      .populate("members", MEMBER_SELECT)
      .populate("created_by", OWNER_SELECT)
      .populate("eventId", EVENT_SELECT)
      .lean();

    const populatedInvite = await populateInvite(acceptedInvite._id);

    sendSuccess(res, {
      message: "Invite accepted",
      data: {
        invite: populatedInvite,
        team: toPublicTeam(populatedTeam as Record<string, unknown>),
      },
    });
  },
);

/* ─── PATCH /api/invites/:id/decline ───────────────────────────────────────── */

export const declineInvite = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid invite id", 400);
    }

    const invite = await Invite.findById(req.params.id);
    if (!invite) return sendError(res, "Invite not found", 404);

    if (String(invite.toUserId) !== String(req.user!._id)) {
      return sendError(res, "Only the recipient can decline this invite", 403);
    }
    if (invite.status !== "pending") {
      return sendError(res, `Invite is already ${invite.status}`, 400);
    }

    invite.status = "declined";
    await invite.save();

    await createAndEmit({
      recipient: String(invite.fromUserId),
      sender: String(req.user!._id),
      type: "invite_rejected",
      message: `${req.user!.name} declined your team invitation`,
      related_invite: String(invite._id),
      related_team: invite.teamId ? String(invite.teamId) : null,
      related_event: String(invite.eventId),
    });

    const populated = await populateInvite(invite._id);
    sendSuccess(res, { message: "Invite declined", data: populated });
  },
);

/* ─── DELETE /api/invites/:id ──────────────────────────────────────────────── */

export const cancelInvite = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid invite id", 400);
    }

    const invite = await Invite.findById(req.params.id);
    if (!invite) return sendError(res, "Invite not found", 404);

    if (String(invite.fromUserId) !== String(req.user!._id)) {
      return sendError(res, "Only the sender can cancel this invite", 403);
    }
    if (invite.status !== "pending") {
      return sendError(res, `Cannot cancel a ${invite.status} invite`, 400);
    }

    await invite.deleteOne();
    sendSuccess(res, { message: "Invite cancelled" });
  },
);
