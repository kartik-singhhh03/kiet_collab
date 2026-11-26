import "dotenv/config";
import mongoose from "mongoose";
import Team from "../models/Team.js";
import Message from "../models/Message.js";
import User from "../models/User.js";

async function run() {
  const uri =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    "mongodb://localhost:27017/kiet-collab";
  await mongoose.connect(uri);
  const team = await Team.findOne({ team_name: "Code Crusaders" });
  const aman = await User.findOne({ email: "aman@kiet.edu" });
  const priya = await User.findOne({ email: "priya@kiet.edu" });
  if (!team || !aman || !priya) throw new Error("Missing team/users — run seedEventsTeamsDemo first");
  await Message.deleteMany({ team_id: team._id });
  await Message.create([
    {
      team_id: team._id,
      sender_id: aman._id,
      message: "Team is set for KIET Innovate — repo link coming tonight.",
      timestamp: new Date(Date.now() - 3600000),
      readBy: [aman._id],
    },
    {
      team_id: team._id,
      sender_id: priya._id,
      message: "I can take UI + Figma. Can you own the Express APIs?",
      timestamp: new Date(Date.now() - 1800000),
      readBy: [priya._id],
    },
    {
      team_id: team._id,
      sender_id: aman._id,
      message: "Yes. Lets sync in chat before the mentor session.",
      timestamp: new Date(),
      readBy: [aman._id],
    },
  ]);
  console.log("Seeded 3 team chat messages for Code Crusaders");
  await mongoose.connection.close();
}
run().catch(async (e) => {
  console.error(e);
  await mongoose.connection.close();
  process.exit(1);
});
