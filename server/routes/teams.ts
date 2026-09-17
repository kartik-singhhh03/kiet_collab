import { Router } from "express";
import {
  createTeam,
  joinTeam,
  removeMember,
  getTeam,
  getMyTeams,
  getTeamsForEvent,
  getTeamMessages,
  deleteTeam,
  leaveTeam,
} from "../controllers/teamController.js";
import { protect } from "../middleware/auth.js";

const router = Router();

// All team routes require authentication
router.use(protect);

// ─── Write ────────────────────────────────────────────────────────────────────
router.post("/create", createTeam);
router.post("/join/:teamId", joinTeam);
router.delete("/remove/:teamId/:userId", removeMember);
router.delete("/leave/:teamId", leaveTeam);
router.delete("/:teamId", deleteTeam);

// ─── Read  ────────────────────────────────────────────────────────────────────
// Static paths MUST be before /:teamId
router.get("/user/my-teams", getMyTeams);
router.get("/event/:eventId", getTeamsForEvent);
router.get("/:teamId/messages", getTeamMessages);
router.get("/:teamId", getTeam);

export default router;
