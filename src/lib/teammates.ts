import { apiFetch, ApiError } from "./api";
import { fetchMyTeams, createTeamInvite, type CollabTeam } from "./teams";

export type AvailabilityStatus = "available" | "busy" | "away";

export interface EventEligibility {
  registeredForEvent: boolean;
  alreadyInTeamForEvent: boolean;
  availableToJoinTeam: boolean;
}

export interface RadarCoords {
  angle: number;
  ring: 0 | 1 | 2;
  radiusNorm: number;
}

export interface Collaborator {
  id: string;
  _id?: string;
  name: string;
  avatar?: string;
  branch?: string;
  department?: string;
  passout_year?: number;
  academicYear?: number;
  gender?: string;
  bio?: string;
  skills: string[];
  interests: string[];
  availability_status: AvailabilityStatus | string;
  points?: number;
  github_url?: string;
  linkedin_url?: string;
  website_url?: string;
  compatibilityScore: number;
  matchScore?: number;
  sharedSkills: string[];
  sharedInterests: string[];
  matchedRequiredSkills: string[];
  missingRequiredSkills: string[];
  reasons: string[];
  availability: string;
  radar?: RadarCoords;
  eventEligibility?: EventEligibility;
}

export interface DiscoveryFilters {
  q?: string;
  skills?: string[];
  interests?: string[];
  branch?: string;
  department?: string;
  academicYear?: number;
  year?: number;
  gender?: string;
  availability?: AvailabilityStatus | "";
  availability_status?: AvailabilityStatus | "";
  eventId?: string;
  teamId?: string;
  registeredOnly?: boolean;
  sort?: "compatibility" | "points" | "activity";
  page?: number;
  limit?: number;
}

export interface DiscoveryResponse {
  data: Collaborator[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    poolSize?: number;
    truncated?: boolean;
  };
  meta?: {
    sort?: string;
    teamId?: string | null;
    eventId?: string | null;
    requiredSkills?: string[];
    viewerId?: string;
  };
}

function buildQuery(filters: DiscoveryFilters): string {
  const qs = new URLSearchParams();
  if (filters.q) qs.set("q", filters.q);
  if (filters.skills?.length) qs.set("skills", filters.skills.join(","));
  if (filters.interests?.length) qs.set("interests", filters.interests.join(","));
  if (filters.branch && filters.branch !== "All") qs.set("branch", filters.branch);
  if (filters.department) qs.set("department", filters.department);
  if (filters.academicYear) qs.set("academicYear", String(filters.academicYear));
  if (filters.year) qs.set("year", String(filters.year));
  if (filters.gender && filters.gender !== "All") {
    qs.set("gender", filters.gender.toLowerCase());
  }
  const avail = filters.availability_status || filters.availability;
  if (avail) qs.set("availability_status", avail);
  if (filters.eventId) qs.set("eventId", filters.eventId);
  if (filters.teamId) qs.set("teamId", filters.teamId);
  if (filters.registeredOnly) qs.set("registeredOnly", "true");
  if (filters.sort) qs.set("sort", filters.sort);
  if (filters.page) qs.set("page", String(filters.page));
  if (filters.limit) qs.set("limit", String(filters.limit));
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export async function searchCollaborators(
  filters: DiscoveryFilters = {},
): Promise<DiscoveryResponse> {
  return apiFetch<DiscoveryResponse>(`/api/users/search${buildQuery(filters)}`);
}

export async function fetchPublicProfile(id: string): Promise<Collaborator> {
  const res = await apiFetch<{ data: Collaborator }>(`/api/users/${id}`);
  return res.data;
}

/** Teams the current user owns (created_by === me) and can invite from. */
export function ownedTeams(
  teams: CollabTeam[],
  userId: string,
  eventId?: string,
): CollabTeam[] {
  return teams.filter((t) => {
    const owner =
      typeof t.created_by === "object"
        ? String((t.created_by as { _id?: string })._id ?? "")
        : String(t.created_by ?? "");
    if (owner !== userId) return false;
    if (!eventId) return true;
    const tid =
      typeof t.eventId === "object"
        ? String((t.eventId as { _id?: string; id?: string }).id ?? (t.eventId as { _id?: string })._id ?? "")
        : String(t.eventId ?? "");
    return tid === eventId;
  });
}

export async function loadOwnedInviteTeams(
  userId: string,
  eventId?: string,
): Promise<CollabTeam[]> {
  const teams = await fetchMyTeams();
  return ownedTeams(teams, userId, eventId);
}

export { createTeamInvite, fetchMyTeams, ApiError };
export type { CollabTeam };
