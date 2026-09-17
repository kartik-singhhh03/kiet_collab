import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User, { IUser } from "../models/User.js";
import { sendError } from "../utils/response.js";

/** Extend Express Request to carry the authenticated user */
declare global {
  namespace Express {
    interface Request {
      user?: IUser;
    }
  }
}

interface JwtPayload {
  userId: string;
  iat?: number;
  exp?: number;
}

/**
 * Verifies the Bearer JWT and attaches req.user from the database.
 * Role and userId from the request body / query are ignored.
 */
export async function protect(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      sendError(res, "Unauthorized", 401);
      return;
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      sendError(res, "Unauthorized", 401);
      return;
    }

    const decoded = jwt.verify(token, secret) as JwtPayload;
    if (!decoded?.userId) {
      sendError(res, "Unauthorized", 401);
      return;
    }

    const user = await User.findById(decoded.userId).select("-password");
    if (!user) {
      sendError(res, "Unauthorized", 401);
      return;
    }

    req.user = user;
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      sendError(res, "Token expired", 401);
      return;
    }
    sendError(res, "Unauthorized", 401);
  }
}
