/**
 * Phase 5 chat architecture notes
 *
 * Team messages (existing):
 *   Message { team_id, sender_id, message, timestamp }
 *   Unchanged — no destructive migration.
 *
 * Direct messages (new):
 *   Conversation { type: 'direct', participants[2], pairKey, unread, lastMessage* }
 *   Message { conversation_id, sender_id, message, timestamp, readBy }
 *
 * Message schema now requires exactly one of team_id | conversation_id.
 * Existing team rows keep team_id; conversation_id remains null.
 *
 * No backfill required for team history.
 * Old ephemeral announcements are replaced by persisted per-student notifications.
 */
export {};
