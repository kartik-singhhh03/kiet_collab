import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";
import Event from "../models/Event.js";
import Team from "../models/Team.js";
import Invite from "../models/Invite.js";

/**
 * Presentation seed: Events + Teams (core KIET Collab flow).
 * Run after: npm run seed
 */
async function run() {
  const uri =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    "mongodb://localhost:27017/kiet-collab";
  await mongoose.connect(uri);

  // Drop legacy team indexes from older schema (name/event vs team_name/eventId)
  try {
    const indexes = await mongoose.connection.db!.collection("teams").indexes();
    for (const idx of indexes) {
      const name = idx.name;
      if (!name || name === "_id_") continue;
      if (name.includes("name_1_event") || name === "name_1_event_1") {
        await mongoose.connection.db!.collection("teams").dropIndex(name);
        console.log(`Dropped legacy index: ${name}`);
      }
    }
  } catch (e) {
    console.log("Index cleanup skipped:", (e as Error).message);
  }

  // Faculty organizer
  let faculty = await User.findOne({ email: "faculty@kiet.edu" }).select(
    "+password",
  );
  if (!faculty) {
    faculty = await User.create({
      name: "Dr. Neha Verma",
      email: "faculty@kiet.edu",
      password: "password123",
      role: "faculty",
      skills: ["mentoring", "systems"],
      interests: ["hackathons"],
      availability_status: "available",
      branch: "CSE",
      department: "CSE",
      passout_year: new Date().getFullYear(),
      gender: "female",
      onboardingCompleted: true,
      bio: "Faculty coordinator for campus hackathons.",
    });
    console.log("Created faculty@kiet.edu");
  } else {
    console.log("Faculty exists");
  }

  const aman = await User.findOne({ email: "aman@kiet.edu" });
  const priya = await User.findOne({ email: "priya@kiet.edu" });
  if (!aman || !priya) {
    throw new Error("Run npm run seed first for aman/priya");
  }

  // Wipe demo event teams for clean re-seed of this titled event
  const title = "KIET Innovate Hackathon 2026";
  let event = await Event.findOne({ title });
  if (event) {
    await Team.deleteMany({ eventId: event._id });
    await Invite.deleteMany({ eventId: event._id });
    await event.deleteOne();
  }

  const now = Date.now();
  const start = new Date(now + 5 * 86400000);
  const end = new Date(now + 7 * 86400000);
  const regDeadline = new Date(now + 3 * 86400000);
  const submissionDeadline = new Date(now + 8 * 86400000);

  event = await Event.create({
    title,
    description:
      "Campus-wide 36-hour hackathon. Build for real problems — edtech, health, campus ops. Teams of 2–4. Submit GitHub + demo before the deadline.",
    venue: "KIET Auditorium + Lab Block",
    isOnline: false,
    startDate: start,
    endDate: end,
    registrationDeadline: regDeadline,
    submissionDeadline,
    rules:
      "Max team size 4. At least one female member preferred. Original work only. Mentors available overnight.",
    prizes: ["₹50,000 Grand Prize", "₹25,000 Runner-up", "₹10,000 Best UI"],
    categories: ["AI/ML", "Web", "IoT", "HealthTech"],
    submissionCriteria:
      "Required: GitHub repository link, live demo URL, and a short project documentation README.",
    minTeamSize: 2,
    maxTeamSize: 4,
    organizer: faculty._id,
    isPublished: true,
    registrationClosed: false,
    status: "upcoming",
    registrations: [
      { user: aman._id, registeredAt: new Date() },
      { user: priya._id, registeredAt: new Date() },
    ],
  });

  const team = await Team.create({
    team_name: "Code Crusaders",
    eventId: event._id,
    hackathon_name: event.title,
    created_by: aman._id,
    members: [aman._id, priya._id],
    required_skills: ["react", "node", "mongodb"],
    required_female_members: 1,
    max_team_size: 4,
  });

  // Second open team (slot for join demo) — only aman could create one team,
  // so use a fresh third student if needed. Create "rahul" for open team ownership.
  let rahul = await User.findOne({ email: "rahul@kiet.edu" }).select("+password");
  if (!rahul) {
    rahul = await User.create({
      name: "Rahul Verma",
      email: "rahul@kiet.edu",
      password: "password123",
      role: "student",
      skills: ["python", "flask", "ml"],
      interests: ["AI", "hackathons"],
      availability_status: "available",
      branch: "CSE-AI",
      passout_year: new Date().getFullYear() + 2,
      gender: "male",
      onboardingCompleted: true,
      bio: "ML enthusiast looking for a frontend teammate.",
    });
  }

  event.registrations.push({ user: rahul._id, registeredAt: new Date() });
  await event.save();

  const openTeam = await Team.create({
    team_name: "Neural Ninjas",
    eventId: event._id,
    hackathon_name: event.title,
    created_by: rahul._id,
    members: [rahul._id],
    required_skills: ["python", "react"],
    required_female_members: 0,
    max_team_size: 4,
  });

  console.log("\n✅ Events + Teams demo ready\n");
  console.log(`Event:  ${event.title}`);
  console.log(`  id:   ${event._id}`);
  console.log(`  API:  GET http://localhost:3000/api/events`);
  console.log(`Team:  ${team.team_name} (Aman + Priya)`);
  console.log(`Open:  ${openTeam.team_name} (Rahul alone — shows open slots)`);
  console.log("\nLogins:");
  console.log("  Student: aman@kiet.edu / password123");
  console.log("  Student: priya@kiet.edu / password123");
  console.log("  Faculty: faculty@kiet.edu / password123");
  console.log("\nUI path: Login → Hackathons → open event → Teams sidebar");

  await mongoose.connection.close();
}

run().catch(async (e) => {
  console.error(e);
  await mongoose.connection.close();
  process.exit(1);
});
