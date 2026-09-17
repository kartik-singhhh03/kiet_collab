import mongoose from "mongoose";
import User from "../models/User.js";
import ForumReputationEvent from "../models/ForumReputationEvent.js";
import {
  amountFor,
  reputationKey,
  type ForumRepAction,
} from "./forumRules.js";

export async function applyForumReputation(opts: {
  userId: string;
  actorId: string;
  questionId: string;
  answerId?: string | null;
  action: ForumRepAction;
  session?: mongoose.ClientSession;
}): Promise<boolean> {
  const amount = amountFor(opts.action);
  const uniqueKey = reputationKey(opts.action, {
    questionId: opts.questionId,
    answerId: opts.answerId ?? undefined,
    actorId: opts.actorId,
  });

  try {
    if (opts.session) {
      await ForumReputationEvent.create(
        [
          {
            userId: opts.userId,
            actorId: opts.actorId,
            questionId: opts.questionId,
            answerId: opts.answerId ?? null,
            action: opts.action,
            amount,
            uniqueKey,
            reversed: false,
          },
        ],
        { session: opts.session },
      );
    } else {
      await ForumReputationEvent.create({
        userId: opts.userId,
        actorId: opts.actorId,
        questionId: opts.questionId,
        answerId: opts.answerId ?? null,
        action: opts.action,
        amount,
        uniqueKey,
        reversed: false,
      });
    }

    await User.findByIdAndUpdate(
      opts.userId,
      { $inc: { forumReputation: amount } },
      opts.session ? { session: opts.session } : undefined,
    );
    return true;
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: number }).code === 11000
    ) {
      return false;
    }
    throw err;
  }
}

export async function reverseForumReputation(opts: {
  uniqueKey: string;
  session?: mongoose.ClientSession;
}): Promise<boolean> {
  const q = ForumReputationEvent.findOneAndUpdate(
    { uniqueKey: opts.uniqueKey, reversed: false },
    { $set: { reversed: true } },
    { new: true },
  );
  if (opts.session) q.session(opts.session);
  const event = await q;
  if (!event) return false;

  await User.findByIdAndUpdate(
    event.userId,
    { $inc: { forumReputation: -event.amount } },
    opts.session ? { session: opts.session } : undefined,
  );

  event.uniqueKey = `${event.uniqueKey}#rev:${event._id}`;
  if (opts.session) await event.save({ session: opts.session });
  else await event.save();

  return true;
}

export async function reverseByKeyParts(
  action: ForumRepAction,
  parts: { questionId: string; answerId?: string; actorId: string },
  session?: mongoose.ClientSession,
): Promise<boolean> {
  return reverseForumReputation({
    uniqueKey: reputationKey(action, parts),
    session,
  });
}

export function clampRep(n: number): number {
  return Math.max(0, Math.floor(n || 0));
}
