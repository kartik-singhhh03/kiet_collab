import mongoose, { Document, Schema, Types } from "mongoose";

export interface ITeam extends Document {
  team_name: string;
  /** Authoritative relationship — every team belongs to exactly one Event. */
  eventId: Types.ObjectId;
  /**
   * Denormalized event title for display/backward compatibility.
   * NEVER used for authorization or uniqueness — use eventId.
   */
  hackathon_name: string;
  created_by: Types.ObjectId;
  members: Types.ObjectId[];
  required_skills: string[];
  required_female_members: number;
  max_team_size: number;
  createdAt: Date;
  updatedAt: Date;
}

const TeamSchema = new Schema<ITeam>(
  {
    team_name: {
      type: String,
      required: [true, "team_name is required"],
      trim: true,
      minlength: [3, "Team name must be at least 3 characters"],
      maxlength: [50, "Team name cannot exceed 50 characters"],
    },
    eventId: {
      type: Schema.Types.ObjectId,
      ref: "Event",
      required: [true, "eventId is required"],
      index: true,
    },
    hackathon_name: {
      type: String,
      default: "",
      trim: true,
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    members: [{ type: Schema.Types.ObjectId, ref: "User" }],
    required_skills: {
      type: [String],
      default: [],
    },
    required_female_members: {
      type: Number,
      default: 0,
      min: [0, "required_female_members cannot be negative"],
    },
    max_team_size: {
      type: Number,
      required: [true, "max_team_size is required"],
      min: [1, "Team size must be at least 1"],
      max: [20, "Team size cannot exceed 20"],
    },
  },
  { timestamps: true },
);

// Unique team name within the same event
TeamSchema.index({ eventId: 1, team_name: 1 }, { unique: true });
TeamSchema.index({ members: 1 });
TeamSchema.index({ eventId: 1, created_by: 1 });

export default mongoose.model<ITeam>("Team", TeamSchema);
