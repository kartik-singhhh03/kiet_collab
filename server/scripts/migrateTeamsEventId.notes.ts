/**
 * Phase 3 — Team eventId backfill notes
 *
 * Old Team documents keyed teams by hackathon_name (string) without eventId.
 * New schema requires eventId (ObjectId → Event).
 *
 * Safe local/dev strategy:
 * 1. Prefer re-seeding: `npm run seed` in server/ (wipes/rebuilds demo data).
 * 2. For existing MongoDB with old teams, run a one-off backfill:
 *
 *    // Match Event.title === Team.hackathon_name (case-insensitive)
 *    // Skip / report teams that cannot be mapped.
 *
 *    const teams = await Team.find({ eventId: { $exists: false } });
 *    for (const t of teams) {
 *      const event = await Event.findOne({
 *        title: new RegExp(`^${escapeRegex(t.hackathon_name)}$`, "i"),
 *      });
 *      if (!event) {
 *        console.warn("UNMAPPED", t._id, t.team_name, t.hackathon_name);
 *        continue;
 *      }
 *      t.eventId = event._id;
 *      t.hackathon_name = event.title;
 *      await t.save();
 *    }
 *
 * DO NOT run destructive migrations against production without a backup.
 * Unmapped teams must be reported, not silently deleted.
 *
 * Invite documents without teamId cannot be accepted — they should be
 * declined/cancelled or left as historical records after Phase 3 deploy.
 */
export {};
