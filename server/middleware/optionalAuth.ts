import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User, { IUser } from "../models/User.js";
import { sendError } from "../utils/response.js";

interface JwtPayload {
  userId: string;
}

/**
 * Optionally attach req.user when a valid Bearer token is present.
 * Does not fail the request when missing/invalid — used for public list/detail
 * so we can still mark isRegistered for the viewer.
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      next();
      return;
    }
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      next();
      return;
    }
    const decoded = jwt.verify(token, secret) as JwtPayload;
    if (!decoded?.userId) {
      next();
      return;
    }
    const user = await User.findById(decoded.userId).select("-password");
    if (user) req.user = user as IUser;
  } catch {
    // ignore invalid tokens for optional auth
  }
  next();
}

/** Reject with 401 if not authenticated — thin alias for clarity on student routes. */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    sendError(res, "Unauthorized", 401);
    return;
  }
  next();
}
