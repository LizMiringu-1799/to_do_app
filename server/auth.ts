import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.js';
import type { DbClient } from './db.js';

export interface AuthUser {
  id: string;
  email: string;
  createdAt: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionToken?: string;
    }
  }
}

const SCRYPT_KEYLEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  let expected: Buffer;
  try {
    expected = Buffer.from(keyHex, 'hex');
  } catch {
    return false;
  }

  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, expected.length, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });

  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(
  db: DbClient,
  userId: string,
  ttlDays: number,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  await db.run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      userId,
      tokenHash,
      expiresAt.toISOString(),
      now.toISOString(),
    ],
  );

  return { token, expiresAt };
}

export async function deleteSessionByToken(
  db: DbClient,
  token: string,
): Promise<void> {
  await db.run(`DELETE FROM sessions WHERE token_hash = ?`, [
    hashSessionToken(token),
  ]);
}

export async function purgeExpiredSessions(db: DbClient): Promise<void> {
  await db.run(`DELETE FROM sessions WHERE expires_at <= ?`, [
    new Date().toISOString(),
  ]);
}

export function setSessionCookie(
  res: Response,
  config: AppConfig,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    expires: expiresAt,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export async function getSessionUser(
  db: DbClient,
  token: string,
): Promise<AuthUser | null> {
  const row = await db.get<{
    id: string;
    email: string;
    created_at: string;
    expires_at: string;
  }>(
    `SELECT u.id, u.email, u.created_at, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [hashSessionToken(token)],
  );

  if (!row) return null;

  if (Date.parse(row.expires_at) <= Date.now()) {
    await deleteSessionByToken(db, token);
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    createdAt: row.created_at,
  };
}

export function createRequireAuth(db: DbClient, config: AppConfig) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = req.cookies?.[config.cookieName];
      if (typeof token !== 'string' || !token) {
        res.status(401).json({
          error: {
            code: 'unauthorized',
            message: 'Please log in to continue.',
          },
        });
        return;
      }

      const user = await getSessionUser(db, token);
      if (!user) {
        clearSessionCookie(res, config);
        res.status(401).json({
          error: {
            code: 'unauthorized',
            message: 'Your session has expired. Please log in again.',
          },
        });
        return;
      }

      req.user = user;
      req.sessionToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}
