import mongoose, { Document, Schema, Types } from "mongoose";
import type { ForumRepAction } from "../utils/forumRules.js";

/**
 * Auditable, idempotent forum reputation ledger (Phase 6).
 * Separate from future global gamification points.
 */
export interface IForumReputationEvent extends Document {
  userId: Types.ObjectId;
  actorId: Types.ObjectId;
  questionId: Types.ObjectId;
  answerId: Types.ObjectId | null;
  action: ForumRepAction;
  amount: number;
  uniqueKey: string;
  reversed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ForumReputationEventSchema = new Schema<IForumReputationEvent>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    questionId: {
      type: Schema.Types.ObjectId,
      ref: "Question",
      required: true,
      index: true,
    },
    answerId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    action: {
      type: String,
      enum: ["question_upvote", "answer_upvote", "answer_accepted"],
      required: true,
    },
    amount: { type: Number, required: true },
    uniqueKey: {
      type: String,
      required: true,
      unique: true,
    },
    reversed: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

export default mongoose.model<IForumReputationEvent>(
  "ForumReputationEvent",
  ForumReputationEventSchema,
);
