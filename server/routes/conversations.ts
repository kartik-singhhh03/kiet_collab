import { Router } from "express";
import {
  listConversations,
  startDirectConversation,
  getConversation,
  getConversationMessages,
  postConversationMessage,
  markConversationRead,
} from "../controllers/conversationController.js";
import { protect } from "../middleware/auth.js";

const router = Router();
router.use(protect);

router.get("/", listConversations);
router.post("/direct", startDirectConversation);
router.get("/:id", getConversation);
router.get("/:id/messages", getConversationMessages);
router.post("/:id/messages", postConversationMessage);
router.patch("/:id/read", markConversationRead);

export default router;
