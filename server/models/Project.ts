import mongoose, { Document, Schema } from "mongoose";

export type ProjectStatus = "draft" | "submitted" | "approved" | "rejected";

export interface IProject extends Document {
  title: string;
  description: string;
  techStack: string[];
  repoUrl: string;
  demoUrl: string;
  docsUrl: string;
  presentationUrl: string;
  coverImage: string;
  ownerId: mongoose.Types.ObjectId;
  teamId: mongoose.Types.ObjectId;
  eventId: mongoose.Types.ObjectId;
  status: ProjectStatus;
  likes: mongoose.Types.ObjectId[];
  views: number;
  submittedAt: Date | null;
  reviewedBy: mongoose.Types.ObjectId | null;
  reviewedAt: Date | null;
  rejectionReason: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectSchema = new Schema<IProject>(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, default: "", maxlength: 5000 },
    techStack: { type: [String], default: [] },
    repoUrl: { type: String, default: "", maxlength: 500 },
    demoUrl: { type: String, default: "", maxlength: 500 },
    docsUrl: { type: String, default: "", maxlength: 500 },
    presentationUrl: { type: String, default: "", maxlength: 500 },
    coverImage: { type: String, default: "" },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    teamId: {
      type: Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "Event",
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["draft", "submitted", "approved", "rejected"],
      default: "draft",
      index: true,
    },
    likes: [{ type: Schema.Types.ObjectId, ref: "User" }],
    views: { type: Number, default: 0, min: 0 },
    submittedAt: { type: Date, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: "", maxlength: 1000 },
  },
  { timestamps: true },
);

ProjectSchema.index({ title: "text", description: "text" });
ProjectSchema.index({ eventId: 1, status: 1, createdAt: -1 });
ProjectSchema.index({ status: 1, createdAt: -1 });
ProjectSchema.index(
  { teamId: 1, eventId: 1 },
  { unique: true, name: "one_project_per_team_event" },
);

export default mongoose.model<IProject>("Project", ProjectSchema);
