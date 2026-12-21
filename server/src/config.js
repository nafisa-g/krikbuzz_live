// Reads configuration from the environment once, in one place.
const path = require('node:path');

// Load .env from the repo root when it exists (local development).
// On a hosting platform the variables are already in process.env.
try {
  process.loadEnvFile(path.join(__dirname, '..', '..', '.env'));
} catch {
  // No .env file: fine.
}

function intFromEnv(name, fallback) {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) ? value : fallback;
}

const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

module.exports = {
  isProduction,
  port: intFromEnv('PORT', 4000),
  host: process.env.HOST || '127.0.0.1',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  seedUsers: [
    { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: 'Admin', role: 'admin' },
    { email: process.env.DEMO_FAN_EMAIL, password: process.env.DEMO_FAN_PASSWORD, name: 'Demo Fan', role: 'fan' },
  ],
  // The brief demands at least one ball every 3 seconds, so never go slower.
  ballIntervalMs: Math.min(intFromEnv('BALL_INTERVAL_MS', 2500), 3000),
  llm: {
    baseUrl: (process.env.LLM_BASE_URL || '').replace(/\/+$/, ''),
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || '',
    // Optional second model for commentary and innings summaries. Providers
    // count requests per model, so this keeps commentary from using up the
    // allowance that Ask the match and moderation need.
    modelBackground: process.env.LLM_MODEL_BACKGROUND || '',
    backgroundGapSeconds: intFromEnv('LLM_BACKGROUND_GAP_SECONDS', 0),
    // Only for "reasoning" models, which think before they answer (see .env.example).
    reasoningEffort: process.env.LLM_REASONING_EFFORT || '',
    reasoningTokens: intFromEnv('LLM_REASONING_TOKENS', 600),
    rpmBackground: intFromEnv('LLM_RPM_BACKGROUND', 20),
    dailyBackground: intFromEnv('LLM_DAILY_BACKGROUND', 600),
    dailyInteractive: intFromEnv('LLM_DAILY_INTERACTIVE', 400),
  },
};
