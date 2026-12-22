export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  isTest: boolean;
  databaseUrl?: string;
  databasePath: string;
  sessionTtlDays: number;
  cookieName: string;
  cookieSecure: boolean;
  allowedOrigins: string[];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';
  const port = Number.parseInt(env.PORT ?? '3000', 10);
  const sessionTtlDays = Math.max(
    1,
    Number.parseInt(env.SESSION_TTL_DAYS ?? '7', 10) || 7,
  );
  const cookieSecure =
    env.COOKIE_SECURE !== undefined
      ? env.COOKIE_SECURE === 'true'
      : isProduction;
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    nodeEnv,
    isProduction,
    isTest,
    databaseUrl: env.DATABASE_URL?.trim() || undefined,
    databasePath: env.DATABASE_PATH?.trim() || './data/todo.db',
    sessionTtlDays,
    cookieName: 'checkline_session',
    cookieSecure,
    allowedOrigins,
  };
}
