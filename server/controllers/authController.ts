import { Request, Response } from "express";
import User from "../models/User.js";
import { signToken } from "../utils/jwt.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parseKietEmail, isKietDomain } from "../utils/parseKietEmail.js";
import {
  toPublicUser,
  isOnboardingComplete,
  hasRequiredOnboardingFields,
} from "../utils/profile.js";

const MIN_PASSWORD_LENGTH = 8;

function validatePassword(password: string): string | null {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  return null;
}

/**
 * Existing students who already filled a profile before onboardingCompleted
 * existed should not be forced through first-login onboarding again.
 */
async function maybeBackfillOnboarding(user: InstanceType<typeof User>) {
  if (isOnboardingComplete(user)) return;
  if (hasRequiredOnboardingFields(user)) {
    user.onboardingCompleted = true;
    await user.save({ validateModifiedOnly: true });
  }
}

// ─── POST /api/auth/signup ────────────────────────────────────────────────────
/**
 * Register a new KIET student.
 * Body: { name, email, password }
 * Role is always `student` — never taken from the client.
 * Branch and passout_year are derived from the institutional email.
 */
export const signup = asyncHandler(async (req: Request, res: Response) => {
  const { name, email, password } = req.body ?? {};

  if (!name || !email || !password) {
    return sendError(res, "name, email, and password are required");
  }

  const trimmedName = String(name).trim();
  if (!trimmedName) {
    return sendError(res, "name is required");
  }
  if (trimmedName.length > 100) {
    return sendError(res, "name must be 100 characters or fewer");
  }

  const pwError = validatePassword(String(password));
  if (pwError) return sendError(res, pwError);

  let parsed;
  try {
    parsed = parseKietEmail(String(email));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid KIET email address";
    return sendError(res, message);
  }

  const normalizedEmail = String(email).toLowerCase().trim();

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    return sendError(res, "An account with this email already exists", 409);
  }

  const user = await User.create({
    name: trimmedName,
    email: normalizedEmail,
    password,
    branch: parsed.canonicalBranch,
    passout_year: parsed.batch_end_year,
    department: parsed.canonicalBranch,
    role: "student",
    onboardingCompleted: false,
  });

  const token = signToken(String(user._id));
  sendSuccess(
    res,
    {
      message: "Account created successfully",
      token,
      user: toPublicUser(user),
    },
    201,
  );
});

export const register = signup;

// ─── POST /api/auth/login ─────────────────────────────────────────────────────
export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};

  if (!email || !password) {
    return sendError(res, "email and password are required");
  }

  const normalizedEmail = String(email).toLowerCase().trim();

  if (!isKietDomain(normalizedEmail)) {
    return sendError(res, "Only @kiet.edu email addresses are allowed");
  }

  const user = await User.findOne({ email: normalizedEmail }).select(
    "+password",
  );
  if (!user) {
    return sendError(res, "Invalid email or password", 401);
  }

  const match = await user.comparePassword(String(password));
  if (!match) {
    return sendError(res, "Invalid email or password", 401);
  }

  user.lastActive = new Date();
  await maybeBackfillOnboarding(user);
  await user.save({ validateModifiedOnly: true });

  const token = signToken(String(user._id));
  sendSuccess(res, { token, user: toPublicUser(user) });
});

// ─── POST /api/auth/logout ────────────────────────────────────────────────────
/** Stateless JWT — client discards the token. */
export const logout = asyncHandler(async (_req: Request, res: Response) => {
  sendSuccess(res, { message: "Logged out successfully" });
});

// ─── GET /api/auth/me ─────────────────────────────────────────────────────────
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!._id).select("-password -__v");
  if (!user) return sendError(res, "User not found", 401);
  await maybeBackfillOnboarding(user);
  sendSuccess(res, { user: toPublicUser(user) });
});
