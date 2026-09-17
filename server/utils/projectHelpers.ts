/**
 * Phase 7 project submission rules.
 *
 * Event date rule:
 *   registrationDeadline <= startDate < endDate
 *   submissionDeadline   >= startDate
 * If submissionDeadline is omitted, it defaults to endDate.
 * submissionDeadline may be after endDate (post-event submission window).
 *
 * One project per team per event.
 * Status machine: draft|rejected → submitted → approved|rejected
 * Clients cannot PATCH status.
 */

export const PROJECT_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const TITLE_MIN = 3;
export const TITLE_MAX = 150;
export const DESC_MAX = 5000;
export const DESC_MIN_SUBMIT = 20;
export const TECH_MAX = 20;
export const URL_MAX = 500;

export function isHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeTechStack(input: unknown): string[] {
  let list: string[] = [];
  if (Array.isArray(input)) list = input.map(String);
  else if (typeof input === "string") list = input.split(",");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const t = raw.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t.slice(0, 40));
    if (out.length >= TECH_MAX) break;
  }
  return out;
}

export function parseProjectFields(body: Record<string, unknown>): {
  title?: string;
  description?: string;
  techStack?: string[];
  repoUrl?: string;
  demoUrl?: string;
  docsUrl?: string;
  presentationUrl?: string;
} {
  const out: ReturnType<typeof parseProjectFields> = {};
  if (body.title !== undefined) out.title = String(body.title).trim();
  if (body.description !== undefined) out.description = String(body.description).trim();
  if (
    body.techStack !== undefined ||
    body["techStack[]"] !== undefined
  ) {
    out.techStack = normalizeTechStack(
      body.techStack ?? body["techStack[]"],
    );
  }
  if (body.repoUrl !== undefined) out.repoUrl = String(body.repoUrl).trim();
  if (body.demoUrl !== undefined) out.demoUrl = String(body.demoUrl).trim();
  if (body.docsUrl !== undefined) out.docsUrl = String(body.docsUrl).trim();
  if (body.presentationUrl !== undefined) {
    out.presentationUrl = String(body.presentationUrl).trim();
  }
  return out;
}

export function validateProjectFields(
  fields: {
    title?: string;
    description?: string;
    techStack?: string[];
    repoUrl?: string;
    demoUrl?: string;
    docsUrl?: string;
    presentationUrl?: string;
  },
  { requireTitle = true }: { requireTitle?: boolean } = {},
): string | null {
  if (requireTitle || fields.title !== undefined) {
    const title = fields.title ?? "";
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
      return `title must be ${TITLE_MIN}–${TITLE_MAX} characters`;
    }
  }
  if (fields.description !== undefined && fields.description.length > DESC_MAX) {
    return `description must be ${DESC_MAX} characters or fewer`;
  }
  for (const [key, val] of Object.entries({
    repoUrl: fields.repoUrl,
    demoUrl: fields.demoUrl,
    docsUrl: fields.docsUrl,
    presentationUrl: fields.presentationUrl,
  })) {
    if (val && (val.length > URL_MAX || !isHttpUrl(val))) {
      return `${key} must be a valid http(s) URL`;
    }
  }
  return null;
}

export type RequiredSubmitField =
  | "title"
  | "description"
  | "repoUrl"
  | "demoUrl"
  | "docsUrl"
  | "presentationUrl";

/**
 * Infer required submission fields from free-text event.submissionCriteria.
 * Always require title + description. Require repoUrl by default unless
 * criteria only mentions other artifacts.
 */
export function requiredSubmitFields(
  criteria: string,
): RequiredSubmitField[] {
  const text = (criteria || "").toLowerCase();
  const req = new Set<RequiredSubmitField>(["title", "description"]);
  const mentionsRepo = /github|git\s*hub|repositor|repo\b/.test(text);
  const mentionsDemo = /\bdemo\b|live\s*(url|link|site)|deploy/.test(text);
  const mentionsDocs = /document|readme|\bdocs\b/.test(text);
  const mentionsPres = /present|slides|ppt/.test(text);
  if (mentionsRepo) req.add("repoUrl");
  if (mentionsDemo) req.add("demoUrl");
  if (mentionsDocs) req.add("docsUrl");
  if (mentionsPres) req.add("presentationUrl");
  if (!mentionsRepo && !mentionsDemo && !mentionsDocs && !mentionsPres) {
    req.add("repoUrl");
  }
  return Array.from(req);
}

export function validateSubmissionPayload(
  project: {
    title: string;
    description: string;
    repoUrl?: string;
    demoUrl?: string;
    docsUrl?: string;
    presentationUrl?: string;
  },
  criteria: string,
): string | null {
  const req = requiredSubmitFields(criteria);
  if (req.includes("title") && (!project.title || project.title.length < TITLE_MIN)) {
    return "title is required to submit";
  }
  if (
    req.includes("description") &&
    (!project.description || project.description.length < DESC_MIN_SUBMIT)
  ) {
    return `description must be at least ${DESC_MIN_SUBMIT} characters to submit`;
  }
  if (req.includes("repoUrl") && !project.repoUrl) {
    return "repository URL is required for this event";
  }
  if (req.includes("demoUrl") && !project.demoUrl) {
    return "live demo URL is required for this event";
  }
  if (req.includes("docsUrl") && !project.docsUrl) {
    return "documentation URL is required for this event";
  }
  if (req.includes("presentationUrl") && !project.presentationUrl) {
    return "presentation URL is required for this event";
  }
  const urls = [
    project.repoUrl,
    project.demoUrl,
    project.docsUrl,
    project.presentationUrl,
  ];
  for (const u of urls) {
    if (u && !isHttpUrl(u)) return "all links must be valid http(s) URLs";
  }
  return null;
}

export function effectiveSubmissionDeadline(
  event: { submissionDeadline?: Date | null; endDate: Date },
): Date {
  if (event.submissionDeadline) return new Date(event.submissionDeadline);
  return new Date(event.endDate);
}

export function canSubmitForEvent(
  event: {
    status: string;
    isPublished?: boolean;
    startDate: Date;
    endDate: Date;
    submissionDeadline?: Date | null;
  },
  now: Date = new Date(),
): { ok: true } | { ok: false; message: string } {
  if (event.status === "cancelled") {
    return { ok: false, message: "Event is cancelled" };
  }
  const deadline = effectiveSubmissionDeadline(event);
  if (now.getTime() > deadline.getTime()) {
    return { ok: false, message: "Submission deadline has passed" };
  }
  return { ok: true };
}

export function canEditProjectContent(
  status: ProjectStatus,
  event: {
    status: string;
    endDate: Date;
    submissionDeadline?: Date | null;
  },
  now: Date = new Date(),
): { ok: true } | { ok: false; message: string } {
  if (status === "submitted") {
    return { ok: false, message: "Submitted projects are locked until review" };
  }
  if (status === "approved") {
    return { ok: false, message: "Approved projects cannot be edited" };
  }
  // draft / rejected: block edits after deadline so they cannot bypass submit
  const deadline = effectiveSubmissionDeadline(event);
  if (now.getTime() > deadline.getTime()) {
    return { ok: false, message: "Submission deadline has passed" };
  }
  return { ok: true };
}

export function canTransition(
  from: ProjectStatus,
  to: ProjectStatus,
): boolean {
  if (from === "draft" && to === "submitted") return true;
  if (from === "rejected" && to === "submitted") return true;
  if (from === "submitted" && to === "approved") return true;
  if (from === "submitted" && to === "rejected") return true;
  return false;
}

export function isTeamMember(
  members: unknown[] | undefined,
  userId: string,
): boolean {
  return (members ?? []).some((m) => {
    if (m && typeof m === "object" && "_id" in (m as object)) {
      return String((m as { _id: unknown })._id) === userId;
    }
    return String(m) === userId;
  });
}

export function canReviewProject(opts: {
  reviewerId: string;
  reviewerRole: string;
  ownerId: string;
  organizerId: string;
}): { ok: true } | { ok: false; message: string; status: number } {
  if (opts.reviewerId === opts.ownerId) {
    return {
      ok: false,
      message: "Cannot review your own project",
      status: 403,
    };
  }
  if (opts.reviewerRole === "admin") return { ok: true };
  if (opts.reviewerRole === "faculty") return { ok: true };
  if (opts.reviewerId === opts.organizerId) return { ok: true };
  return { ok: false, message: "Forbidden: not an authorized reviewer", status: 403 };
}

export function toggleLikeIds(
  current: string[],
  userId: string,
): { next: string[]; liked: boolean } {
  const set = new Set(current.map(String));
  if (set.has(userId)) {
    set.delete(userId);
    return { next: Array.from(set), liked: false };
  }
  set.add(userId);
  return { next: Array.from(set), liked: true };
}

export function validateSubmissionDeadlineField(
  start: Date | undefined,
  end: Date | undefined,
  submissionDeadline: Date | undefined,
): string | null {
  if (!submissionDeadline) return null;
  if (start && submissionDeadline.getTime() < start.getTime()) {
    return "submissionDeadline must be on or after startDate";
  }
  if (end && Number.isNaN(end.getTime())) return "endDate is invalid";
  return null;
}
