import mongoose, { Document, Schema } from "mongoose";

/**
 * Unified Message collection:
 * - Team chat: team_id set (Phase 3/5 compatible)
 * - Direct chat: conversation_id set
 * Exactly one of team_id / conversation_id must be present.
 */
export interface IMessage extends Document {
  team_id?: mongoose.Types.ObjectId | null;
  conversation_id?: mongoose.Types.ObjectId | null;
  sender_id: mongoose.Types.ObjectId;
  message: string;
  timestamp: Date;
  readBy: mongoose.Types.ObjectId[];
}

const MessageSchema = new Schema<IMessage>(
  {
    team_id: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      required: false,
      default: null,
      index: true,
    },
    conversation_id: {
      type: Schema.Types.ObjectId,
      ref: "Conversation",
      required: false,
      default: null,
      index: true,
    },
    sender_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "sender_id is required"],
      index: true,
    },
    message: {
      type: String,
      required: [true, "message is required"],
      trim: true,
      maxlength: [2000, "Message cannot exceed 2000 characters"],
    },
    timestamp: {
      type: Date,
      default: () => new Date(),
      index: true,
    },
    readBy: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
  },
  { timestamps: false },
);

MessageSchema.pre("validate", function (next) {
  const hasTeam = Boolean(this.team_id);
  const hasConv = Boolean(this.conversation_id);
  if (hasTeam === hasConv) {
    next(
      new Error(
        "Message must reference exactly one of team_id or conversation_id",
      ),
    );
    return;
  }
  next();
});

MessageSchema.index({ team_id: 1, timestamp: 1 });
MessageSchema.index({ conversation_id: 1, timestamp: 1 });

export default mongoose.model<IMessage>("Message", MessageSchema);
