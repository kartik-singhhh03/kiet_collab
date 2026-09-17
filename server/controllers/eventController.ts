import { Request, Response } from "express";
import mongoose from "mongoose";
import Event, { IEvent, EventStatus } from "../models/Event.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  normalizeEventBody,
  validateEventFields,
  deriveEventStatus,
  canRegisterForEvent,
  canUnregisterFromEvent,
  uploadedBannerUrl,
} from "../utils/eventHelpers.js";
import {
  deleteFromCloudinary,
  extractPublicId,
} from "../utils/cloudinaryHelper.js";
import { createAndEmit } from "./notificationController.js";
import path from "path";
import fs from "fs";

const ORGANIZER_PUBLIC = "name email avatar role branch department";
const PARTICIPANT_PUBLIC = "name email avatar branch department academicYear skills";

type LeanEvent = Record<string, unknown> & {
  _id: unknown;
  registrations?: Array<{ user: unknown; registeredAt?: Date } | unknown>;
  status: EventStatus;
  startDate: Date;
  endDate: Date;
  registrationDeadline: Date;
  isPublished: boolean;
  registrationClosed: boolean;
  organizer: unknown;
};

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

function isRegisteredBy(
  event: { registrations?: unknown[] },
  userId?: string,
): boolean {
  if (!userId || !event.registrations?.length) return false;
  return event.registrations.some((r) => registrationUserId(r) === userId);
}

async function removeBannerFile(url?: string): Promise<void> {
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

function toPublicEvent(
  event: LeanEvent | IEvent,
  viewerId?: string,
  opts: { includeRegistrations?: boolean } = {},
) {
  const obj =
    typeof (event as IEvent).toObject === "function"
      ? (event as IEvent).toObject()
      : { ...(event as LeanEvent) };

  const now = new Date();
  const derived = deriveEventStatus(
    new Date(obj.startDate),
    new Date(obj.endDate),
    obj.status as EventStatus,
    now,
  );

  const regs = Array.isArray(obj.registrations) ? obj.registrations : [];
  const count = regs.length;
  const registered = isRegisteredBy(obj, viewerId);

  const eligibility = canRegisterForEvent(
    {
      status: derived,
      isPublished: Boolean(obj.isPublished),
      registrationClosed: Boolean(obj.registrationClosed),
      registrationDeadline: new Date(obj.registrationDeadline),
      startDate: new Date(obj.startDate),
      endDate: new Date(obj.endDate),
    },
    now,
  );

  let registrationState:
    | "open"
    | "registered"
    | "closed"
    | "cancelled"
    | "completed"
    | "unpublished" = "open";
  if (!obj.isPublished) registrationState = "unpublished";
  else if (derived === "cancelled") registrationState = "cancelled";
  else if (derived === "completed") registrationState = "completed";
  else if (registered) registrationState = "registered";
  else if (!eligibility.ok) registrationState = "closed";

  const result: Record<string, unknown> = {
    ...obj,
    id: String(obj._id),
    status: derived,
    registrationCount: count,
    isRegistered: registered,
    registrationOpen: eligibility.ok && !registered,
    registrationState,
  };

  if (!opts.includeRegistrations) {
    delete result.registrations;
  }

  return result;
}

async function syncDerivedStatus(event: IEvent): Promise<IEvent> {
  const next = deriveEventStatus(
    event.startDate,
    event.endDate,
    event.status,
  );
  if (next !== event.status && event.status !== "cancelled") {
    event.status = next;
    await event.save({ validateModifiedOnly: true });
  }
  return event;
}

function isOrganizerOrAdmin(event: IEvent, req: Request): boolean {
  const isOrganizer = String(event.organizer) === String(req.user!._id);
  return isOrganizer || req.user!.role === "admin";
}

// ─── GET /api/events ─────────────────────────────────────────────────────────
export const listEvents = asyncHandler(async (req: Request, res: Response) => {
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(50, parseInt(String(req.query.limit ?? "20"), 10) || 20);
  const skip = (page - 1) * limit;
  const q = String(req.query.q ?? "").trim();
  const status = String(req.query.status ?? "").trim();
  const category = String(req.query.category ?? "").trim();
  const mine = req.query.mine === "true" || req.query.mine === "1";
  const managed = req.query.managed === "true" || req.query.managed === "1";

  const filter: Record<string, unknown> = {};
  const viewerId = req.user ? String(req.user._id) : undefined;
  const isStaff =
    req.user &&
    (req.user.role === "admin" || req.user.role === "faculty");

  if (managed && isStaff) {
    if (req.user!.role !== "admin") {
      filter.organizer = req.user!._id;
    }
  } else if (mine && viewerId) {
    filter["registrations.user"] = req.user!._id;
    filter.isPublished = true;
  } else {
    // Public discovery: published only (staff may request unpublished via managed)
    filter.isPublished = true;
    filter.status = { $ne: "cancelled" };
  }

  if (status && ["upcoming", "ongoing", "completed", "cancelled"].includes(status)) {
    filter.status = status;
  }
  if (category) filter.categories = category;
  if (q) {
    filter.$or = [
      { title: { $regex: escapeRegex(q), $options: "i" } },
      { description: { $regex: escapeRegex(q), $options: "i" } },
      { categories: { $regex: escapeRegex(q), $options: "i" } },
    ];
  }

  const [events, total] = await Promise.all([
    Event.find(filter)
      .populate("organizer", ORGANIZER_PUBLIC)
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Event.countDocuments(filter),
  ]);

  // Refresh derived status for listed docs (best-effort, non-blocking for cancelled)
  const data = events.map((e) => {
    const derived = deriveEventStatus(
      new Date(e.startDate),
      new Date(e.endDate),
      e.status,
    );
    return toPublicEvent({ ...e, status: derived } as LeanEvent, viewerId);
  });

  sendSuccess(res, {
    data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
  });
});

// ─── GET /api/events/:id ─────────────────────────────────────────────────────
export const getEvent = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, "Invalid event id", 400);
  }

  const event = await Event.findById(req.params.id)
    .populate("organizer", ORGANIZER_PUBLIC)
    .lean();
  if (!event) return sendError(res, "Event not found", 404);

  const viewerId = req.user ? String(req.user._id) : undefined;
  const organizerRef = event.organizer as { _id?: unknown } | string;
  const organizerId =
    organizerRef && typeof organizerRef === "object" && "_id" in organizerRef
      ? String(organizerRef._id)
      : String(organizerRef);
  const isOwnerOrAdmin = Boolean(
    req.user &&
      (req.user.role === "admin" || organizerId === viewerId),
  );

  if (!event.isPublished && !isOwnerOrAdmin) {
    return sendError(res, "Event not found", 404);
  }

  const derived = deriveEventStatus(
    new Date(event.startDate),
    new Date(event.endDate),
    event.status,
  );

  sendSuccess(res, {
    data: toPublicEvent(
      { ...event, status: derived } as LeanEvent,
      viewerId,
    ),
  });
});

// ─── POST /api/events ────────────────────────────────────────────────────────
export const createEvent = asyncHandler(async (req: Request, res: Response) => {
  let fields;
  try {
    fields = normalizeEventBody(req.body ?? {}, { partial: false });
  } catch (err) {
    return sendError(
      res,
      err instanceof Error ? err.message : "Invalid event data",
      400,
    );
  }

  // Multipart may omit some required fields if client misconfigured
  const err = validateEventFields(fields, { requireAll: true });
  if (err) return sendError(res, err, 400);
  if (!fields.title || !fields.startDate || !fields.endDate || !fields.registrationDeadline) {
    return sendError(
      res,
      "title, startDate, endDate, and registrationDeadline are required",
      400,
    );
  }

  const banner = uploadedBannerUrl(req.file) ?? "";
  const status = deriveEventStatus(
    fields.startDate,
    fields.endDate,
    "upcoming",
  );

  const event = await Event.create({
    title: fields.title,
    description: fields.description ?? "",
    banner,
    venue: fields.venue ?? "",
    isOnline: fields.isOnline ?? false,
    startDate: fields.startDate,
    endDate: fields.endDate,
    registrationDeadline: fields.registrationDeadline,
    submissionDeadline: fields.submissionDeadline ?? fields.endDate,
    rules: fields.rules ?? "",
    prizes: fields.prizes ?? [],
    categories: fields.categories ?? [],
    submissionCriteria: fields.submissionCriteria ?? "",
    minTeamSize: fields.minTeamSize ?? 1,
    maxTeamSize: fields.maxTeamSize ?? 4,
    organizer: req.user!._id,
    isPublished: fields.isPublished ?? false,
    registrationClosed: fields.registrationClosed ?? false,
    status,
  });

  const populated = await Event.findById(event._id)
    .populate("organizer", ORGANIZER_PUBLIC)
    .lean();

  sendSuccess(
    res,
    {
      message: "Event created",
      data: toPublicEvent(populated as LeanEvent, String(req.user!._id)),
    },
    201,
  );
});

// ─── PATCH /api/events/:id ───────────────────────────────────────────────────
export const updateEvent = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, "Invalid event id", 400);
  }

  const event = await Event.findById(req.params.id);
  if (!event) return sendError(res, "Event not found", 404);
  if (!isOrganizerOrAdmin(event, req)) {
    return sendError(res, "Forbidden: only the organizer or admin can edit this event", 403);
  }

  // Strip identity fields — never trust client organizerId / registrations
  const body = { ...(req.body ?? {}) };
  delete body.organizer;
  delete body.organizerId;
  delete body.registrations;
  delete body._id;
  delete body.id;

  let fields;
  try {
    fields = normalizeEventBody(body, { partial: true });
  } catch (err) {
    return sendError(
      res,
      err instanceof Error ? err.message : "Invalid event data",
      400,
    );
  }

  const validationError = validateEventFields(fields, {
    existing: {
      startDate: event.startDate,
      endDate: event.endDate,
      registrationDeadline: event.registrationDeadline,
      submissionDeadline: event.submissionDeadline,
      minTeamSize: event.minTeamSize,
      maxTeamSize: event.maxTeamSize,
      status: event.status,
      registrationCount: event.registrations.length,
    },
  });
  if (validationError) return sendError(res, validationError, 400);

  // Completed events: only allow cancel or metadata tweaks that don't reopen
  if (event.status === "completed") {
    const tryingToReopen =
      fields.status &&
      fields.status !== "completed" &&
      fields.status !== "cancelled";
    if (tryingToReopen) {
      return sendError(res, "completed events cannot be reopened", 400);
    }
  }

  // Only organizer/admin may set cancelled; students never hit this route
  if (fields.status === "cancelled") {
    event.status = "cancelled";
  }

  const assignable: (keyof typeof fields)[] = [
    "title",
    "description",
    "venue",
    "isOnline",
    "startDate",
    "endDate",
    "registrationDeadline",
    "submissionDeadline",
    "rules",
    "prizes",
    "categories",
    "submissionCriteria",
    "minTeamSize",
    "maxTeamSize",
    "isPublished",
    "registrationClosed",
  ];
  for (const key of assignable) {
    if (fields[key] !== undefined) {
      (event as unknown as Record<string, unknown>)[key] = fields[key];
    }
  }

  const newBanner = uploadedBannerUrl(req.file);
  if (newBanner) {
    await removeBannerFile(event.banner);
    event.banner = newBanner;
  }

  if (event.status !== "cancelled") {
    event.status = deriveEventStatus(
      event.startDate,
      event.endDate,
      event.status,
    );
  }

  await event.save();
  const populated = await Event.findById(event._id)
    .populate("organizer", ORGANIZER_PUBLIC)
    .lean();

  sendSuccess(res, {
    message: "Event updated",
    data: toPublicEvent(populated as LeanEvent, String(req.user!._id)),
  });
});

// ─── POST /api/events/:id/publish ────────────────────────────────────────────
export const publishEvent = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, "Invalid event id", 400);
  }
  const event = await Event.findById(req.params.id);
  if (!event) return sendError(res, "Event not found", 404);
  if (!isOrganizerOrAdmin(event, req)) {
    return sendError(res, "Forbidden", 403);
  }
  if (event.status === "cancelled") {
    return sendError(res, "Cannot publish a cancelled event", 400);
  }
  event.isPublished = true;
  await syncDerivedStatus(event);
  await event.save();
  sendSuccess(res, {
    message: "Event published",
    data: toPublicEvent(event, String(req.user!._id)),
  });
});

// ─── POST /api/events/:id/cancel ─────────────────────────────────────────────
export const cancelEvent = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, "Invalid event id", 400);
  }
  const event = await Event.findById(req.params.id);
  if (!event) return sendError(res, "Event not found", 404);
  if (!isOrganizerOrAdmin(event, req)) {
    return sendError(res, "Forbidden", 403);
  }
  event.status = "cancelled";
  event.registrationClosed = true;
  await event.save();

  // Notify registered students (best-effort)
  for (const r of event.registrations ?? []) {
    const uid =
      r && typeof r === "object" && "user" in r
        ? String((r as { user: unknown }).user)
        : String(r);
    if (!uid) continue;
    await createAndEmit({
      recipient: uid,
      sender: String(req.user!._id),
      type: "announcement",
      message: `Event cancelled: ${event.title}`,
      related_event: String(event._id),
    }).catch(() => undefined);
  }

  sendSuccess(res, {
    message: "Event cancelled",
    data: toPublicEvent(event, String(req.user!._id)),
  });
});

// ─── POST /api/events/:id/register ───────────────────────────────────────────
export const registerForEvent = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid event id", 400);
    }

    // Students (and authenticated users) register themselves — never body.userId
    const uid = req.user!._id;
    const now = new Date();

    const event = await Event.findById(req.params.id);
    if (!event) return sendError(res, "Event not found", 404);

    await syncDerivedStatus(event);

    const eligibility = canRegisterForEvent(event, now);
    if (!eligibility.ok) {
      return sendError(res, eligibility.message, eligibility.status);
    }

    // Atomic conditional push — prevents duplicate under concurrency
    const updated = await Event.findOneAndUpdate(
      {
        _id: event._id,
        isPublished: true,
        registrationClosed: false,
        status: { $nin: ["cancelled", "completed"] },
        registrationDeadline: { $gte: now },
        "registrations.user": { $ne: uid },
      },
      {
        $push: {
          registrations: { user: uid, registeredAt: now },
        },
      },
      { new: true },
    ).populate("organizer", ORGANIZER_PUBLIC);

    if (!updated) {
      const again = await Event.findById(event._id);
      if (again && isRegisteredBy(again, String(uid))) {
        return sendError(res, "Already registered", 409);
      }
      return sendError(res, "Unable to register for this event", 400);
    }

    await createAndEmit({
      recipient: String(uid),
      type: "announcement",
      message: `You registered for ${updated.title}`,
      related_event: String(updated._id),
    }).catch(() => undefined);

    sendSuccess(res, {
      message: "Registered for event",
      data: toPublicEvent(updated, String(uid)),
    });
  },
);

// ─── DELETE /api/events/:id/register ─────────────────────────────────────────
export const unregisterFromEvent = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid event id", 400);
    }
    const uid = req.user!._id;
    const event = await Event.findById(req.params.id);
    if (!event) return sendError(res, "Event not found", 404);

    await syncDerivedStatus(event);

    if (!isRegisteredBy(event, String(uid))) {
      return sendError(res, "You are not registered for this event", 400);
    }

    const allowed = canUnregisterFromEvent(event);
    if (!allowed.ok) {
      return sendError(res, allowed.message, allowed.status);
    }

    const updated = await Event.findOneAndUpdate(
      { _id: event._id, "registrations.user": uid },
      { $pull: { registrations: { user: uid } } },
      { new: true },
    ).populate("organizer", ORGANIZER_PUBLIC);

    if (!updated) {
      return sendError(res, "Unable to unregister", 400);
    }

    sendSuccess(res, {
      message: "Unregistered from event",
      data: toPublicEvent(updated, String(uid)),
    });
  },
);

// ─── GET /api/events/:id/participants ────────────────────────────────────────
export const listParticipants = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid event id", 400);
    }

    const event = await Event.findById(req.params.id);
    if (!event) return sendError(res, "Event not found", 404);
    if (!isOrganizerOrAdmin(event, req)) {
      return sendError(res, "Forbidden: organizer or admin only", 403);
    }

    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(50, parseInt(String(req.query.limit ?? "20"), 10) || 20);
    const total = event.registrations.length;

    const populated = await Event.findById(event._id)
      .populate({
        path: "registrations.user",
        select: PARTICIPANT_PUBLIC,
      })
      .lean();

    const all = (populated?.registrations ?? []) as unknown as Array<{
      user: Record<string, unknown> | null;
      registeredAt: Date;
    }>;
    const sorted = all
      .slice()
      .sort(
        (a, b) =>
          new Date(b.registeredAt).getTime() -
          new Date(a.registeredAt).getTime(),
      );
    const pageItems = sorted.slice((page - 1) * limit, page * limit);

    const data = pageItems.map((r) => {
      const u = r.user && typeof r.user === "object" ? r.user : null;
      return {
        registeredAt: r.registeredAt,
        user: u
          ? {
              id: String(u._id ?? u.id ?? ""),
              name: u.name,
              email: u.email,
              avatar: u.avatar,
              branch: u.branch,
              department: u.department,
              skills: u.skills,
            }
          : null,
      };
    });

    sendSuccess(res, {
      data,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
      },
      meta: { eventId: String(event._id), registrationCount: total },
    });
  },
);

// ─── DELETE /api/events/:id ──────────────────────────────────────────────────
/**
 * Hard delete is admin-only and blocked when registrations exist.
 * Organizers should cancel instead.
 */
export const deleteEvent = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, "Invalid event id", 400);
  }
  const event = await Event.findById(req.params.id);
  if (!event) return sendError(res, "Event not found", 404);

  const isAdmin = req.user!.role === "admin";
  const isOrganizer = String(event.organizer) === String(req.user!._id);

  if (!isAdmin && !isOrganizer) {
    return sendError(res, "Forbidden", 403);
  }

  if (event.registrations.length > 0) {
    return sendError(
      res,
      "Cannot delete an event with registrations — cancel it instead",
      400,
    );
  }

  if (!isAdmin && isOrganizer && event.isPublished) {
    return sendError(
      res,
      "Published events cannot be deleted by organizers — cancel instead",
      400,
    );
  }

  await removeBannerFile(event.banner);
  await event.deleteOne();
  sendSuccess(res, { message: "Event deleted" });
});

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
