import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  Camera,
  Check,
  Github,
  Globe,
  Linkedin,
  Loader2,
  Rocket,
  X,
} from "lucide-react";
import { apiFetch, resolveAssetUrl } from "../lib/api";
import type { AuthUser, AvailabilityStatus } from "../lib/authUser";
import { normalizeUser } from "../lib/authUser";

const B = {
  bg: "#F3F3F3",
  dark: "#28292C",
  muted: "#96979A",
  card: "#FFFFFF",
  border: "rgba(40,41,44,0.09)",
  err: "#E53E3E",
  errBg: "rgba(229,62,62,0.05)",
  errBr: "rgba(229,62,62,0.2)",
  green: "#38A169",
} as const;

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

const BRANCH_OPTIONS = [
  "CSE",
  "CS",
  "CSIT",
  "CSE-AI",
  "CSE(AI)",
  "CSE-DS",
  "CSE(AIML)",
  "IT",
  "ECE",
  "EEE",
  "ME",
  "CE",
  "MBA",
  "MCA",
  "Other",
];

const AVAILABILITY: { value: AvailabilityStatus; label: string; hint: string }[] =
  [
    { value: "available", label: "Available", hint: "Open to teams" },
    { value: "busy", label: "Busy", hint: "Limited bandwidth" },
    { value: "away", label: "Away", hint: "Not looking right now" },
  ];

const SKILL_SUGGESTIONS = [
  "React",
  "TypeScript",
  "Python",
  "Node.js",
  "Java",
  "Machine Learning",
  "MongoDB",
];

function academicYear(passoutYear: number): number {
  const now = new Date();
  const sessionStart =
    now.getMonth() + 1 >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return 5 - (passoutYear - sessionStart);
}

const ORD = ["", "1st", "2nd", "3rd", "4th"] as const;
const CAL = new Date().getFullYear();
const PASSOUT_YEAR_OPTIONS = Array.from({ length: 4 }, (_, i) => CAL + i);

interface OnboardingPageProps {
  user: AuthUser;
  onComplete: (user: AuthUser) => void;
  onLogout: () => void;
}

export default function OnboardingPage({
  user,
  onComplete,
  onLogout,
}: OnboardingPageProps) {
  const [name, setName] = useState(user.name ?? "");
  const [branch, setBranch] = useState(
    user.branch && BRANCH_OPTIONS.includes(user.branch) ? user.branch : "CSE",
  );
  const [department, setDepartment] = useState(
    user.department || user.branch || "",
  );
  const [passoutYear, setPassoutYear] = useState(
    user.passout_year && PASSOUT_YEAR_OPTIONS.includes(user.passout_year)
      ? user.passout_year
      : CAL + 1,
  );
  const [bio, setBio] = useState(user.bio ?? "");
  const [skills, setSkills] = useState<string[]>(user.skills ?? []);
  const [interests, setInterests] = useState<string[]>(user.interests ?? []);
  const [availability, setAvailability] = useState<AvailabilityStatus>(
    user.availability_status ?? "available",
  );
  const [github, setGithub] = useState(user.github_url ?? "");
  const [linkedin, setLinkedin] = useState(user.linkedin_url ?? "");
  const [website, setWebsite] = useState(user.website_url ?? "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState(
    resolveAssetUrl(user.avatar),
  );
  const [skillInput, setSkillInput] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (avatarPreview.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  const addSkill = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || skills.includes(trimmed) || skills.length >= 20) return;
    setSkills((p) => [...p, trimmed]);
    setSkillInput("");
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Name is required";
    if (!branch) e.branch = "Branch is required";
    if (!passoutYear) e.passout_year = "Passout year is required";
    if (!bio.trim() && skills.length === 0) {
      e.bio = "Add a short bio or at least one skill";
    }
    if (bio.length > 1000) e.bio = "Bio must be 1000 characters or fewer";
    if (website.trim() && !/^https?:\/\//i.test(website.trim())) {
      e.website = "Website must start with http:// or https://";
    }
    if (avatarFile && avatarFile.size > 2 * 1024 * 1024) {
      e.avatar = "Avatar must be 2MB or smaller";
    }
    return e;
  };

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setFieldErrors(e);
    if (Object.keys(e).length) return;
    setLoading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("name", name.trim());
      form.append("branch", branch);
      form.append("department", department.trim());
      form.append("passout_year", String(passoutYear));
      form.append("bio", bio.trim());
      form.append("availability_status", availability);
      form.append("github_url", github.trim());
      form.append("linkedin_url", linkedin.trim());
      form.append("website_url", website.trim());
      skills.forEach((s) => form.append("skills[]", s));
      interests.forEach((i) => form.append("interests[]", i));
      if (avatarFile) form.append("avatar", avatarFile);

      const res = await apiFetch<{ data?: unknown; user?: unknown }>(
        "/api/users/me/onboarding",
        { method: "POST", body: form },
      );
      const next = normalizeUser(res.data ?? res.user);
      onComplete(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setLoading(false);
    }
  };

  const ay = academicYear(passoutYear);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: B.bg,
        fontFamily: FONT,
        padding: "2rem 1rem 4rem",
      }}
    >
      <div style={{ maxWidth: 640, margin: "0 auto" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "1.75rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: B.dark,
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Rocket size={18} />
            </div>
            <span style={{ fontWeight: 800, color: B.dark }}>KIET Collab</span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            style={{
              background: "none",
              border: "none",
              color: B.muted,
              cursor: "pointer",
              fontWeight: 600,
              fontFamily: FONT,
            }}
          >
            Sign out
          </button>
        </div>

        <h1
          style={{
            fontSize: "1.7rem",
            fontWeight: 800,
            letterSpacing: "-0.04em",
            color: B.dark,
            margin: "0 0 0.35rem",
          }}
        >
          Complete your profile
        </h1>
        <p style={{ color: B.muted, margin: "0 0 1.75rem", fontSize: "0.9rem" }}>
          One-time setup so teammates can find you. You can edit this later.
        </p>

        <form
          onSubmit={handleSubmit}
          style={{
            background: B.card,
            border: `1px solid ${B.border}`,
            borderRadius: "1.5rem",
            padding: "2rem",
            display: "flex",
            flexDirection: "column",
            gap: "1.15rem",
          }}
        >
          <div style={{ display: "flex", gap: "1.25rem", flexWrap: "wrap" }}>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setAvatarFile(file);
                setAvatarPreview(URL.createObjectURL(file));
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              style={{
                width: 88,
                height: 88,
                borderRadius: "50%",
                border: "none",
                background: avatarPreview ? "transparent" : B.dark,
                color: "#fff",
                cursor: "pointer",
                overflow: "hidden",
                position: "relative",
              }}
            >
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt={name}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <Camera size={22} />
              )}
            </button>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label style={labelStyle}>Full name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={inputStyle(!!fieldErrors.name)}
              />
              {fieldErrors.name && (
                <p style={errStyle}>{fieldErrors.name}</p>
              )}
              <p style={{ fontSize: "0.78rem", color: B.muted, marginTop: 6 }}>
                {user.email}
              </p>
              {fieldErrors.avatar && (
                <p style={errStyle}>{fieldErrors.avatar}</p>
              )}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "0.85rem",
            }}
          >
            <div>
              <label style={labelStyle}>Branch *</label>
              <select
                value={branch}
                onChange={(e) => {
                  setBranch(e.target.value);
                  if (!department) setDepartment(e.target.value);
                }}
                style={inputStyle(false)}
              >
                {BRANCH_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={labelStyle}>Passout year *</label>
              <select
                value={passoutYear}
                onChange={(e) => setPassoutYear(Number(e.target.value))}
                style={inputStyle(false)}
              >
                {PASSOUT_YEAR_OPTIONS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                    {ay >= 1 && ay <= 4 && yr === passoutYear
                      ? ` — ${ORD[academicYear(yr)]} Year`
                      : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label style={labelStyle}>Department</label>
            <input
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g. Computer Science"
              style={inputStyle(false)}
            />
          </div>

          <div>
            <label style={labelStyle}>Availability</label>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              {AVAILABILITY.map((opt) => {
                const active = availability === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setAvailability(opt.value)}
                    style={{
                      padding: "0.5rem 0.9rem",
                      borderRadius: 999,
                      border: `1.5px solid ${active ? B.dark : B.border}`,
                      background: active ? B.dark : "transparent",
                      color: active ? "#fff" : B.dark,
                      cursor: "pointer",
                      fontWeight: 700,
                      fontSize: "0.8rem",
                      fontFamily: FONT,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label style={labelStyle}>Bio</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A short intro — who you are and what you like to build."
              rows={4}
              style={{ ...inputStyle(!!fieldErrors.bio), resize: "vertical" }}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: 4,
              }}
            >
              {fieldErrors.bio ? (
                <p style={errStyle}>{fieldErrors.bio}</p>
              ) : (
                <span />
              )}
              <span style={{ fontSize: "0.72rem", color: B.muted }}>
                {bio.length}/1000
              </span>
            </div>
          </div>

          <div>
            <label style={labelStyle}>Skills</label>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 8,
              }}
            >
              {skills.map((s) => (
                <span
                  key={s}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    background: "rgba(40,41,44,0.08)",
                    borderRadius: 999,
                    padding: "0.25rem 0.7rem",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                  }}
                >
                  {s}
                  <button
                    type="button"
                    onClick={() => setSkills(skills.filter((x) => x !== s))}
                    style={{
                      border: "none",
                      background: "none",
                      cursor: "pointer",
                      padding: 0,
                      display: "flex",
                    }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
            <input
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  addSkill(skillInput);
                }
              }}
              placeholder="Type a skill and press Enter"
              style={inputStyle(false)}
              list="onb-skills"
            />
            <datalist id="onb-skills">
              {SKILL_SUGGESTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div>
            <label style={labelStyle}>Interests (optional)</label>
            <input
              value={interests.join(", ")}
              onChange={(e) =>
                setInterests(
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                )
              }
              placeholder="Hackathons, AI/ML, Open Source"
              style={inputStyle(false)}
            />
          </div>

          <div>
            <label style={labelStyle}>
              <Github size={12} /> GitHub
            </label>
            <input
              value={github}
              onChange={(e) => setGithub(e.target.value)}
              placeholder="username or https://github.com/username"
              style={inputStyle(false)}
            />
          </div>
          <div>
            <label style={labelStyle}>
              <Linkedin size={12} /> LinkedIn
            </label>
            <input
              value={linkedin}
              onChange={(e) => setLinkedin(e.target.value)}
              placeholder="username or profile URL"
              style={inputStyle(false)}
            />
          </div>
          <div>
            <label style={labelStyle}>
              <Globe size={12} /> Website
            </label>
            <input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://yoursite.com"
              style={inputStyle(!!fieldErrors.website)}
            />
            {fieldErrors.website && (
              <p style={errStyle}>{fieldErrors.website}</p>
            )}
          </div>

          {error && (
            <div
              style={{
                padding: "0.8rem 1rem",
                background: B.errBg,
                border: `1px solid ${B.errBr}`,
                borderRadius: "0.75rem",
                color: B.err,
                fontSize: "0.83rem",
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              padding: "0.85rem",
              background: B.dark,
              color: "#fff",
              border: "none",
              borderRadius: 999,
              fontWeight: 700,
              fontSize: "0.95rem",
              fontFamily: FONT,
              cursor: loading ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            {loading ? (
              <>
                <Loader2
                  size={16}
                  style={{ animation: "spin 0.8s linear infinite" }}
                />
                Saving…
              </>
            ) : (
              <>
                <Check size={16} /> Continue to dashboard
              </>
            )}
          </button>
        </form>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

const labelStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: "0.75rem",
  fontWeight: 700,
  color: "#96979A",
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  marginBottom: 6,
};

function inputStyle(error: boolean): CSSProperties {
  return {
    width: "100%",
    border: `1.5px solid ${error ? "#E53E3E" : "rgba(40,41,44,0.09)"}`,
    borderRadius: "0.75rem",
    padding: "0.72rem 1rem",
    fontSize: "0.875rem",
    fontFamily: FONT,
    color: "#28292C",
    background: error ? "rgba(229,62,62,0.05)" : "rgba(40,41,44,0.02)",
    outline: "none",
    boxSizing: "border-box",
  };
}

const errStyle: CSSProperties = {
  margin: "4px 0 0",
  fontSize: "0.75rem",
  color: "#E53E3E",
};
