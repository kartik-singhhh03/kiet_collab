import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response.js';

export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
  code?: number | string;
  name: string;
}

/**
 * Central error-handling middleware.
 * Must be registered LAST in Express middleware chain.
 */
export function errorHandler(
  err: AppError,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  if (err.name === 'ValidationError') {
    sendError(res, err.message || 'Validation failed', 400);
    return;
  }

  if (err.name === 'CastError') {
    sendError(res, 'Invalid identifier', 400);
    return;
  }

  if (err.name === 'MulterError' || /file size|Avatar must/i.test(err.message ?? '')) {
    sendError(res, err.message || 'File upload failed', 400);
    return;
  }

  if (err.code === 11000) {
    sendError(res, 'An account with this email already exists', 409);
    return;
  }

  const statusCode = err.statusCode ?? 500;
  const message =
    err.isOperational || process.env.NODE_ENV !== 'production'
      ? err.message
      : 'Internal Server Error';

  if (statusCode === 500 && process.env.NODE_ENV !== 'test') {
    console.error('Unhandled error:', err);
  }

  sendError(res, message || 'Internal Server Error', statusCode);
}

/** Factory for operational errors (safe to expose message to client) */
export function createError(message: string, statusCode = 400): AppError {
  const err: AppError = new Error(message);
  err.statusCode = statusCode;
  err.isOperational = true;
  return err;
}
