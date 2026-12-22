import { createApp } from './app.js';
import { purgeExpiredSessions } from './auth.js';
import { loadConfig } from './config.js';
import { createDb } from './db.js';

async function main() {
  const config = loadConfig();
  const db = createDb({
    databaseUrl: config.databaseUrl,
    databasePath: config.databasePath,
  });

  await db.initSchema();
  await purgeExpiredSessions(db);

  const cleanupTimer = setInterval(() => {
    void purgeExpiredSessions(db).catch((err) => {
      console.error('Failed to purge expired sessions:', err);
    });
  }, 60 * 60 * 1000);
  cleanupTimer.unref();

  const app = createApp(db, config);
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `Checkline server listening on http://localhost:${config.port} (${config.nodeEnv}, db: ${db.kind})`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    clearInterval(cleanupTimer);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
