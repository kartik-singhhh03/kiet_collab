/**
 * parseKietEmail — KIET institutional email parser & validator
 * ------------------------------------------------------------
 * Expected student format:  firstname.2327csit1113@kiet.edu
 *
 * After the dot:
 *   - First 4 digits  → library_prefix  (e.g. "2327")
 *   - Next letters    → branch           (e.g. "csit")
 *   - Last 4 digits   → library_suffix  (e.g. "1113")
 *
 * Derived fields:
 *   library_id        = uppercase(library_prefix + branch + library_suffix)
 *   batch_start_year  = 2000 + parseInt(library_prefix.slice(0, 2))
 *   batch_end_year    = 2000 + parseInt(library_prefix.slice(2, 4))
 */

export const KIET_EMAIL_REGEX =
  /^[a-zA-Z]+\.([0-9]{4})([a-zA-Z]+)([0-9]{4})@kiet\.edu$/i;

export const KIET_DOMAIN = "@kiet.edu";

/** Letter-only branch codes that appear inside KIET student emails. */
export const ALLOWED_BRANCHES: ReadonlySet<string> = new Set([
  "csit",
  "cse",
  "it",
  "ece",
  "eee",
  "mech",
  "me",
  "civil",
  "ce",
  "mba",
  "mca",
  "en",
  "cs",
  "cseai",
  "cseds",
  "aiml",
  "csaiml",
]);

/** Map parsed email branch codes onto the User.branch vocabulary. */
const BRANCH_CANONICAL: Record<string, string> = {
  csit: "CSIT",
  cse: "CSE",
  cs: "CS",
  it: "IT",
  ece: "ECE",
  eee: "EEE",
  me: "ME",
  mech: "ME",
  ce: "CE",
  civil: "CE",
  mba: "MBA",
  mca: "MCA",
  en: "ECE",
  cseai: "CSE-AI",
  cseds: "CSE-DS",
  aiml: "CSE(AIML)",
  csaiml: "CSE(AIML)",
};

export interface ParsedKietEmail {
  library_prefix: string;
  branch: string;
  canonicalBranch: string;
  library_suffix: string;
  library_id: string;
  batch_start_year: number;
  batch_end_year: number;
}

export function isKietDomain(email: string): boolean {
  return String(email ?? "")
    .toLowerCase()
    .trim()
    .endsWith(KIET_DOMAIN);
}

export function canonicalBranch(code: string): string {
  const key = String(code ?? "").toLowerCase().trim();
  return BRANCH_CANONICAL[key] ?? key.toUpperCase();
}

/**
 * Parses and validates a KIET student institutional email address.
 * Faculty / admin addresses (any @kiet.edu) should use `isKietDomain` instead.
 */
export function parseKietEmail(email: string): ParsedKietEmail {
  if (!email || typeof email !== "string") {
    throw new Error("Email is required.");
  }

  const lower = email.toLowerCase().trim();

  if (!lower.endsWith(KIET_DOMAIN)) {
    throw new Error(`Only ${KIET_DOMAIN} email addresses are allowed`);
  }

  const match = lower.match(KIET_EMAIL_REGEX);
  if (!match) {
    throw new Error(
      "Invalid KIET email format. Expected pattern: firstname.YYYYbranchNNNN@kiet.edu (e.g. ananya.2327csit1113@kiet.edu)",
    );
  }

  const [, library_prefix, branchRaw, library_suffix] = match;
  const branch = branchRaw.toLowerCase();

  if (!ALLOWED_BRANCHES.has(branch)) {
    throw new Error(
      `Unknown branch code "${branch}". Allowed codes: ${[...ALLOWED_BRANCHES].sort().join(", ")}.`,
    );
  }

  const startYY = parseInt(library_prefix.slice(0, 2), 10);
  const endYY = parseInt(library_prefix.slice(2, 4), 10);

  if (library_prefix === "0000" || startYY === 0 || endYY === 0) {
    throw new Error(
      `Invalid batch in library prefix "${library_prefix}". Neither the start year nor end year digits can be 00.`,
    );
  }

  const batch_start_year = 2000 + startYY;
  const batch_end_year = 2000 + endYY;

  return {
    library_prefix,
    branch,
    canonicalBranch: canonicalBranch(branch),
    library_suffix,
    library_id: (library_prefix + branch + library_suffix).toUpperCase(),
    batch_start_year,
    batch_end_year,
  };
}
