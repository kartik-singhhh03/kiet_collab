import React, { useState, useRef, useEffect } from "react";
import {
  Camera,
  Github,
  Linkedin,
  Globe,
  X,
  Check,
  Edit3,
  MapPin,
  BookOpen,
  Briefcase,
  ChevronDown,
  Save,
  Loader2,
} from "lucide-react";
import { API_BASE, apiFetch, apiErrorMessage, resolveAssetUrl } from "../lib/api";
import { normalizeUser, type AuthUser, type AvailabilityStatus } from "../lib/authUser";

const TOKEN_KEY = "kiet_token";
const API = API_BASE;

/* ═══════════════════════════════════════════════════
   BRAND (mirrors StudentDashboard.tsx)
═══════════════════════════════════════════════════ */
const B = {
  bg: "#F3F3F3",
  card: "#FFFFFF",
  dark: "#28292C",
  muted: "#96979A",
  border: "rgba(40,41,44,0.07)",
  active: "rgba(40,41,44,0.06)",
  shadow: "0 2px 12px rgba(40,41,44,0.06)",
  tag: "rgba(40,41,44,0.08)",
  green: "#38A169",
  err: "#E53E3E",
} as const;

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

const CSS = `
.pp-fadein { animation: ppFadeIn 0.42s cubic-bezier(.4,0,.2,1) both; }
@keyframes ppFadeIn {
  from { opacity:0; transform:translateY(16px); }
  to   { opacity:1; transform:translateY(0); }
}
.pp-card-lift {
  transition: box-shadow 0.22s ease, border-color 0.22s ease;
}
.pp-card-lift:hover {
  box-shadow: 0 10px 32px rgba(40,41,44,0.10) !important;
}
.pp-tag { display:inline-flex; align-items:center; gap:0.35rem;
  padding:0.28rem 0.7rem 0.28rem 0.85rem; border-radius:999px;
  background:rgba(40,41,44,0.08); color:#28292C;
  font-size:0.78rem; font-weight:600; font-family:Inter,sans-serif;
  transition: background 0.15s;
}
.pp-tag:hover { background:rgba(40,41,44,0.13); }
.pp-tag-del { background:none; border:none; cursor:pointer; 
  color:#96979A; display:flex; align-items:center; padding:0;
  transition:color 0.15s; }
.pp-tag-del:hover { color:#28292C; }
.pp-input:focus { outline:none; }
.pp-toggle-knob { transition: transform 0.22s cubic-bezier(.4,0,.2,1); }
.pp-textarea { resize:vertical; min-height:96px; }
.pp-field:focus-within label { color:#28292C; }
`;

function StyleInject() {
  useEffect(() => {
    if (document.getElementById("pp-style")) return;
    const el = document.createElement("style");
    el.id = "pp-style";
    el.textContent = CSS;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  return null;
}

/* ═══════════════════════════════════════════════════
   TYPES
═══════════════════════════════════════════════════ */
export type ProfileUser = AuthUser;

interface ProfileData {
  name: string;
  bio: string;
  skills: string[];
  interests: string[];
  github: string;
  linkedin: string;
  website: string;
  availability: AvailabilityStatus;
  department: string;
}

/* ═══════════════════════════════════════════════════
   SECTION WRAPPER
═══════════════════════════════════════════════════ */
function Section({
  title,
  subtitle,
  children,
  delay = 0,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  delay?: number;
}) {
  return (
    <div
      className="pp-card-lift pp-fadein"
      style={{
        background: B.card,
        borderRadius: "1.25rem",
        border: `1px solid ${B.border}`,
        boxShadow: B.shadow,
        padding: "1.75rem 2rem",
        animationDelay: `${delay}ms`,
      }}
    >
      <div style={{ marginBottom: subtitle ? "0.3rem" : "1.5rem" }}>
        <h2
          style={{
            fontSize: "0.97rem",
            fontWeight: 800,
            color: B.dark,
            letterSpacing: "-0.02em",
            fontFamily: FONT,
          }}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            style={{
              fontSize: "0.78rem",
              color: B.muted,
              fontFamily: FONT,
              marginTop: "0.2rem",
              marginBottom: "1.5rem",
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   FORM FIELD
═══════════════════════════════════════════════════ */
interface FieldProps {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}
function FormField({ label, icon, children }: FieldProps) {
  return (
    <div
      className="pp-field"
      style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}
    >
      <label
        style={{
          fontSize: "0.75rem",
          fontWeight: 700,
          color: B.muted,
          letterSpacing: "0.02em",
          display: "flex",
          alignItems: "center",
          gap: "0.35rem",
          fontFamily: FONT,
          transition: "color 0.15s",
          textTransform: "uppercase",
        }}
      >
        {icon && <span style={{ display: "flex", opacity: 0.7 }}>{icon}</span>}
        {label}
      </label>
      {children}
    </div>
  );
}

function StyledInput({
  value,
  onChange,
  placeholder,
  type = "text",
  prefix,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  prefix?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        background: focused ? B.card : "rgba(40,41,44,0.02)",
        border: `1.5px solid ${focused ? B.dark : B.border}`,
        borderRadius: "0.75rem",
        overflow: "hidden",
        transition: "border-color 0.2s, background 0.2s, box-shadow 0.2s",
        boxShadow: focused ? "0 0 0 3px rgba(40,41,44,0.05)" : "none",
      }}
    >
      {prefix && (
        <span
          style={{
            padding: "0 0.6rem 0 0.9rem",
            fontSize: "0.83rem",
            color: B.muted,
            fontFamily: FONT,
            userSelect: "none",
            flexShrink: 0,
          }}
        >
          {prefix}
        </span>
      )}
      <input
        type={type}
        value={value}
        className="pp-input"
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          border: "none",
          outline: "none",
          background: "transparent",
          padding: prefix ? "0.72rem 0.9rem 0.72rem 0" : "0.72rem 1rem",
          fontSize: "0.875rem",
          color: B.dark,
          fontFamily: FONT,
        }}
      />
    </div>
  );
}

function StyledTextarea({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="pp-input pp-textarea"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        width: "100%",
        fontFamily: FONT,
        background: focused ? B.card : "rgba(40,41,44,0.02)",
        border: `1.5px solid ${focused ? B.dark : B.border}`,
        borderRadius: "0.75rem",
        padding: "0.8rem 1rem",
        fontSize: "0.875rem",
        color: B.dark,
        transition: "all 0.2s",
        lineHeight: 1.65,
        boxShadow: focused ? "0 0 0 3px rgba(40,41,44,0.05)" : "none",
      }}
    />
  );
}

/* ═══════════════════════════════════════════════════
   TAG INPUT
═══════════════════════════════════════════════════ */
interface TagInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  maxTags?: number;
  suggestions?: string[];
}
function TagInput({
  tags,
  onChange,
  placeholder = "Type & press Enter",
  maxTags = 20,
  suggestions = [],
}: TagInputProps) {
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const [showSug, setShowSug] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = suggestions.filter(
    (s) => s.toLowerCase().includes(input.toLowerCase()) && !tags.includes(s),
  );

  const add = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed || tags.includes(trimmed) || tags.length >= maxTags) return;
    onChange([...tags, trimmed]);
    setInput("");
    setShowSug(false);
  };

  const remove = (tag: string) => onChange(tags.filter((t) => t !== tag));

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(input);
    } else if (e.key === "Backspace" && !input && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <div
        onClick={() => inputRef.current?.focus()}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.45rem",
          alignItems: "center",
          background: focused ? B.card : "rgba(40,41,44,0.02)",
          border: `1.5px solid ${focused ? B.dark : B.border}`,
          borderRadius: "0.75rem",
          padding: "0.6rem 0.75rem",
          cursor: "text",
          transition: "all 0.2s",
          boxShadow: focused ? "0 0 0 3px rgba(40,41,44,0.05)" : "none",
          minHeight: "48px",
        }}
      >
        {tags.map((tag) => (
          <span key={tag} className="pp-tag">
            {tag}
            <button
              className="pp-tag-del"
              onClick={(e) => {
                e.stopPropagation();
                remove(tag);
              }}
            >
              <X size={11} strokeWidth={2.5} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setShowSug(true);
          }}
          onKeyDown={onKey}
          onFocus={() => {
            setFocused(true);
            setShowSug(true);
          }}
          onBlur={() => {
            setFocused(false);
            setTimeout(() => setShowSug(false), 150);
          }}
          placeholder={tags.length === 0 ? placeholder : "+ Add more"}
          className="pp-input"
          style={{
            border: "none",
            outline: "none",
            background: "transparent",
            fontSize: "0.83rem",
            color: B.dark,
            fontFamily: FONT,
            minWidth: 120,
            flex: 1,
          }}
        />
      </div>

      {/* Suggestions dropdown */}
      {showSug && filtered.length > 0 && input.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            zIndex: 20,
            background: B.card,
            border: `1px solid ${B.border}`,
            borderRadius: "0.75rem",
            boxShadow: "0 8px 24px rgba(40,41,44,0.10)",
            overflow: "hidden",
          }}
        >
          {filtered.slice(0, 6).map((s) => (
            <div
              key={s}
              onMouseDown={() => add(s)}
              style={{
                padding: "0.65rem 1rem",
                fontSize: "0.83rem",
                color: B.dark,
                fontFamily: FONT,
                cursor: "pointer",
                transition: "background 0.12s",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = B.active)
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = "transparent")
              }
            >
              {s}
            </div>
          ))}
        </div>
      )}

      <p
        style={{
          fontSize: "0.7rem",
          color: B.muted,
          fontFamily: FONT,
          marginTop: "0.4rem",
        }}
      >
        Press{" "}
        <kbd
          style={{
            background: B.active,
            borderRadius: "0.3rem",
            padding: "0 0.35rem",
            fontSize: "0.7rem",
            fontFamily: "monospace",
          }}
        >
          Enter
        </kbd>{" "}
        or{" "}
        <kbd
          style={{
            background: B.active,
            borderRadius: "0.3rem",
            padding: "0 0.35rem",
            fontSize: "0.7rem",
            fontFamily: "monospace",
          }}
        >
          ,
        </kbd>{" "}
        to add · Backspace to remove
      </p>
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   AVAILABILITY SELECTOR
═══════════════════════════════════════════════════ */
const AVAILABILITY_OPTIONS: {
  value: AvailabilityStatus;
  label: string;
  hint: string;
}[] = [
  { value: "available", label: "Available", hint: "Open to teams" },
  { value: "busy", label: "Busy", hint: "Limited bandwidth" },
  { value: "away", label: "Away", hint: "Not looking right now" },
];

function AvailabilityPicker({
  value,
  onChange,
}: {
  value: AvailabilityStatus;
  onChange: (v: AvailabilityStatus) => void;
}) {
  return (
    <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
      {AVAILABILITY_OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 2,
              padding: "0.55rem 0.9rem",
              borderRadius: "0.85rem",
              border: `1.5px solid ${active ? B.dark : B.border}`,
              background: active ? B.dark : "rgba(40,41,44,0.02)",
              color: active ? "#fff" : B.dark,
              cursor: "pointer",
              fontFamily: FONT,
              minWidth: 120,
            }}
          >
            <span style={{ fontSize: "0.8rem", fontWeight: 700 }}>
              {opt.label}
            </span>
            <span
              style={{
                fontSize: "0.68rem",
                opacity: active ? 0.8 : 1,
                color: active ? "#fff" : B.muted,
              }}
            >
              {opt.hint}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   AVATAR UPLOAD (UI only — file state managed here)
═══════════════════════════════════════════════════ */
function AvatarUpload({
  name,
  avatarUrl,
  onFile,
}: {
  name: string;
  avatarUrl?: string;
  onFile: (f: File) => void;
}) {
  const [preview, setPreview] = useState(resolveAssetUrl(avatarUrl));
  const [hovered, setHovered] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPreview(resolveAssetUrl(avatarUrl));
  }, [avatarUrl]);

  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    onFile(file);
  };

  return (
    <div style={{ position: "relative", display: "inline-block" }}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        style={{ display: "none" }}
      />
      <div
        onClick={() => fileRef.current?.click()}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          width: 96,
          height: 96,
          borderRadius: "50%",
          background: preview ? "transparent" : B.dark,
          color: "#fff",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "2rem",
          fontWeight: 800,
          fontFamily: FONT,
          position: "relative",
          overflow: "hidden",
          border: `3px solid ${B.card}`,
          boxShadow: "0 4px 16px rgba(40,41,44,0.18)",
          transition: "transform 0.2s",
          transform: hovered ? "scale(1.04)" : "scale(1)",
        }}
      >
        {preview ? (
          <img
            src={preview}
            alt={name}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : (
          initials
        )}
        {/* Overlay */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(40,41,44,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: hovered ? 1 : 0,
            transition: "opacity 0.2s",
          }}
        >
          <Camera size={22} color="#fff" />
        </div>
      </div>

      {/* Camera badge */}
      <div
        onClick={() => fileRef.current?.click()}
        style={{
          position: "absolute",
          bottom: 2,
          right: 2,
          width: 26,
          height: 26,
          borderRadius: "50%",
          background: B.dark,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          boxShadow: "0 2px 6px rgba(40,41,44,0.25)",
          border: `2px solid ${B.card}`,
        }}
      >
        <Edit3 size={12} />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   SAVE BUTTON
═══════════════════════════════════════════════════ */
function SaveBtn({
  loading,
  saved,
  onClick,
}: {
  loading: boolean;
  saved: boolean;
  onClick: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      disabled={loading}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.5rem",
        padding: "0.75rem 2rem",
        borderRadius: "999px",
        border: "none",
        background: saved ? B.green : hov ? "#3a3b3f" : B.dark,
        color: "#fff",
        cursor: loading ? "not-allowed" : "pointer",
        fontSize: "0.9rem",
        fontWeight: 700,
        fontFamily: FONT,
        boxShadow: "0 4px 14px rgba(40,41,44,0.2)",
        transition: "all 0.2s",
        transform: hov && !loading ? "translateY(-1px)" : "none",
      }}
    >
      {loading ? (
        <>
          <Loader2
            size={16}
            style={{ animation: "spin 0.8s linear infinite" }}
          />{" "}
          Saving…
        </>
      ) : saved ? (
        <>
          <Check size={16} /> Saved!
        </>
      ) : (
        <>
          <Save size={16} /> Save Profile
        </>
      )}
    </button>
  );
}

/* ═══════════════════════════════════════════════════
   SKILL / INTEREST SUGGESTIONS
═══════════════════════════════════════════════════ */
const SKILL_SUGGESTIONS = [
  "React",
  "TypeScript",
  "Python",
  "Node.js",
  "Java",
  "C++",
  "Machine Learning",
  "Data Structures",
  "Flutter",
  "Django",
  "FastAPI",
  "MongoDB",
  "PostgreSQL",
  "Docker",
  "Kubernetes",
  "AWS",
  "TensorFlow",
  "OpenCV",
  "Next.js",
  "Express.js",
  "Go",
  "Rust",
  "GraphQL",
  "Redis",
  "Figma",
  "UI/UX",
  "Android",
  "iOS",
  "Swift",
];
const INTEREST_SUGGESTIONS = [
  "Web Development",
  "AI/ML",
  "Cybersecurity",
  "Blockchain",
  "IoT",
  "Robotics",
  "Data Science",
  "Game Development",
  "Open Source",
  "Cloud Computing",
  "Competitive Programming",
  "AR/VR",
  "DevOps",
  "App Development",
  "Research",
  "Design",
  "Entrepreneurship",
  "Hackathons",
  "Photography",
  "Music",
];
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

const _CAL = new Date().getFullYear();

/** Compute academic year (1-4) from passout year. Session starts July. */
function _academicYear(passoutYear: number): number {
  const now = new Date();
  const sessionStart =
    now.getMonth() + 1 >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return 5 - (passoutYear - sessionStart);
}

const _ORD = ["", "1st", "2nd", "3rd", "4th"] as const;

/** Exactly 4 passout years mapped to academic years */
const PASSOUT_YEAR_OPTIONS = Array.from({ length: 4 }, (_, i) => {
  const yr = _CAL + i;
  const ay = _academicYear(yr);
  return ay >= 1 && ay <= 4 ? `${yr}  —  ${_ORD[ay]} Year` : String(yr);
});

/* ═══════════════════════════════════════════════════
   SELECT FIELD
═══════════════════════════════════════════════════ */
function SelectField({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        background: focused ? B.card : "rgba(40,41,44,0.02)",
        border: `1.5px solid ${focused ? B.dark : B.border}`,
        borderRadius: "0.75rem",
        overflow: "hidden",
        transition: "all 0.2s",
        position: "relative",
      }}
    >
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          border: "none",
          outline: "none",
          background: "transparent",
          appearance: "none",
          padding: "0.72rem 2.5rem 0.72rem 1rem",
          fontSize: "0.875rem",
          color: value ? B.dark : B.muted,
          fontFamily: FONT,
          cursor: "pointer",
        }}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <ChevronDown
        size={15}
        style={{
          position: "absolute",
          right: "0.85rem",
          color: B.muted,
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   PROFILE PAGE — MAIN EXPORT
═══════════════════════════════════════════════════ */
export default function ProfilePage({
  user,
  onUserUpdate,
}: {
  user: ProfileUser;
  onUserUpdate?: (user: AuthUser) => void;
}) {
  /* ── Form state ── */
  const [data, setData] = useState<ProfileData>({
    name: user.name ?? "",
    bio: user.bio ?? "",
    skills: user.skills ?? [],
    interests: user.interests ?? [],
    github: user.github_url ?? "",
    linkedin: user.linkedin_url ?? "",
    website: user.website_url ?? "",
    availability: user.availability_status ?? "available",
    department: user.department ?? user.branch ?? "",
  });

  const [branch, setBranch] = useState(user.branch ?? "CSE");
  // Reconstruct the full label string matching PASSOUT_YEAR_OPTIONS format
  const [passoutYearLabel, setPassoutYearLabel] = useState(() => {
    const yr = user.passout_year ?? _CAL + 2;
    const ay = _academicYear(yr);
    return ay >= 1 && ay <= 4 ? `${yr}  \u2014  ${_ORD[ay]} Year` : String(yr);
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarUrl, setAvatarUrl] = useState(user.avatar ?? "");
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [loadingProfile, setLoadingProfile] = useState(true);

  /* ── Load full profile from API on mount ── */
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    if (!token) {
      setLoadingProfile(false);
      setLoadError("You are not signed in.");
      return;
    }
    setLoadingProfile(true);
    fetch(`${API}/api/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(apiErrorMessage(body, `HTTP ${r.status}`));
        return body;
      })
      .then((res) => {
        const u = normalizeUser(res.data ?? res.user);
        setData({
          name: u.name ?? "",
          bio: u.bio ?? "",
          skills: u.skills ?? [],
          interests: u.interests ?? [],
          github: u.github_url ?? "",
          linkedin: u.linkedin_url ?? "",
          website: u.website_url ?? "",
          availability: u.availability_status ?? "available",
          department: u.department ?? u.branch ?? "",
        });
        if (u.branch) setBranch(u.branch);
        if (u.passout_year) {
          const yr = u.passout_year;
          const ay = _academicYear(yr);
          setPassoutYearLabel(
            ay >= 1 && ay <= 4 ? `${yr}  \u2014  ${_ORD[ay]} Year` : String(yr),
          );
        }
        setAvatarUrl(u.avatar ?? "");
        onUserUpdate?.(u);
        setLoadError("");
      })
      .catch(() =>
        setLoadError("Could not load profile — showing cached data."),
      )
      .finally(() => setLoadingProfile(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set =
    <K extends keyof ProfileData>(k: K) =>
    (v: ProfileData[K]) => {
      setData((p) => ({ ...p, [k]: v }));
      setSaved(false);
      setSaveError("");
    };

  const validate = () => {
    if (!data.name.trim()) return "Name is required";
    if (data.bio.length > 1000) return "Bio must be 1000 characters or fewer";
    if (data.website.trim() && !/^https?:\/\//i.test(data.website.trim())) {
      return "Website must start with http:// or https://";
    }
    if (avatarFile && avatarFile.size > 2 * 1024 * 1024) {
      return "Avatar must be 2MB or smaller";
    }
    return "";
  };

  const handleSave = async () => {
    const validation = validate();
    if (validation) {
      setSaveError(validation);
      return;
    }
    setSaving(true);
    setSaved(false);
    setSaveError("");
    try {
      const passoutYear = parseInt(passoutYearLabel.split(/\s+/)[0], 10);
      let updated: AuthUser;

      if (avatarFile) {
        const form = new FormData();
        form.append("name", data.name.trim());
        form.append("bio", data.bio);
        form.append("branch", branch);
        form.append("department", data.department);
        form.append("passout_year", String(passoutYear));
        form.append("availability_status", data.availability);
        form.append("github_url", data.github);
        form.append("linkedin_url", data.linkedin);
        form.append("website_url", data.website);
        data.skills.forEach((s) => form.append("skills[]", s));
        data.interests.forEach((i) => form.append("interests[]", i));
        form.append("avatar", avatarFile);

        const res = await apiFetch<{ data?: unknown }>("/api/users/me", {
          method: "PUT",
          body: form,
        });
        updated = normalizeUser(res.data);
        setAvatarFile(null);
      } else {
        const res = await apiFetch<{ data?: unknown }>("/api/users/me", {
          method: "PUT",
          body: JSON.stringify({
            name: data.name.trim(),
            bio: data.bio,
            branch,
            department: data.department,
            passout_year: passoutYear,
            availability_status: data.availability,
            github_url: data.github,
            linkedin_url: data.linkedin,
            website_url: data.website,
            skills: data.skills,
            interests: data.interests,
          }),
        });
        updated = normalizeUser(res.data);
      }

      setAvatarUrl(updated.avatar ?? "");
      onUserUpdate?.(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not save profile",
      );
    } finally {
      setSaving(false);
    }
  };

  if (loadingProfile) {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 240,
          color: B.muted,
          fontFamily: FONT,
          gap: 10,
        }}
      >
        <Loader2 size={18} style={{ animation: "spin 0.8s linear infinite" }} />
        Loading profile…
      </div>
    );
  }

  return (
    <>
      <StyleInject />
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:.55; } }
      `}</style>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "1.5rem",
          maxWidth: 780,
        }}
      >
        {/* ── Page Title ── */}
        <div className="pp-fadein" style={{ marginBottom: "0.25rem" }}>
          <h1
            style={{
              fontSize: "1.3rem",
              fontWeight: 900,
              color: B.dark,
              letterSpacing: "-0.04em",
              fontFamily: FONT,
            }}
          >
            Your Profile
          </h1>
          <p
            style={{
              fontSize: "0.82rem",
              color: B.muted,
              fontFamily: FONT,
              marginTop: "0.25rem",
            }}
          >
            This is how other students see you on KIET Collab.
          </p>
        </div>

        {/* ── Load error notice ── */}
        {loadError && (
          <div
            style={{
              background: "rgba(229,62,106,0.06)",
              border: "1px solid rgba(229,62,106,0.2)",
              borderRadius: "0.75rem",
              padding: "0.75rem 1rem",
              fontSize: "0.8rem",
              color: "#C0385A",
              fontFamily: FONT,
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            ⚠️ {loadError}
          </div>
        )}

        {/* ══════════════════════════════════
            1. PROFILE HEADER CARD
        ══════════════════════════════════ */}
        <Section
          title="Profile Overview"
          subtitle="Your public-facing identity"
          delay={0}
        >
          <div
            style={{
              display: "flex",
              gap: "2rem",
              alignItems: "flex-start",
              flexWrap: "wrap",
            }}
          >
            {/* Avatar */}
            <AvatarUpload
              name={data.name || user.name}
              avatarUrl={avatarUrl}
              onFile={(f) => {
                setAvatarFile(f);
                setSaved(false);
                setSaveError("");
              }}
            />

            {/* Info */}
            <div
              style={{
                flex: 1,
                minWidth: 220,
                display: "flex",
                flexDirection: "column",
                gap: "1.1rem",
              }}
            >
              {/* Name */}
              <div>
                <FormField label="Full name">
                  <StyledInput
                    value={data.name}
                    onChange={set("name")}
                    placeholder="Your full name"
                  />
                </FormField>
                <p
                  style={{
                    fontSize: "0.82rem",
                    color: B.muted,
                    fontFamily: FONT,
                    display: "flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    marginTop: "0.55rem",
                  }}
                >
                  <MapPin size={12} /> {user.email}
                </p>
              </div>

              {/* Branch + Passout Year */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <p
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: B.muted,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      fontFamily: FONT,
                      marginBottom: "0.35rem",
                    }}
                  >
                    Branch
                  </p>
                  <SelectField
                    value={branch}
                    onChange={(v) => {
                      setBranch(v);
                      setSaved(false);
                    }}
                    options={BRANCH_OPTIONS}
                  />
                </div>
                <div>
                  <p
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: B.muted,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      fontFamily: FONT,
                      marginBottom: "0.35rem",
                    }}
                  >
                    Passout Year
                  </p>
                  <SelectField
                    value={passoutYearLabel}
                    onChange={(v) => {
                      setPassoutYearLabel(v);
                      setSaved(false);
                    }}
                    options={PASSOUT_YEAR_OPTIONS}
                  />
                </div>
              </div>

              <FormField label="Department">
                <StyledInput
                  value={data.department}
                  onChange={set("department")}
                  placeholder="e.g. Computer Science"
                />
              </FormField>

              {/* Availability */}
              <div>
                <p
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    color: B.muted,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    fontFamily: FONT,
                    marginBottom: "0.6rem",
                  }}
                >
                  Availability
                </p>
                <AvailabilityPicker
                  value={data.availability}
                  onChange={set("availability")}
                />
              </div>
            </div>
          </div>
        </Section>

        {/* ══════════════════════════════════
            2. BIO
        ══════════════════════════════════ */}
        <Section
          title="About Me"
          subtitle="Write a short bio that showcases who you are"
          delay={60}
        >
          <FormField label="Bio" icon={<BookOpen size={12} />}>
            <StyledTextarea
              value={data.bio}
              onChange={set("bio")}
              placeholder="e.g. 3rd year CSE student passionate about building impactful products. Love hackathons, open-source, and AI. Looking for teammates for SIH 2025!"
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <span
                style={{
                  fontSize: "0.7rem",
                  color: data.bio.length > 300 ? B.err : B.muted,
                  fontFamily: FONT,
                }}
              >
                {data.bio.length}/1000
              </span>
            </div>
          </FormField>
        </Section>

        {/* ══════════════════════════════════
            3. SKILLS + INTERESTS
        ══════════════════════════════════ */}
        <Section
          title="Skills & Interests"
          subtitle="Help teammates discover you based on your expertise"
          delay={120}
        >
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}
          >
            <FormField label="Technical Skills" icon={<Briefcase size={12} />}>
              <TagInput
                tags={data.skills}
                onChange={set("skills")}
                placeholder="e.g. React, Python, Machine Learning…"
                suggestions={SKILL_SUGGESTIONS}
              />
            </FormField>

            <div style={{ height: "1px", background: B.border }} />

            <FormField label="Interests & Domains" icon={<Globe size={12} />}>
              <TagInput
                tags={data.interests}
                onChange={set("interests")}
                placeholder="e.g. Hackathons, AI/ML, Open Source…"
                suggestions={INTEREST_SUGGESTIONS}
              />
            </FormField>
          </div>
        </Section>

        {/* ══════════════════════════════════
            4. SOCIAL LINKS
        ══════════════════════════════════ */}
        <Section
          title="Social Links"
          subtitle="Connect your profiles so teammates can find you"
          delay={180}
        >
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
          >
            <FormField label="GitHub" icon={<Github size={12} />}>
              <StyledInput
                value={data.github}
                onChange={set("github")}
                placeholder="yourusername"
                prefix="github.com/"
              />
            </FormField>

            <FormField label="LinkedIn" icon={<Linkedin size={12} />}>
              <StyledInput
                value={data.linkedin}
                onChange={set("linkedin")}
                placeholder="yourprofile"
                prefix="linkedin.com/in/"
              />
            </FormField>

            <FormField label="Portfolio / Website" icon={<Globe size={12} />}>
              <StyledInput
                value={data.website}
                onChange={set("website")}
                placeholder="https://yoursite.com"
                type="url"
              />
            </FormField>
          </div>
        </Section>

        {saveError && (
          <div
            style={{
              background: "rgba(229,62,62,0.06)",
              border: "1px solid rgba(229,62,62,0.2)",
              borderRadius: "0.75rem",
              padding: "0.75rem 1rem",
              fontSize: "0.8rem",
              color: B.err,
              fontFamily: FONT,
            }}
          >
            {saveError}
          </div>
        )}

        {/* ══════════════════════════════════
            SAVE BAR (sticky bottom)
        ══════════════════════════════════ */}
        <div
          className="pp-fadein"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
            background: B.card,
            border: `1px solid ${B.border}`,
            borderRadius: "1.25rem",
            boxShadow: "0 4px 20px rgba(40,41,44,0.08)",
            padding: "1.25rem 1.75rem",
            position: "sticky",
            bottom: "1rem",
            animationDelay: "220ms",
          }}
        >
          <div>
            <p
              style={{
                fontSize: "0.85rem",
                fontWeight: 700,
                color: B.dark,
                fontFamily: FONT,
              }}
            >
              {saved ? "✓ Profile updated!" : "Ready to publish?"}
            </p>
            <p
              style={{
                fontSize: "0.75rem",
                color: B.muted,
                fontFamily: FONT,
                marginTop: "1px",
              }}
            >
              {saved
                ? "Your changes are live on your profile."
                : "Your changes will be visible to other students."}
            </p>
          </div>
          <div
            style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}
          >
            <button
              onClick={() => setSaved(false)}
              style={{
                background: "none",
                border: "none",
                color: B.muted,
                cursor: "pointer",
                fontSize: "0.82rem",
                fontWeight: 600,
                fontFamily: FONT,
                padding: "0.5rem 0",
                transition: "color 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = B.dark)}
              onMouseLeave={(e) => (e.currentTarget.style.color = B.muted)}
            >
              Discard
            </button>
            <SaveBtn loading={saving} saved={saved} onClick={handleSave} />
          </div>
        </div>

        {/* Bottom breathing room */}
        <div style={{ height: "2rem" }} />
      </div>
    </>
  );
}
