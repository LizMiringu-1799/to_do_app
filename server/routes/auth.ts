import crypto from 'node:crypto';
import { Router } from 'express';
import type { AppConfig } from '../config.js';
import type { DbClient } from '../db.js';
import {
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  getSessionUser,
  hashPassword,
  setSessionCookie,
  verifyPassword,
} from '../auth.js';
import { formatZodError, loginSchema, signupSchema } from '../validation.js';

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: string; message?: string };
  return (
    record.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    record.code === '23505' ||
    Boolean(record.message?.includes('UNIQUE constraint failed'))
  );
}

// Precomputed dummy scrypt hash used to keep login timing uniform for unknown users.
const DUMMY_PASSWORD_HASH =
  '00000000000000000000000000000000:' + '0'.repeat(128);

export function createAuthRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const { email, password } = parsed.data;
      const existing = await db.get<{ id: string }>(
        `SELECT id FROM users WHERE email = ?`,
        [email],
      );
      if (existing) {
        res.status(409).json({
          error: {
            code: 'account_exists',
            message: 'An account with that email or username already exists.',
            details: [
              {
                field: 'email',
                message: 'This email or username is already registered.',
              },
            ],
          },
        });
        return;
      }

      const userId = crypto.randomUUID();
      const now = new Date().toISOString();
      const passwordHash = await hashPassword(password);

      try {
        await db.run(
          `INSERT INTO users (id, email, password_hash, created_at)
           VALUES (?, ?, ?, ?)`,
          [userId, email, passwordHash, now],
        );
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          res.status(409).json({
            error: {
              code: 'account_exists',
              message: 'An account with that email or username already exists.',
              details: [
                {
                  field: 'email',
                  message: 'This email or username is already registered.',
                },
              ],
            },
          });
          return;
        }
        throw err;
      }

      const session = await createSession(db, userId, config.sessionTtlDays);
      setSessionCookie(res, config, session.token, session.expiresAt);

      res.status(201).json({
        user: {
          id: userId,
          email,
          createdAt: now,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }

      const { email, password } = parsed.data;
      const user = await db.get<{
        id: string;
        email: string;
        password_hash: string;
        created_at: string;
      }>(
        `SELECT id, email, password_hash, created_at FROM users WHERE email = ?`,
        [email],
      );

      const valid = user
        ? await verifyPassword(password, user.password_hash)
        : await verifyPassword(password, DUMMY_PASSWORD_HASH);

      if (!user || !valid) {
        res.status(401).json({
          error: {
            code: 'invalid_credentials',
            message: 'Invalid email/username or password.',
          },
        });
        return;
      }

      const session = await createSession(db, user.id, config.sessionTtlDays);
      setSessionCookie(res, config, session.token, session.expiresAt);

      res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          createdAt: user.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token = req.cookies?.[config.cookieName];
      if (typeof token === 'string' && token) {
        await deleteSessionByToken(db, token);
      }
      clearSessionCookie(res, config);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      const token = req.cookies?.[config.cookieName];
      if (typeof token !== 'string' || !token) {
        res.status(401).json({
          error: {
            code: 'unauthorized',
            message: 'Not signed in.',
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
            message: 'Your session has expired.',
          },
        });
        return;
      }

      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
