import { Request, Response, NextFunction } from "express";
import { UserRole } from "../models/User.js";
import { sendError } from "../utils/response.js";

/**
 * Restrict a route to one or more roles.
 * Must be used after the `protect` middleware.
 * Role is taken from the authenticated user document, never from the client body.
 *
 * Usage: router.delete('/:id', protect, roleGuard('admin'), handler)
 */
export function roleGuard(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, "Unauthorized", 401);
      return;
    }
    if (!roles.includes(req.user.role)) {
      sendError(res, "Forbidden: insufficient role", 403);
      return;
    }
    next();
  };
}

export const studentOnly = roleGuard("student");
export const facultyOnly = roleGuard("faculty");
export const judgeOnly = roleGuard("judge");
export const adminOnly = roleGuard("admin");
export const judgeOrAdmin = roleGuard("judge", "admin");
export const facultyOrAdmin = roleGuard("faculty", "admin");
