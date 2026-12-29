import type { Request } from 'express';
import type { AppDatabase } from '../db/database.js';
import { HttpError } from './auth.js';

export function extractRequiredIdempotencyKey(req: Request): string {
  const raw = req.headers['idempotency-key'];
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value || value.length > 128) {
    throw new HttpError(
      400,
      'MISSING_IDEMPOTENCY_KEY',
      'A valid Idempotency-Key header (1-128 chars) is required'
    );
  }
  return value;
}

export function getStoredIdempotentResponse(
  db: AppDatabase,
  scope: string,
  userId: number,
  key: string
): { status: number; body: unknown } | null {
  const row = db.raw
    .prepare(
      `SELECT response_status, response_body
       FROM idempotency_keys
       WHERE scope = ? AND user_id = ? AND key = ?`
    )
    .get(scope, userId, key) as
    | { response_status: number; response_body: string }
    | undefined;

  if (!row) {
    return null;
  }
  return {
    status: row.response_status,
    body: JSON.parse(row.response_body) as unknown
  };
}

export function saveIdempotentResponse(
  db: AppDatabase,
  scope: string,
  userId: number,
  key: string,
  status: number,
  body: unknown,
  createdAt: string
): void {
  db.raw
    .prepare(
      `INSERT INTO idempotency_keys (scope, user_id, key, response_status, response_body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(scope, userId, key, status, JSON.stringify(body), createdAt);
}
