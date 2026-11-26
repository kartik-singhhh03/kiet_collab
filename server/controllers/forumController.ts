import { Request, Response } from "express";
import mongoose from "mongoose";
import Question from "../models/Question.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createAndEmit } from "./notificationController.js";
import {
  validateQuestionInput,
  validateAnswerBody,
  normalizeTag,
  isModerator,
} from "../utils/forumRules.js";
import {
  applyForumReputation,
  reverseByKeyParts,
  clampRep,
} from "../utils/forumReputation.js";

const AUTHOR_SELECT = "name avatar forumReputation department branch";

function uidOf(req: Request): string {
  return String(req.user!._id);
}

function canModerate(req: Request): boolean {
  return isModerator(req.user?.role);
}

function canManageQuestion(
  req: Request,
  authorId: unknown,
): boolean {
  return String(authorId) === uidOf(req) || canModerate(req);
}

function decorateQuestion(
  q: Record<string, unknown>,
  viewerId?: string | null,
) {
  const upvotes = (q.upvotes as unknown[] | undefined) ?? [];
  const upvoteIds = upvotes.map((id) =>
    id && typeof id === "object" && "_id" in (id as object)
      ? String((id as { _id: unknown })._id)
      : String(id),
  );
  const answersRaw = (q.answers as Record<string, unknown>[] | undefined) ?? [];
  const answers = answersRaw.map((a) => {
    const aUp = (a.upvotes as unknown[] | undefined) ?? [];
    const aIds = aUp.map((id) => String(id));
    const author =
      a.authorId && typeof a.authorId === "object"
        ? (a.authorId as Record<string, unknown>)
        : null;
    return {
      ...a,
      id: String(a._id),
      voteCount: aIds.length,
      currentUserHasUpvoted: viewerId ? aIds.includes(viewerId) : false,
      authorReputation: clampRep(Number(author?.forumReputation ?? 0)),
      isAccepted: Boolean(a.isAccepted),
      createdAt: a.createdAt,
    };
  });

  // Accepted first, then by votes, then newest
  answers.sort((a, b) => {
    if (a.isAccepted !== b.isAccepted) return a.isAccepted ? -1 : 1;
    if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
    return (
      new Date(String(b.createdAt ?? 0)).getTime() -
      new Date(String(a.createdAt ?? 0)).getTime()
    );
  });

  const author =
    q.authorId && typeof q.authorId === "object"
      ? (q.authorId as Record<string, unknown>)
      : null;

  const hasAccepted = answers.some((a) => a.isAccepted);

  return {
    ...q,
    id: String(q._id),
    voteCount: upvoteIds.length,
    currentUserHasUpvoted: viewerId ? upvoteIds.includes(viewerId) : false,
    answerCount:
      typeof q.answerCount === "number" ? q.answerCount : answers.length,
    hasAcceptedAnswer: hasAccepted,
    authorReputation: clampRep(Number(author?.forumReputation ?? 0)),
    currentUserCanAccept: viewerId
      ? String(
          author?._id ??
            (typeof q.authorId === "object"
              ? (q.authorId as { _id?: unknown })._id
              : q.authorId),
        ) === viewerId
      : false,
    answers,
  };
}

function decorateListItem(
  q: Record<string, unknown>,
  viewerId?: string | null,
) {
  const upvotes = (q.upvotes as unknown[] | undefined) ?? [];
  const upvoteIds = upvotes.map((id) => String(id));
  const author =
    q.authorId && typeof q.authorId === "object"
      ? (q.authorId as Record<string, unknown>)
      : null;
  return {
    ...q,
    id: String(q._id),
    voteCount: upvoteIds.length,
    currentUserHasUpvoted: viewerId ? upvoteIds.includes(viewerId) : false,
    answerCount: Array.isArray(q.answers)
      ? (q.answers as unknown[]).length
      : Number(q.answerCount ?? 0),
    hasAcceptedAnswer: Boolean(q.hasAcceptedAnswer),
    authorReputation: clampRep(Number(author?.forumReputation ?? 0)),
    answers: undefined,
  };
}

/* ─── GET /api/forum ───────────────────────────────────────────────────────── */

export const listQuestions = asyncHandler(
  async (req: Request, res: Response) => {
    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(String(req.query.limit ?? "15"), 10) || 15),
    );
    const skip = (page - 1) * limit;
    const viewerId = req.user ? String(req.user._id) : null;

    const filter: Record<string, unknown> = {
      // Phase-6 schema only (ignore legacy content/author docs)
      authorId: { $exists: true },
      body: { $exists: true },
    };

    // status: open | closed | all (default all)
    const status = String(req.query.status ?? "all");
    if (status === "open") filter.isClosed = false;
    if (status === "closed") filter.isClosed = true;

    if (req.query.tag) {
      filter.tags = normalizeTag(String(req.query.tag));
    }

    // answered: unanswered | accepted | any
    const answered = String(req.query.answered ?? "any");
    if (answered === "unanswered") {
      filter["answers.0"] = { $exists: false };
    } else if (answered === "accepted") {
      filter["answers.isAccepted"] = true;
    }

    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (q) {
      filter.$text = { $search: q };
    }

    const sortKey = String(req.query.sort ?? "newest");
    let sort: Record<string, 1 | -1> = { createdAt: -1 };
    if (sortKey === "votes") sort = { voteCount: -1, createdAt: -1 };
    else if (sortKey === "views") sort = { views: -1, createdAt: -1 };
    else if (sortKey === "active") sort = { updatedAt: -1 };

    const pipeline: mongoose.PipelineStage[] = [
      { $match: filter },
      {
        $addFields: {
          voteCount: { $size: { $ifNull: ["$upvotes", []] } },
          answerCount: { $size: { $ifNull: ["$answers", []] } },
          hasAcceptedAnswer: {
            $gt: [
              {
                $size: {
                  $filter: {
                    input: { $ifNull: ["$answers", []] },
                    as: "a",
                    cond: { $eq: ["$$a.isAccepted", true] },
                  },
                },
              },
              0,
            ],
          },
        },
      },
      { $sort: sort },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          answers: 0,
        },
      },
    ];

    const [rows, countArr] = await Promise.all([
      Question.aggregate(pipeline),
      Question.aggregate([{ $match: filter }, { $count: "total" }]),
    ]);

    const total = countArr[0]?.total ?? 0;

    // Populate authors
    await Question.populate(rows, { path: "authorId", select: AUTHOR_SELECT });

    sendSuccess(res, {
      data: rows.map((r) =>
        decorateListItem(r as Record<string, unknown>, viewerId),
      ),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
        hasNext: page * limit < total,
      },
    });
  },
);

/* ─── GET /api/forum/:id ───────────────────────────────────────────────────── */

export const getQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid question id", 400);
    }
    const viewerId = req.user ? String(req.user._id) : null;

    const question = await Question.findByIdAndUpdate(
      req.params.id,
      { $inc: { views: 1 } },
      { new: true },
    )
      .populate("authorId", AUTHOR_SELECT)
      .populate("answers.authorId", AUTHOR_SELECT)
      .lean();

    if (!question) return sendError(res, "Question not found", 404);
    sendSuccess(res, {
      data: decorateQuestion(question as Record<string, unknown>, viewerId),
    });
  },
);

/* ─── POST /api/forum ──────────────────────────────────────────────────────── */

export const createQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    const parsed = validateQuestionInput(req.body ?? {});
    if (!parsed.ok) return sendError(res, parsed.error, 400);

    const question = await Question.create({
      title: parsed.title,
      body: parsed.body,
      tags: parsed.tags,
      authorId: req.user!._id,
    });

    const populated = await Question.findById(question._id)
      .populate("authorId", AUTHOR_SELECT)
      .lean();

    sendSuccess(
      res,
      {
        data: decorateQuestion(
          populated as Record<string, unknown>,
          uidOf(req),
        ),
      },
      201,
    );
  },
);

/* ─── PATCH /api/forum/:id ─────────────────────────────────────────────────── */

export const updateQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid question id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    if (!canManageQuestion(req, question.authorId)) {
      return sendError(res, "Forbidden", 403);
    }

    const parsed = validateQuestionInput({
      title: req.body?.title ?? question.title,
      body: req.body?.body ?? question.body,
      tags: req.body?.tags ?? question.tags,
    });
    if (!parsed.ok) return sendError(res, parsed.error, 400);

    question.title = parsed.title;
    question.body = parsed.body;
    question.tags = parsed.tags;
    await question.save();

    const populated = await Question.findById(question._id)
      .populate("authorId", AUTHOR_SELECT)
      .populate("answers.authorId", AUTHOR_SELECT)
      .lean();

    sendSuccess(res, {
      data: decorateQuestion(
        populated as Record<string, unknown>,
        uidOf(req),
      ),
    });
  },
);

/* ─── DELETE /api/forum/:id ────────────────────────────────────────────────── */

export const deleteQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid question id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    if (!canManageQuestion(req, question.authorId)) {
      return sendError(res, "Forbidden", 403);
    }

    // Reverse active vote/accept reputation tied to this question's votes
    // (ledger reverse by known keys for each voter — best-effort)
    for (const voter of question.upvotes) {
      await reverseByKeyParts("question_upvote", {
        questionId: String(question._id),
        actorId: String(voter),
      }).catch(() => undefined);
    }
    for (const ans of question.answers) {
      for (const voter of ans.upvotes) {
        await reverseByKeyParts("answer_upvote", {
          questionId: String(question._id),
          answerId: String(ans._id),
          actorId: String(voter),
        }).catch(() => undefined);
      }
      if (ans.isAccepted) {
        await reverseByKeyParts("answer_accepted", {
          questionId: String(question._id),
          actorId: String(question.authorId),
        }).catch(() => undefined);
      }
    }

    await question.deleteOne();
    sendSuccess(res, { message: "Question deleted" });
  },
);

/* ─── PATCH /api/forum/:id/close|reopen ────────────────────────────────────── */

export const closeQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid question id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    if (!canManageQuestion(req, question.authorId)) {
      return sendError(res, "Forbidden", 403);
    }
    question.isClosed = true;
    await question.save();
    sendSuccess(res, { data: { id: question._id, isClosed: true } });
  },
);

export const reopenQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid question id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    if (!canManageQuestion(req, question.authorId)) {
      return sendError(res, "Forbidden", 403);
    }
    question.isClosed = false;
    await question.save();
    sendSuccess(res, { data: { id: question._id, isClosed: false } });
  },
);

/* ─── POST /api/forum/:id/upvote ───────────────────────────────────────────── */

export const upvoteQuestion = asyncHandler(
  async (req: Request, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return sendError(res, "Invalid question id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);

    const uid = uidOf(req);
    if (String(question.authorId) === uid) {
      return sendError(res, "Cannot upvote your own question", 400);
    }

    const idx = question.upvotes.findIndex((id) => String(id) === uid);
    let added: boolean;
    if (idx === -1) {
      question.upvotes.push(req.user!._id as mongoose.Types.ObjectId);
      added = true;
    } else {
      question.upvotes.splice(idx, 1);
      added = false;
    }
    await question.save();

    if (added) {
      await applyForumReputation({
        userId: String(question.authorId),
        actorId: uid,
        questionId: String(question._id),
        action: "question_upvote",
      });
      await createAndEmit({
        recipient: String(question.authorId),
        sender: uid,
        type: "question_upvoted",
        message: `${req.user!.name} upvoted your question: "${question.title.slice(0, 60)}"`,
        related_question: String(question._id),
      }).catch(() => undefined);
    } else {
      await reverseByKeyParts("question_upvote", {
        questionId: String(question._id),
        actorId: uid,
      });
    }

    sendSuccess(res, {
      data: {
        voteCount: question.upvotes.length,
        currentUserHasUpvoted: added,
      },
    });
  },
);

/* ─── POST /api/forum/:id/answers ──────────────────────────────────────────── */

export const addAnswer = asyncHandler(async (req: Request, res: Response) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return sendError(res, "Invalid question id", 400);
  }
  const parsed = validateAnswerBody(req.body?.body);
  if (!parsed.ok) return sendError(res, parsed.error, 400);

  const question = await Question.findById(req.params.id);
  if (!question) return sendError(res, "Question not found", 404);
  if (question.isClosed) {
    return sendError(res, "Question is closed", 400);
  }

  question.answers.push({
    authorId: req.user!._id as mongoose.Types.ObjectId,
    body: parsed.body,
    upvotes: [],
    isAccepted: false,
  });
  await question.save();
  const answer = question.answers[question.answers.length - 1];

  if (String(question.authorId) !== uidOf(req)) {
    await createAndEmit({
      recipient: String(question.authorId),
      sender: uidOf(req),
      type: "question_answered",
      message: `${req.user!.name} answered your question: "${question.title.slice(0, 60)}"`,
      related_question: String(question._id),
    }).catch(() => undefined);
  }

  sendSuccess(
    res,
    {
      data: {
        _id: answer._id,
        id: String(answer._id),
        authorId: answer.authorId,
        body: answer.body,
        upvotes: answer.upvotes,
        isAccepted: answer.isAccepted,
        voteCount: 0,
        currentUserHasUpvoted: false,
        createdAt: (answer as { createdAt?: Date }).createdAt,
      },
    },
    201,
  );
});

/* ─── PATCH /api/forum/:id/answers/:answerId ───────────────────────────────── */

export const updateAnswer = asyncHandler(
  async (req: Request, res: Response) => {
    if (
      !mongoose.isValidObjectId(req.params.id) ||
      !mongoose.isValidObjectId(req.params.answerId)
    ) {
      return sendError(res, "Invalid id", 400);
    }
    const parsed = validateAnswerBody(req.body?.body);
    if (!parsed.ok) return sendError(res, parsed.error, 400);

    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    const answer = question.answers.find(
      (a) => String(a._id) === String(req.params.answerId),
    );
    if (!answer) return sendError(res, "Answer not found", 404);

    if (String(answer.authorId) !== uidOf(req) && !canModerate(req)) {
      return sendError(res, "Forbidden", 403);
    }

    answer.body = parsed.body;
    await question.save();
    sendSuccess(res, {
      data: { id: String(answer._id), body: answer.body },
    });
  },
);

/* ─── DELETE /api/forum/:id/answers/:answerId ──────────────────────────────── */

export const deleteAnswer = asyncHandler(
  async (req: Request, res: Response) => {
    if (
      !mongoose.isValidObjectId(req.params.id) ||
      !mongoose.isValidObjectId(req.params.answerId)
    ) {
      return sendError(res, "Invalid id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    const answer = question.answers.find(
      (a) => String(a._id) === String(req.params.answerId),
    );
    if (!answer) return sendError(res, "Answer not found", 404);

    if (String(answer.authorId) !== uidOf(req) && !canModerate(req)) {
      return sendError(res, "Forbidden", 403);
    }

    for (const voter of answer.upvotes) {
      await reverseByKeyParts("answer_upvote", {
        questionId: String(question._id),
        answerId: String(answer._id),
        actorId: String(voter),
      }).catch(() => undefined);
    }
    if (answer.isAccepted) {
      await reverseByKeyParts("answer_accepted", {
        questionId: String(question._id),
        actorId: String(question.authorId),
      }).catch(() => undefined);
    }

    question.answers = question.answers.filter(
      (a) => String(a._id) !== String(req.params.answerId),
    ) as typeof question.answers;
    await question.save();
    sendSuccess(res, { message: "Answer deleted" });
  },
);

/* ─── POST /api/forum/:id/answers/:answerId/upvote ─────────────────────────── */

export const upvoteAnswer = asyncHandler(
  async (req: Request, res: Response) => {
    if (
      !mongoose.isValidObjectId(req.params.id) ||
      !mongoose.isValidObjectId(req.params.answerId)
    ) {
      return sendError(res, "Invalid id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    const answer = question.answers.find(
      (a) => String(a._id) === String(req.params.answerId),
    );
    if (!answer) return sendError(res, "Answer not found", 404);

    const uid = uidOf(req);
    if (String(answer.authorId) === uid) {
      return sendError(res, "Cannot upvote your own answer", 400);
    }

    const idx = answer.upvotes.findIndex((id) => String(id) === uid);
    let added: boolean;
    if (idx === -1) {
      answer.upvotes.push(req.user!._id as mongoose.Types.ObjectId);
      added = true;
    } else {
      answer.upvotes.splice(idx, 1);
      added = false;
    }
    await question.save();

    if (added) {
      await applyForumReputation({
        userId: String(answer.authorId),
        actorId: uid,
        questionId: String(question._id),
        answerId: String(answer._id),
        action: "answer_upvote",
      });
      await createAndEmit({
        recipient: String(answer.authorId),
        sender: uid,
        type: "answer_upvoted",
        message: `${req.user!.name} upvoted your answer on "${question.title.slice(0, 50)}"`,
        related_question: String(question._id),
      }).catch(() => undefined);
    } else {
      await reverseByKeyParts("answer_upvote", {
        questionId: String(question._id),
        answerId: String(answer._id),
        actorId: uid,
      });
    }

    sendSuccess(res, {
      data: {
        voteCount: answer.upvotes.length,
        currentUserHasUpvoted: added,
      },
    });
  },
);

/* ─── PATCH /api/forum/:id/answers/:answerId/accept ────────────────────────── */

export const acceptAnswer = asyncHandler(
  async (req: Request, res: Response) => {
    if (
      !mongoose.isValidObjectId(req.params.id) ||
      !mongoose.isValidObjectId(req.params.answerId)
    ) {
      return sendError(res, "Invalid id", 400);
    }
    const question = await Question.findById(req.params.id);
    if (!question) return sendError(res, "Question not found", 404);
    if (String(question.authorId) !== uidOf(req)) {
      return sendError(res, "Only the question author can accept an answer", 403);
    }

    const answer = question.answers.find(
      (a) => String(a._id) === String(req.params.answerId),
    );
    if (!answer) return sendError(res, "Answer not found", 404);
    if (String(answer.authorId) === uidOf(req)) {
      return sendError(res, "Cannot accept your own answer", 400);
    }

    const already = answer.isAccepted;
    const prevAccepted = question.answers.find(
      (a) => a.isAccepted && String(a._id) !== String(answer._id),
    );

    question.answers.forEach((a) => {
      a.isAccepted = String(a._id) === String(answer._id);
    });
    await question.save();

    // Reputation: reverse previous acceptance award, apply for new (idempotent key per question)
    if (prevAccepted || already) {
      await reverseByKeyParts("answer_accepted", {
        questionId: String(question._id),
        actorId: uidOf(req),
      }).catch(() => undefined);
    }

    await applyForumReputation({
      userId: String(answer.authorId),
      actorId: uidOf(req),
      questionId: String(question._id),
      answerId: String(answer._id),
      action: "answer_accepted",
    });

    if (!already) {
      await createAndEmit({
        recipient: String(answer.authorId),
        sender: uidOf(req),
        type: "answer_accepted",
        message: `Your answer on "${question.title.slice(0, 60)}" was accepted`,
        related_question: String(question._id),
      }).catch(() => undefined);
    }

    sendSuccess(res, {
      data: {
        id: String(answer._id),
        isAccepted: true,
      },
    });
  },
);
