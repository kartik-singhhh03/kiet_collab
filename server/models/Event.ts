import mongoose, { Document, Schema, Types } from "mongoose";

export type EventStatus = "upcoming" | "ongoing" | "completed" | "cancelled";

export interface IEventRegistration {
  user: Types.ObjectId;
  registeredAt: Date;
}

export interface IEvent extends Document {
  title: string;
  description: string;
  banner: string;
  venue: string;
  isOnline: boolean;
  startDate: Date;
  endDate: Date;
  registrationDeadline: Date;
  /**
   * Last moment a team may submit a project.
   * Must be >= startDate. Defaults to endDate when omitted.
   * May be after endDate (post-event submission window).
   */
  submissionDeadline: Date;
  rules: string;
  prizes: string[];
  categories: string[];
  submissionCriteria: string;
  minTeamSize: number;
  maxTeamSize: number;
  organizer: Types.ObjectId;
  registrations: IEventRegistration[];
  /** When false, students do not see the event in public listings. */
  isPublished: boolean;
  /** Organizer can close registration early without cancelling the event. */
  registrationClosed: boolean;
  status: EventStatus;
  createdAt: Date;
  updatedAt: Date;
}

const RegistrationSchema = new Schema<IEventRegistration>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    registeredAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const EventSchema = new Schema<IEvent>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 10000 },
    banner: { type: String, default: "" },
    venue: { type: String, default: "", maxlength: 300 },
    isOnline: { type: Boolean, default: false },
    startDate: { type: Date, required: true, index: true },
    endDate: { type: Date, required: true },
    registrationDeadline: { type: Date, required: true, index: true },
    submissionDeadline: { type: Date, index: true },
    rules: { type: String, default: "", maxlength: 10000 },
    prizes: { type: [String], default: [] },
    categories: { type: [String], default: [], index: true },
    submissionCriteria: { type: String, default: "", maxlength: 5000 },
    minTeamSize: { type: Number, default: 1, min: 1, max: 20 },
    maxTeamSize: { type: Number, default: 4, min: 1, max: 20 },
    organizer: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    registrations: { type: [RegistrationSchema], default: [] },
    isPublished: { type: Boolean, default: false, index: true },
    registrationClosed: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["upcoming", "ongoing", "completed", "cancelled"],
      default: "upcoming",
      index: true,
    },
  },
  { timestamps: true },
);

EventSchema.index({ title: "text", description: "text", categories: 1 });
EventSchema.index({ "registrations.user": 1 });

EventSchema.pre("validate", function (next) {
  if (!this.registrationDeadline && this.startDate) {
    this.registrationDeadline = this.startDate;
  }
  if (!this.submissionDeadline && this.endDate) {
    this.submissionDeadline = this.endDate;
  }
  next();
});

export default mongoose.model<IEvent>("Event", EventSchema);
