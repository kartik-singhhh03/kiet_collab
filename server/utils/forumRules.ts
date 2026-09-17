/**
 * Central Q&A forum rules (Phase 6).
 * Forum reputation is separate from future global gamification (Phase 9).
 */

export const FORUM_REPUTATION = {
  QUESTION_UPVOTE: 5,
  ANSWER_UPVOTE: 10,
  ANSWER_ACCEPTED: 15,
} as const;

export type ForumRepAction =
  | "question_upvote"
  | "answer_upvote"
  | "answer_accepted";

export const TITLE_MIN = 10;
export const TITLE_MAX = 300;
export const BODY_MIN = 20;
export const BODY_MAX = 10_000;
export const ANSWER_MIN = 10;
export const ANSWER_MAX = 10_000;
export const TAG_MIN = 1;
export const TAG_MAX = 30;
export const TAGS_MAX = 5;

/** Normalize a single tag: trim, collapse spaces, lowercase for storage key. */
export function normalizeTag(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, TAG_MAX);
}

/** Display form: keep normalized slug (consistent search). */
export function normalizeTags(input: unknown): string[] {
  let list: string[] = [];
  if (Array.isArray(input)) {
    list = input.map((t) => String(t));
  } else if (typeof input === "string") {
    list = input.split(/[,;]/);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = normalizeTag(raw);
    if (t.length < TAG_MIN) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= TAGS_MAX) break;
  }
  return out;
}

export function validateQuestionInput(opts: {
  title?: unknown;
  body?: unknown;
  tags?: unknown;
}): { ok: true; title: string; body: string; tags: string[] } | { ok: false; error: string } {
  const title = typeof opts.title === "string" ? opts.title.trim() : "";
  const body = typeof opts.body === "string" ? opts.body.trim() : "";
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
    return {
      ok: false,
      error: `Title must be ${TITLE_MIN}–${TITLE_MAX} characters`,
    };
  }
  if (body.length < BODY_MIN || body.length > BODY_MAX) {
    return {
      ok: false,
      error: `Body must be ${BODY_MIN}–${BODY_MAX} characters`,
    };
  }
  const tags = normalizeTags(opts.tags);
  if (tags.length === 0) {
    return { ok: false, error: "At least one tag is required" };
  }
  return { ok: true, title, body, tags };
}

export function validateAnswerBody(
  body: unknown,
): { ok: true; body: string } | { ok: false; error: string } {
  const text = typeof body === "string" ? body.trim() : "";
  if (text.length < ANSWER_MIN || text.length > ANSWER_MAX) {
    return {
      ok: false,
      error: `Answer must be ${ANSWER_MIN}–${ANSWER_MAX} characters`,
    };
  }
  return { ok: true, body: text };
}

/** Unique ledger keys — one active award per logical action. */
export function reputationKey(
  action: ForumRepAction,
  parts: {
    questionId: string;
    answerId?: string;
    actorId: string;
  },
): string {
  if (action === "question_upvote") {
    return `question_upvote:${parts.questionId}:${parts.actorId}`;
  }
  if (action === "answer_upvote") {
    return `answer_upvote:${parts.questionId}:${parts.answerId}:${parts.actorId}`;
  }
  // One acceptance award per question (moves with accepted answer)
  return `answer_accepted:${parts.questionId}`;
}

export function amountFor(action: ForumRepAction): number {
  if (action === "question_upvote") return FORUM_REPUTATION.QUESTION_UPVOTE;
  if (action === "answer_upvote") return FORUM_REPUTATION.ANSWER_UPVOTE;
  return FORUM_REPUTATION.ANSWER_ACCEPTED;
}

/**
 * Pure toggle helper for ObjectId vote arrays (string ids).
 * Returns next list + whether vote was added.
 */
export function toggleVoteIds(
  current: string[],
  voterId: string,
): { next: string[]; added: boolean } {
  const set = new Set(current.map(String));
  if (set.has(voterId)) {
    set.delete(voterId);
    return { next: Array.from(set), added: false };
  }
  set.add(voterId);
  return { next: Array.from(set), added: true };
}

export function isModerator(role: string | undefined): boolean {
  return role === "admin" || role === "faculty";
}
