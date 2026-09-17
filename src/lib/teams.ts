import { apiFetch } from "./api";

export interface TeamMember {
  _id: string;
  id?: string;
  name: string;
  avatar?: string;
  gender?: string;
  branch?: string;
  department?: string;
  skills?: string[];
}

export interface TeamEventRef {
  _id?: string;
  id?: string;
  title?: string;
  status?: string;
  isPublished?: boolean;
  minTeamSize?: number;
  maxTeamSize?: number;
}

export interface CollabTeam {
  _id: string;
  id?: string;
  team_name: string;
  hackathon_name?: string;
  eventId: string | TeamEventRef;
  created_by: TeamMember | string;
  members: TeamMember[];
  required_skills: string[];
  required_female_members: number;
  max_team_size: number;
  memberCount?: number;
  slotsRemaining?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CollabInvite {
  _id: string;
  fromUserId: TeamMember | string;
  toUserId: TeamMember | string;
  eventId: TeamEventRef | string;
  teamId: { _id?: string; team_name?: string; max_team_size?: number } | string;
  message?: string;
  status: "pending" | "accepted" | "declined";
  createdAt?: string;
}

export function teamEventId(team: CollabTeam): string {
  if (!team.eventId) return "";
  if (typeof team.eventId === "string") return team.eventId;
  return String(team.eventId.id ?? team.eventId._id ?? "");
}

export function teamEventTitle(team: CollabTeam): string {
  if (team.eventId && typeof team.eventId === "object") {
    return team.eventId.title || team.hackathon_name || "Event";
  }
  return team.hackathon_name || "Event";
}

export async function fetchMyTeams(): Promise<CollabTeam[]> {
  const res = await apiFetch<{ data: CollabTeam[] }>("/api/teams/user/my-teams");
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchTeamsForEvent(
  eventId: string,
  opts?: { available?: boolean; page?: number; limit?: number },
): Promise<{
  data: CollabTeam[];
  meta?: { eventId: string; eventTitle: string; viewerRegistered: boolean };
  pagination?: { page: number; limit: number; total: number; pages: number };
}> {
  const q = new URLSearchParams();
  if (opts?.available) q.set("available", "true");
  if (opts?.page) q.set("page", String(opts.page));
  if (opts?.limit) q.set("limit", String(opts.limit));
  const suffix = q.toString() ? `?${q}` : "";
  return apiFetch(`/api/teams/event/${eventId}${suffix}`);
}

export async function createTeam(body: {
  team_name: string;
  eventId: string;
  max_team_size: number;
  required_female_members?: number;
  required_skills?: string[];
}): Promise<CollabTeam> {
  const res = await apiFetch<{ data: CollabTeam }>("/api/teams/create", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return res.data;
}

export async function joinTeam(teamId: string): Promise<CollabTeam> {
  const res = await apiFetch<{ data: CollabTeam }>(`/api/teams/join/${teamId}`, {
    method: "POST",
  });
  return res.data;
}

export async function leaveTeam(teamId: string): Promise<CollabTeam | null> {
  const res = await apiFetch<{ data: CollabTeam | null }>(
    `/api/teams/leave/${teamId}`,
    { method: "DELETE" },
  );
  return res.data ?? null;
}

export async function deleteTeam(teamId: string): Promise<void> {
  await apiFetch(`/api/teams/${teamId}`, { method: "DELETE" });
}

export async function removeTeamMember(
  teamId: string,
  userId: string,
): Promise<CollabTeam> {
  const res = await apiFetch<{ data: CollabTeam }>(
    `/api/teams/remove/${teamId}/${userId}`,
    { method: "DELETE" },
  );
  return res.data;
}

export async function createTeamInvite(body: {
  toUserId: string;
  teamId: string;
  message?: string;
}): Promise<CollabInvite> {
  const res = await apiFetch<{ data: CollabInvite }>("/api/invites", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return res.data;
}

export async function acceptInvite(id: string): Promise<{
  invite: CollabInvite;
  team: CollabTeam;
}> {
  const res = await apiFetch<{ data: { invite: CollabInvite; team: CollabTeam } }>(
    `/api/invites/${id}/accept`,
    { method: "PATCH" },
  );
  return res.data;
}

export async function declineInvite(id: string): Promise<CollabInvite> {
  const res = await apiFetch<{ data: CollabInvite }>(
    `/api/invites/${id}/decline`,
    { method: "PATCH" },
  );
  return res.data;
}

export async function fetchReceivedInvites(
  status = "pending",
): Promise<CollabInvite[]> {
  const res = await apiFetch<{ data: CollabInvite[] }>(
    `/api/invites/received?status=${encodeURIComponent(status)}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}
