import { Router } from "express";
import {
  listQuestions,
  getQuestion,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  addAnswer,
  updateAnswer,
  deleteAnswer,
  acceptAnswer,
  upvoteQuestion,
  upvoteAnswer,
  closeQuestion,
  reopenQuestion,
} from "../controllers/forumController.js";
import { protect } from "../middleware/auth.js";
import { optionalAuth } from "../middleware/optionalAuth.js";

const router = Router();

router.get("/", optionalAuth, listQuestions);
router.get("/:id", optionalAuth, getQuestion);

router.use(protect);

router.post("/", createQuestion);
router.patch("/:id", updateQuestion);
router.delete("/:id", deleteQuestion);
router.patch("/:id/close", closeQuestion);
router.patch("/:id/reopen", reopenQuestion);
router.post("/:id/upvote", upvoteQuestion);

router.post("/:id/answers", addAnswer);
router.patch("/:id/answers/:answerId", updateAnswer);
router.delete("/:id/answers/:answerId", deleteAnswer);
router.post("/:id/answers/:answerId/upvote", upvoteAnswer);
router.patch("/:id/answers/:answerId/accept", acceptAnswer);

export default router;
