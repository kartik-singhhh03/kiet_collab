/**
 * Collaborator compatibility matching (Phase 4).
 *
 * Score formula (0–100, deterministic):
 *
 *   skillScore     = |sharedSkills| / max(|viewerSkills|, |candidateSkills|, 1)   → 0..1
 *   interestScore  = |sharedInterests| / max(|viewerInterests|, |candidateInterests|, 1) → 0..1
 *   availability   = available: 1.0 | busy: 0.45 | away: 0.15 | other: 0.3
 *   requiredScore  = |matchedRequired| / |team.required_skills|   (1.0 if no required skills)
 *
 * Weighted blend:
 *   With team required skills:
 *     0.35 * skill + 0.20 * interest + 0.15 * availability + 0.30 * required
 *   Without team context:
 *     0.45 * skill + 0.30 * interest + 0.25 * availability
 *
 * Edge cases (no skills on either side): skillScore = 0.5 (neutral, not penalising empty profiles).
 * Same for interests.
 */

export type AvailabilityStatus = "available" | "busy" | "away" | string;

export interface MatchProfile {
  skills?: string[];
  interests?: string[];
  availability_status?: AvailabilityStatus;
}

export interface MatchExplanation {
  compatibilityScore: number;
  sharedSkills: string[];
  sharedInterests: string[];
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  availability: string;
  reasons: string[];
}

/** Lowercase trim + dedupe while preserving first display form. */
export function normalizeTags(tags: string[] | undefined | null): {
  set: Set<string>;
  display: Map<string, string>;
} {
  const set = new Set<string>();
  const display = new Map<string, string>();
  for (const raw of tags ?? []) {
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!set.has(key)) {
      set.add(key);
      display.set(key, trimmed);
    }
  }
  return { set, display };
}

export function intersectionDisplay(
  a: string[] | undefined,
  b: string[] | undefined,
): string[] {
  const left = normalizeTags(a);
  const right = normalizeTags(b);
  const out: string[] = [];
  for (const key of left.set) {
    if (right.set.has(key)) {
      out.push(left.display.get(key) ?? key);
    }
  }
  return out;
}

function jaccardLike(
  a: string[] | undefined,
  b: string[] | undefined,
): { score: number; shared: string[] } {
  const left = normalizeTags(a);
  const right = normalizeTags(b);
  const shared: string[] = [];
  for (const key of left.set) {
    if (right.set.has(key)) shared.push(left.display.get(key) ?? key);
  }
  if (left.set.size === 0 && right.set.size === 0) {
    return { score: 0.5, shared };
  }
  const denom = Math.max(left.set.size, right.set.size, 1);
  return { score: shared.length / denom, shared };
}

export function availabilityWeight(status?: AvailabilityStatus): number {
  switch (status) {
    case "available":
      return 1;
    case "busy":
      return 0.45;
    case "away":
      return 0.15;
    default:
      return 0.3;
  }
}

export function requiredSkillsMatch(
  candidateSkills: string[] | undefined,
  required: string[] | undefined,
): { score: number; matched: string[]; missing: string[] } {
  const req = normalizeTags(required);
  if (req.set.size === 0) {
    return { score: 1, matched: [], missing: [] };
  }
  const have = normalizeTags(candidateSkills);
  const matched: string[] = [];
  const missing: string[] = [];
  for (const key of req.set) {
    const label = req.display.get(key) ?? key;
    if (have.set.has(key)) matched.push(label);
    else missing.push(label);
  }
  return { score: matched.length / req.set.size, matched, missing };
}

function clampScore(n: number): number {
  if (!Number.isFinite(n) || Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function computeCompatibility(
  viewer: MatchProfile,
  candidate: MatchProfile,
  opts?: { requiredSkills?: string[] },
): MatchExplanation {
  const skills = jaccardLike(viewer.skills, candidate.skills);
  const interests = jaccardLike(viewer.interests, candidate.interests);
  const avail = availabilityWeight(candidate.availability_status);
  const required = requiredSkillsMatch(
    candidate.skills,
    opts?.requiredSkills,
  );

  const hasRequired =
    Array.isArray(opts?.requiredSkills) &&
    opts!.requiredSkills!.some((s) => String(s).trim());

  const raw = hasRequired
    ? 100 *
        (0.35 * skills.score +
          0.2 * interests.score +
          0.15 * avail +
          0.3 * required.score)
    : 100 *
        (0.45 * skills.score + 0.3 * interests.score + 0.25 * avail);

  const reasons: string[] = [];
  if (skills.shared.length >= 3) reasons.push("Strong skill overlap");
  else if (skills.shared.length === 2) reasons.push("2 shared skills");
  else if (skills.shared.length === 1) reasons.push(`Shares ${skills.shared[0]}`);

  if (interests.shared.length >= 2) {
    reasons.push(`${interests.shared.length} shared interests`);
  } else if (interests.shared.length === 1) {
    reasons.push(`Both interested in ${interests.shared[0]}`);
  }

  if (hasRequired) {
    if (required.matched.length > 0) {
      reasons.push(
        `Matches ${required.matched.length}/${normalizeTags(opts?.requiredSkills).set.size} required skills`,
      );
    } else {
      reasons.push("Does not cover team required skills");
    }
  }

  if (candidate.availability_status === "available") {
    reasons.push("Available for collaboration");
  } else if (candidate.availability_status === "busy") {
    reasons.push("Currently busy");
  } else if (candidate.availability_status === "away") {
    reasons.push("Marked away");
  }

  if (!reasons.length) reasons.push("Limited profile overlap");

  return {
    compatibilityScore: clampScore(raw),
    sharedSkills: skills.shared,
    sharedInterests: interests.shared,
    matchedRequiredSkills: required.matched,
    missingRequiredSkills: required.missing,
    availability: String(candidate.availability_status ?? "available"),
    reasons,
  };
}

/**
 * Deterministic radar polar coordinates from user id + score.
 *
 * distance: inverse of compatibility (score 100 → near center, 0 → outer rim)
 * angle: stable hash of userId (degrees 0..359)
 * ring: 0 close (score≥70), 1 mid (≥40), 2 far
 *
 * Overlap avoidance: when multiple candidates share a score band,
 * callers should pass `indexInBand` to apply a deterministic angular offset.
 */
export function radarCoordinates(
  userId: string,
  compatibilityScore: number,
  indexInBand = 0,
): { angle: number; ring: 0 | 1 | 2; radiusNorm: number } {
  const score = clampScore(compatibilityScore);
  let hash = 2166136261;
  const s = String(userId);
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const baseAngle = Math.abs(hash) % 360;
  // Deterministic spacing within same ring (±7° steps from hash parity)
  const offset = ((indexInBand % 12) - 6) * 7 + ((hash >>> 8) % 5);
  const angle = (baseAngle + offset + 360) % 360;

  const ring: 0 | 1 | 2 = score >= 70 ? 0 : score >= 40 ? 1 : 2;
  // 0.18 (close) … 0.95 (far)
  const radiusNorm = 0.18 + (1 - score / 100) * 0.77;

  return { angle, ring, radiusNorm };
}
