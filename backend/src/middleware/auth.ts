import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../config/constants.js';
import type { AppDatabase } from '../db/database.js';
import type { ClockProvider } from '../domain/clock.js';
import { hashToken } from '../auth/crypto.js';

export interface AuthenticatedUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      tokenHash?: string;
    }
  }
}

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function createAuthMiddleware(db: AppDatabase, clock: ClockProvider) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Missing Bearer authorization token'));
      return;
    }

    const rawToken = header.slice('Bearer '.length).trim();
    if (!rawToken) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Empty Bearer authorization token'));
      return;
    }

    const tokenHash = hashToken(rawToken);
    const row = db.raw
      .prepare(
        `SELECT s.token_hash, s.expires_at, u.id, u.email, u.full_name, u.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          token_hash: string;
          expires_at: string;
          id: number;
          email: string;
          full_name: string;
          role: UserRole;
        }
      | undefined;

    if (!row) {
      next(new HttpError(401, 'INVALID_SESSION', 'Session token is invalid or revoked'));
      return;
    }

    if (clock.nowMs() >= Date.parse(row.expires_at)) {
      db.raw.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      next(new HttpError(401, 'SESSION_EXPIRED', 'Session has expired'));
      return;
    }

    req.user = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role
    };
    req.tokenHash = row.token_hash;
    next();
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new HttpError(
          403,
          'FORBIDDEN',
          `Role ${req.user.role} is not permitted for this resource`
        )
      );
      return;
    }
    next();
  };
}
