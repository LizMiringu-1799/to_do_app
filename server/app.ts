import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import type { DbClient } from './db.js';
import { createRequireAuth } from './auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createListsRouter } from './routes/lists.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isOriginAllowed(
  req: Request,
  allowedOrigins: string[],
): boolean {
  const originHeader = req.get('origin');
  if (!originHeader) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }

  if (allowedOrigins.includes(originHeader)) {
    return true;
  }

  const host = req.get('host');
  if (host && originUrl.host === host) {
    return true;
  }

  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (forwardedHost && originUrl.host === forwardedHost) {
    return true;
  }

  return false;
}

export function createApp(db: DbClient, config: AppConfig) {
  const app = express();

  app.disable('x-powered-by');
  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: config.cookieSecure ? [] : null,
        },
      },
      frameguard: { action: 'deny' },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());

  app.use('/api', (req, res, next) => {
    if (STATE_CHANGING_METHODS.has(req.method)) {
      if (!isOriginAllowed(req, config.allowedOrigins)) {
        res.status(403).json({
          error: {
            code: 'invalid_origin',
            message: 'Request origin is not allowed.',
          },
        });
        return;
      }
    }
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await db.ping();
      res.status(200).json({ status: 'ok', database: db.kind });
    } catch {
      res.status(503).json({ status: 'error', database: 'unavailable' });
    }
  });

  if (!config.isTest) {
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: {
          code: 'rate_limited',
          message: 'Too many authentication attempts. Please try again later.',
        },
      },
    });
    app.use('/api/auth', authLimiter);
  }

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/lists', createRequireAuth(db, config), createListsRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: { code: 'not_found', message: 'API endpoint not found.' },
    });
  });

  const clientDistDir = path.resolve(process.cwd(), 'dist/client');
  if (fs.existsSync(clientDistDir)) {
    app.use(
      express.static(clientDistDir, {
        index: false,
        maxAge: config.isProduction ? '1d' : 0,
      }),
    );

    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
      if (
        err &&
        typeof err === 'object' &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.parse.failed'
      ) {
        res.status(400).json({
          error: {
            code: 'invalid_json',
            message: 'Request body must be valid JSON.',
          },
        });
        return;
      }

      if (!config.isTest) {
        console.error('Unhandled server error:', err);
      }

      res.status(500).json({
        error: {
          code: 'internal_error',
          message: 'Something went wrong. Please try again.',
        },
      });
    },
  );

  return app;
}
