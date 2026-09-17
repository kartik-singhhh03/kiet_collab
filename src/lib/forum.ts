import { apiFetch } from "./api";

export interface ForumAuthor {
  _id: string;
  name: string;
  avatar?: string;
  forumReputation?: number;
  department?: string;
  branch?: string;
}

export interface ForumAnswer {
  _id: string;
  id?: string;
  authorId: ForumAuthor | string;
  body: string;
  voteCount: number;
  currentUserHasUpvoted: boolean;
  isAccepted: boolean;
  authorReputation?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ForumQuestion {
  _id: string;
  id?: string;
  title: string;
  body: string;
  tags: string[];
  authorId: ForumAuthor | string;
  voteCount: number;
  currentUserHasUpvoted: boolean;
  answerCount: number;
  hasAcceptedAnswer: boolean;
  authorReputation?: number;
  currentUserCanAccept?: boolean;
  views: number;
  isClosed: boolean;
  answers?: ForumAnswer[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ForumListResponse {
  data: ForumQuestion[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    hasNext: boolean;
  };
}

export async function listForumQuestions(params: {
  page?: number;
  limit?: number;
  q?: string;
  tag?: string;
  sort?: string;
  answered?: string;
  status?: string;
}): Promise<ForumListResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.q) qs.set("q", params.q);
  if (params.tag) qs.set("tag", params.tag);
  if (params.sort) qs.set("sort", params.sort);
  if (params.answered) qs.set("answered", params.answered);
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs}` : "";
  return apiFetch<ForumListResponse>(`/api/forum${suffix}`);
}

export async function fetchForumQuestion(
  id: string,
): Promise<ForumQuestion> {
  const res = await apiFetch<{ data: ForumQuestion }>(`/api/forum/${id}`);
  return res.data;
}

export async function createForumQuestion(input: {
  title: string;
  body: string;
  tags: string[];
}): Promise<ForumQuestion> {
  const res = await apiFetch<{ data: ForumQuestion }>("/api/forum", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateForumQuestion(
  id: string,
  input: { title: string; body: string; tags: string[] },
): Promise<ForumQuestion> {
  const res = await apiFetch<{ data: ForumQuestion }>(`/api/forum/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function deleteForumQuestion(id: string): Promise<void> {
  await apiFetch(`/api/forum/${id}`, { method: "DELETE" });
}

export async function closeForumQuestion(id: string): Promise<void> {
  await apiFetch(`/api/forum/${id}/close`, { method: "PATCH" });
}

export async function reopenForumQuestion(id: string): Promise<void> {
  await apiFetch(`/api/forum/${id}/reopen`, { method: "PATCH" });
}

export async function upvoteForumQuestion(id: string): Promise<{
  voteCount: number;
  currentUserHasUpvoted: boolean;
}> {
  const res = await apiFetch<{
    data: { voteCount: number; currentUserHasUpvoted: boolean };
  }>(`/api/forum/${id}/upvote`, { method: "POST" });
  return res.data;
}

export async function addForumAnswer(
  questionId: string,
  body: string,
): Promise<ForumAnswer> {
  const res = await apiFetch<{ data: ForumAnswer }>(
    `/api/forum/${questionId}/answers`,
    { method: "POST", body: JSON.stringify({ body }) },
  );
  return res.data;
}

export async function updateForumAnswer(
  questionId: string,
  answerId: string,
  body: string,
): Promise<void> {
  await apiFetch(`/api/forum/${questionId}/answers/${answerId}`, {
    method: "PATCH",
    body: JSON.stringify({ body }),
  });
}

export async function deleteForumAnswer(
  questionId: string,
  answerId: string,
): Promise<void> {
  await apiFetch(`/api/forum/${questionId}/answers/${answerId}`, {
    method: "DELETE",
  });
}

export async function upvoteForumAnswer(
  questionId: string,
  answerId: string,
): Promise<{ voteCount: number; currentUserHasUpvoted: boolean }> {
  const res = await apiFetch<{
    data: { voteCount: number; currentUserHasUpvoted: boolean };
  }>(`/api/forum/${questionId}/answers/${answerId}/upvote`, {
    method: "POST",
  });
  return res.data;
}

export async function acceptForumAnswer(
  questionId: string,
  answerId: string,
): Promise<void> {
  await apiFetch(`/api/forum/${questionId}/answers/${answerId}/accept`, {
    method: "PATCH",
  });
}

export function authorName(a: ForumAuthor | string | undefined): string {
  if (!a) return "Unknown";
  if (typeof a === "string") return a;
  return a.name || "Unknown";
}

export function authorIdOf(a: ForumAuthor | string | undefined): string {
  if (!a) return "";
  if (typeof a === "string") return a;
  return String(a._id);
}

export function authorRep(a: ForumAuthor | string | undefined, fallback = 0): number {
  if (!a || typeof a === "string") return fallback;
  return Math.max(0, Number(a.forumReputation ?? fallback));
}
