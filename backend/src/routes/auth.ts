import { Router } from 'express';
import { z } from 'zod';
import { BUSINESS_RULES, type UserRole } from '../config/constants.js';
import type { AppDatabase } from '../db/database.js';
import type { ClockProvider } from '../domain/clock.js';
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyPassword
} from '../auth/crypto.js';
import { createAuthMiddleware, HttpError } from '../middleware/auth.js';

const registerSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z
    .string()
    .min(BUSINESS_RULES.MIN_PASSWORD_LENGTH)
    .max(BUSINESS_RULES.MAX_PASSWORD_LENGTH),
  fullName: z.string().trim().min(2).max(100)
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(BUSINESS_RULES.MAX_PASSWORD_LENGTH)
});

export function createAuthRouter(db: AppDatabase, clock: ClockProvider): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, clock);

  const issueSession = (userId: number): { token: string; expiresAt: string } => {
    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const nowIso = clock.nowIso();
    const expiresAt = new Date(
      clock.nowMs() + BUSINESS_RULES.SESSION_TTL_SECONDS * 1000
    ).toISOString();

    db.raw
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(tokenHash, userId, expiresAt, nowIso);

    return { token, expiresAt };
  };

  router.post('/register', (req, res, next) => {
    try {
      // Zod strips any client-supplied "role" field — self-registration is strictly SHOPPER.
      const body = registerSchema.parse(req.body);
      const email = body.email.toLowerCase();

      const existing = db.raw
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email) as { id: number } | undefined;

      if (existing) {
        throw new HttpError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
      }

      const nowIso = clock.nowIso();
      const result = db.raw
        .prepare(
          `INSERT INTO users (email, password_hash, full_name, role, created_at)
           VALUES (?, ?, ?, 'SHOPPER', ?)`
        )
        .run(email, hashPassword(body.password), body.fullName, nowIso);

      const userId = Number(result.lastInsertRowid);
      const session = issueSession(userId);

      res.status(201).json({
        token: session.token,
        expiresAt: session.expiresAt,
        user: {
          id: userId,
          email,
          fullName: body.fullName,
          role: 'SHOPPER' as UserRole
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', (req, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const email = body.email.toLowerCase();

      const user = db.raw
        .prepare(
          `SELECT id, email, password_hash, full_name, role
           FROM users
           WHERE email = ?`
        )
        .get(email) as
        | {
            id: number;
            email: string;
            password_hash: string;
            full_name: string;
            role: UserRole;
          }
        | undefined;

      if (!user || !verifyPassword(body.password, user.password_hash)) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const session = issueSession(user.id);
      res.status(200).json({
        token: session.token,
        expiresAt: session.expiresAt,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          role: user.role
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, (req, res) => {
    if (req.tokenHash) {
      db.raw.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    }
    res.status(200).json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  return router;
}
