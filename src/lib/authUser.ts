export type UserRole = "student" | "faculty" | "judge" | "admin";
export type AvailabilityStatus = "available" | "busy" | "away";

export interface AuthUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  avatar?: string;
  role: UserRole;
  branch?: string;
  department?: string;
  passout_year?: number;
  academicYear?: number;
  bio?: string;
  skills?: string[];
  interests?: string[];
  availability_status?: AvailabilityStatus;
  github_url?: string;
  linkedin_url?: string;
  website_url?: string;
  onboardingCompleted?: boolean;
  profileCompleted?: boolean;
}

export function normalizeUser(raw: unknown): AuthUser {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = String(r.id ?? r._id ?? "");
  const completed = Boolean(r.onboardingCompleted ?? r.profileCompleted);
  const role = (["student", "faculty", "judge", "admin"] as const).includes(
    r.role as UserRole,
  )
    ? (r.role as UserRole)
    : "student";

  return {
    ...(r as object),
    id,
    _id: id,
    name: String(r.name ?? ""),
    email: String(r.email ?? ""),
    avatar: typeof r.avatar === "string" ? r.avatar : "",
    role,
    branch: typeof r.branch === "string" ? r.branch : "",
    department: typeof r.department === "string" ? r.department : "",
    passout_year:
      typeof r.passout_year === "number"
        ? r.passout_year
        : Number(r.passout_year) || undefined,
    academicYear:
      typeof r.academicYear === "number" ? r.academicYear : undefined,
    bio: typeof r.bio === "string" ? r.bio : "",
    skills: Array.isArray(r.skills) ? (r.skills as string[]) : [],
    interests: Array.isArray(r.interests) ? (r.interests as string[]) : [],
    availability_status: (["available", "busy", "away"] as const).includes(
      r.availability_status as AvailabilityStatus,
    )
      ? (r.availability_status as AvailabilityStatus)
      : "available",
    github_url: typeof r.github_url === "string" ? r.github_url : "",
    linkedin_url: typeof r.linkedin_url === "string" ? r.linkedin_url : "",
    website_url: typeof r.website_url === "string" ? r.website_url : "",
    onboardingCompleted: completed,
    profileCompleted: completed,
  };
}

export function studentNeedsOnboarding(user: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role !== "student") return false;
  return !user.onboardingCompleted;
}
