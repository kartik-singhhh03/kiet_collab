import mongoose, { Document, Schema, Types } from "mongoose";

/**
 * Conversation architecture (Phase 5):
 *
 * - Team chat continues to use Message.team_id (legacy-compatible).
 * - Direct chat uses Conversation (type=direct) + Message.conversation_id.
 *
 * Do not create a second parallel chat stack — one Message collection,
 * two relationship keys (team_id XOR conversation_id).
 */
export type ConversationType = "direct" | "team";

export interface IConversation extends Document {
  type: ConversationType;
  /** Exactly 2 users for direct; team members mirrored optionally for team type */
  participants: Types.ObjectId[];
  /** Canonical pair key for direct: sorted "idA:idB" — unique */
  pairKey?: string;
  teamId?: Types.ObjectId | null;
  lastMessage?: string;
  lastMessageAt?: Date;
  lastSenderId?: Types.ObjectId | null;
  /** Per-user unread counts (stringified userId → number) */
  unread: Map<string, number>;
  createdAt: Date;
  updatedAt: Date;
}

const ConversationSchema = new Schema<IConversation>(
  {
    type: {
      type: String,
      enum: ["direct", "team"],
      required: true,
      index: true,
    },
    participants: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      required: true,
      validate: {
        validator(v: Types.ObjectId[]) {
          return Array.isArray(v) && v.length >= 2;
        },
        message: "Conversation needs at least 2 participants",
      },
    },
    pairKey: {
      type: String,
      sparse: true,
    },
    teamId: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      default: null,
      index: true,
    },
    lastMessage: { type: String, default: "" },
    lastMessageAt: { type: Date },
    lastSenderId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    unread: {
      type: Map,
      of: Number,
      default: () => new Map(),
    },
  },
  { timestamps: true },
);

ConversationSchema.index({ participants: 1, updatedAt: -1 });
// Unique direct pair — declared once (do not also set index:true on pairKey field)
ConversationSchema.index(
  { pairKey: 1 },
  {
    unique: true,
    name: "direct_pairKey_unique",
    partialFilterExpression: { type: "direct", pairKey: { $type: "string" } },
  },
);

/** Deterministic pair key for two user ids. */
export function directPairKey(a: string, b: string): string {
  return [String(a), String(b)].sort().join(":");
}

export default mongoose.model<IConversation>("Conversation", ConversationSchema);
