import mongoose, { Document, Schema, Types } from "mongoose";

export type InviteStatus = "pending" | "accepted" | "declined";

export interface IInvite extends Document {
  fromUserId: Types.ObjectId;
  toUserId: Types.ObjectId;
  eventId: Types.ObjectId;
  teamId: Types.ObjectId;
  message: string;
  status: InviteStatus;
  createdAt: Date;
  updatedAt: Date;
}

const InviteSchema = new Schema<IInvite>(
  {
    fromUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    toUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      index: true,
    },
    teamId: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },
    message: { type: String, default: "", maxlength: 1000 },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined"] as InviteStatus[],
      default: "pending",
      index: true,
    },
  },
  { timestamps: true },
);

InviteSchema.index({ toUserId: 1, status: 1, createdAt: -1 });
InviteSchema.index({ teamId: 1, toUserId: 1, status: 1 });
// Only one pending invite per team+recipient
InviteSchema.index(
  { teamId: 1, toUserId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "pending" },
  },
);

export default mongoose.model<IInvite>("Invite", InviteSchema);
