import { createApp } from './app.js';
import { config } from './config.js';
import { ensureDemoUser } from './db/seed.js';
import { startScheduler } from './services/scheduler.js';

async function main(): Promise<void> {
  await ensureDemoUser();
  startScheduler();
  const app = createApp();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[CYRUS] server listening on http://0.0.0.0:${config.port} (${config.nodeEnv})`);
    console.log(`[CYRUS] database: ${config.dbPath}`);
  });
}

main().catch((err) => {
  console.error('[CYRUS] failed to start:', err);
  process.exit(1);
});
