import 'dotenv/config';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createProviders } from './ai/index.js';

const config = loadConfig();
const providers = createProviders(config);
const app = createApp({ config, providers });

const server = app.listen(config.port, () => {
  const status = providers.status();
  console.log(`VelCapHash AI Creator Growth Studio listening on http://localhost:${config.port}`);
  console.log(
    `Accounts: ${config.auth.required ? 'required' : 'DISABLED'} · database: ${config.auth.databaseFile}`,
  );
  console.log(
    `AI text: ${status.text.configured ? `${status.text.name} (${status.text.model})` : 'NOT CONFIGURED'}`,
  );
  console.log(
    `AI image: ${status.image.configured ? `${status.image.name} (${status.image.model})` : 'NOT CONFIGURED'}`,
  );
  if (!status.text.configured || !status.image.configured) {
    console.warn(
      'Some AI features are disabled. Add provider keys to .env (locally) or to your host environment variables.',
    );
  }
  if (config.nodeEnv === 'production' && !config.allowedOrigins.length) {
    console.log(
      'CORS: same-origin only. Set ALLOWED_ORIGINS if a separate frontend host calls this API.',
    );
  }
});

function shutdown(signal) {
  console.log(`\n${signal} received. Closing server...`);
  server.close(() => {
    try {
      app.locals.db?.close();
    } catch {
      // The database may already be closed during a test shutdown.
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
