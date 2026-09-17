import { Router } from "express";
import {
  createInvite,
  getReceivedInvites,
  getSentInvites,
  acceptInvite,
  declineInvite,
  cancelInvite,
} from "../controllers/inviteController.js";
import { protect } from "../middleware/auth.js";

const router = Router();

router.use(protect);

router.post("/", createInvite);
router.get("/received", getReceivedInvites);
router.get("/", getReceivedInvites); // alias used by older clients
router.get("/sent", getSentInvites);
router.patch("/:id/accept", acceptInvite);
router.patch("/:id/decline", declineInvite);
router.delete("/:id", cancelInvite);

export default router;
