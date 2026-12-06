// Fulo.AI server configuration — every secret comes from environment variables.
// Nothing here contains a real key. If a variable is missing, the feature that
// needs it reports honestly ("not configured") instead of faking a result.
require('dotenv').config();

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  env: process.env.NODE_ENV || 'development',

  // Random secret used to sign session tokens. Must be set in production.
  sessionSecret: process.env.SESSION_SECRET || '',

  databaseUrl: process.env.DATABASE_URL || '',

  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    chatModel: process.env.GEMINI_CHAT_MODEL || 'gemini-flash-latest',
    imageModel: process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image',
  },

  gmail: {
    clientId: process.env.GMAIL_CLIENT_ID || '',
    clientSecret: process.env.GMAIL_CLIENT_SECRET || '',
    refreshToken: process.env.GMAIL_REFRESH_TOKEN || '',
    // App password (16 letters) from myaccount.google.com/apppasswords —
    // the simple path, no Google Cloud project or card needed.
    appPassword: (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, ''),
    sender: process.env.GMAIL_SENDER || '',
  },

  searchApiKey: process.env.SEARCH_API_KEY || '',

  // NOTE (2026-12-06): Fulo.AI is free and UNLIMITED. The user confirmed there
  // must be NO daily usage cap — no 20 chats/day, no 5 images/day, no 429
  // limit response. Do not add cap enforcement here or anywhere else.

  otp: {
    ttlMs: 10 * 60 * 1000, // 10 minutes
    maxAttempts: 5,
  },
};

// Convenience checks used by routes to fail honestly when a provider is missing.
// Gmail counts as configured with EITHER the simple app-password path
// (GMAIL_SENDER + GMAIL_APP_PASSWORD) OR the full OAuth2 path.
config.gmailConfigured = Boolean(
  (config.gmail.sender && config.gmail.appPassword) ||
  (config.gmail.clientId && config.gmail.clientSecret &&
    config.gmail.refreshToken && config.gmail.sender)
);
config.geminiConfigured = Boolean(config.gemini.apiKey);
config.dbConfigured = Boolean(config.databaseUrl);

module.exports = config;
