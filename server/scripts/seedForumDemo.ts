import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";
import Question from "../models/Question.js";

/**
 * Demo seed for presentation — Q&A Forum end-to-end.
 * Clears legacy forum docs (old content/author shape) and inserts clean Phase-6 questions.
 */
async function run() {
  const uri =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    "mongodb://localhost:27017/kiet-collab";
  await mongoose.connect(uri);
  console.log("Connected");

  const aman = await User.findOne({ email: "aman@kiet.edu" });
  const priya = await User.findOne({ email: "priya@kiet.edu" });
  if (!aman || !priya) {
    throw new Error("Run npm run seed first (aman@kiet.edu / priya@kiet.edu)");
  }

  // Remove ALL questions so gallery shows only demo-ready Phase-6 data
  const deleted = await Question.deleteMany({});
  console.log(`Cleared ${deleted.deletedCount} old question(s)`);

  const q1 = await Question.create({
    title: "How do I connect MongoDB Atlas from a Node app on Render?",
    body: "Works locally but on Render I get MongoServerSelectionError. Connection string is in env vars. What am I missing?",
    tags: ["nodejs", "mongodb", "deployment"],
    authorId: aman._id,
    upvotes: [priya._id],
    views: 42,
    isClosed: false,
    answers: [
      {
        authorId: priya._id,
        body: "Whitelist your host IP (or 0.0.0.0/0) in Atlas Network Access, and confirm MONGODB_URI is set in Render Environment — .env files are not used in production.",
        upvotes: [aman._id],
        isAccepted: true,
      },
    ],
  });

  const q2 = await Question.create({
    title: "Best pattern for Socket.IO with React without duplicate listeners?",
    body: "We need realtime team chat. How should we share one authenticated socket across pages and clean up listeners on unmount?",
    tags: ["react", "socket.io", "realtime"],
    authorId: priya._id,
    upvotes: [],
    views: 18,
    isClosed: false,
    answers: [
      {
        authorId: aman._id,
        body: "Use one shared socket module per session. Attach listeners in useEffect and always remove the same handler references in cleanup. Do not disconnect the shared socket on every page unmount.",
        upvotes: [priya._id],
        isAccepted: false,
      },
    ],
  });

  const q3 = await Question.create({
    title: "How should KIET email validation work for student signup?",
    body: "We want only @kiet.edu emails and to derive branch/batch from the address. What rules should the backend enforce?",
    tags: ["auth", "validation", "kiet"],
    authorId: aman._id,
    upvotes: [],
    views: 7,
    isClosed: false,
    answers: [],
  });

  console.log("✅ Demo forum ready:");
  console.log(`  1. ${q1.title}`);
  console.log(`  2. ${q2.title}`);
  console.log(`  3. ${q3.title}`);
  console.log("");
  console.log("Login for UI demo:");
  console.log("  Student A: aman@kiet.edu / password123");
  console.log("  Student B: priya@kiet.edu / password123");
  console.log("API: GET http://localhost:3000/api/forum");

  await mongoose.connection.close();
}

run().catch(async (err) => {
  console.error(err);
  await mongoose.connection.close();
  process.exit(1);
});
