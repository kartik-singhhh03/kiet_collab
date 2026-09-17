import { Router } from "express";
import {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  publishEvent,
  cancelEvent,
  registerForEvent,
  unregisterFromEvent,
  listParticipants,
  deleteEvent,
} from "../controllers/eventController.js";
import { protect } from "../middleware/auth.js";
import { optionalAuth } from "../middleware/optionalAuth.js";
import { roleGuard } from "../middleware/roleGuard.js";
import { uploadEventBanner } from "../middleware/upload.js";

const router = Router();

/**
 * Public discovery (optional auth so isRegistered can be computed).
 * GET /api/events
 * GET /api/events/:id
 */
router.get("/", optionalAuth, listEvents);
router.get("/:id", optionalAuth, getEvent);

// Everything below requires authentication
router.use(protect);

/** CREATE — faculty / admin only; organizer = JWT user */
router.post(
  "/",
  roleGuard("admin", "faculty"),
  uploadEventBanner.single("banner"),
  createEvent,
);

/** UPDATE — organizer or admin (checked in controller) */
router.patch(
  "/:id",
  roleGuard("admin", "faculty"),
  uploadEventBanner.single("banner"),
  updateEvent,
);

router.post("/:id/publish", roleGuard("admin", "faculty"), publishEvent);
router.post("/:id/cancel", roleGuard("admin", "faculty"), cancelEvent);

/** REGISTER / UNREGISTER — any authenticated user (typically student) */
router.post("/:id/register", registerForEvent);
router.delete("/:id/register", unregisterFromEvent);

/** PARTICIPANTS — organizer / admin (enforced in controller) */
router.get("/:id/participants", listParticipants);

/**
 * DELETE — admin or organizer of unpublished event with no registrations.
 * Prefer cancel for published events with participants.
 */
router.delete("/:id", roleGuard("admin", "faculty"), deleteEvent);

export default router;
