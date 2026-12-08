import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// One .env at the repo root configures everything; a server/.env also works.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env'), quiet: true } as any);
dotenv.config({ path: path.resolve(here, '../.env'), quiet: true } as any);

const env = (k: string, d = '') => process.env[k] ?? d;

export const config = {
  port: Number(env('PORT', '4000')),
  publicUrl: env('PUBLIC_URL', 'http://localhost:4000').replace(/\/$/, ''),
  webUrl: env('WEB_URL', 'http://localhost:3000').replace(/\/$/, ''),
  jwtSecret: env('JWT_SECRET', 'dev-secret-change-me'),
  databaseUrl: env('DATABASE_URL', 'postgres://pingwell:pingwell@localhost:5432/pingwell'),
  redisUrl: env('REDIS_URL', 'redis://localhost:6379'),
  runWorkerInProcess: env('RUN_WORKER_IN_PROCESS', 'true') !== 'false',
  dryRun: env('CHANNEL_DRY_RUN', 'false') === 'true',
  meta: {
    appId: env('META_APP_ID'),
    appSecret: env('META_APP_SECRET'),
    configId: env('META_CONFIG_ID'),
    verifyToken: env('META_VERIFY_TOKEN'),
    graphVersion: env('META_GRAPH_VERSION', 'v23.0'),
  },
  google: {
    // OAuth client ID (Web application) from Google Cloud console; empty hides the Google button.
    clientId: env('GOOGLE_CLIENT_ID'),
  },
  mail: {
    // From resend.com/api-keys — without it, emails are printed to the server log in development.
    resendApiKey: env('RESEND_API_KEY'),
    // Must be on a domain verified in Resend; onboarding@resend.dev only delivers to your own Resend account email.
    from: env('MAIL_FROM', 'Pingwell <onboarding@resend.dev>'),
  },
  anthropic: {
    apiKey: env('ANTHROPIC_API_KEY'),
    model: env('ANTHROPIC_MODEL', 'claude-sonnet-5-5'),
  },
  isProd: env('NODE_ENV') === 'production',
};

if (config.isProd && config.jwtSecret === 'dev-secret-change-me') {
  throw new Error('Set JWT_SECRET in production');
}
