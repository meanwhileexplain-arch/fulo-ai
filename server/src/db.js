// PostgreSQL pool + schema setup.
// The server will not start without DATABASE_URL — Fulo.AI stores users, chats,
// OTP hashes and sessions in Postgres, so there is no in-memory fallback
// that could silently lose data.
const { Pool } = require('pg');
const config = require('./config');

let pool = null;

function getPool() {
  if (!pool) {
    if (!config.dbConfigured) {
      throw new Error('DATABASE_URL is not set. See server/README.md for setup.');
    }
    // Neon connection strings carry ?channel_binding=require, which the
    // node-postgres driver does not understand — strip it so the driver
    // connects with plain SCRAM auth (SSL stays on via sslmode=require).
    let connectionString = config.databaseUrl;
    let ssl;
    try {
      const u = new URL(connectionString);
      u.searchParams.delete('channel_binding');
      const sslmode = u.searchParams.get('sslmode');
      if (sslmode && sslmode !== 'disable' && sslmode !== 'prefer') {
        ssl = { rejectUnauthorized: false };
      }
      connectionString = u.toString();
    } catch (e) { /* keep the original string; the pool will report the error */ }
    pool = new Pool({ connectionString, ...(ssl ? { ssl } : {}) });
    pool.on('error', (err) => console.error('[db] idle client error:', err.message));
  }
  return pool;
}

// Create tables if they do not exist yet. Safe to run on every boot.
async function initDb() {
  const db = getPool();
  // The users/otps tables use CITEXT for case-insensitive emails. A fresh
  // Neon database does not have the citext extension enabled, and without
  // it the CREATE TABLE fails with 'type "citext" does not exist' — so
  // enable it first (allowed on Neon's free tier).
  await db.query('CREATE EXTENSION IF NOT EXISTS citext;');
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email         CITEXT UNIQUE NOT NULL,
      name          TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      birthday      DATE,
      age_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
      interests     TEXT[] NOT NULL DEFAULT '{}',
      onboarding_done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- OTPs: only the SHA-256 hash of the code is stored, never the code itself.
    CREATE TABLE IF NOT EXISTS otps (
      email       CITEXT PRIMARY KEY,
      code_hash   TEXT NOT NULL,
      expires_at  TIMESTAMPTZ NOT NULL,
      attempts    INT NOT NULL DEFAULT 0,
      verified    BOOLEAN NOT NULL DEFAULT FALSE,
      verified_at TIMESTAMPTZ,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS conversations (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title      TEXT NOT NULL DEFAULT 'New chat',
      is_temp    BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);

    CREATE TABLE IF NOT EXISTS messages (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role            TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content         TEXT NOT NULL,
      mode            TEXT,
      sources         JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

    CREATE TABLE IF NOT EXISTS projects (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id   UUID REFERENCES projects(id) ON DELETE SET NULL,
      title        TEXT NOT NULL,
      description  TEXT NOT NULL DEFAULT '',
      schedule     TEXT NOT NULL DEFAULT '',  -- free-form schedule, e.g. "daily 09:00" or a cron string
      done         BOOLEAN NOT NULL DEFAULT FALSE,
      due_at       TIMESTAMPTZ,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS plugin_installs (
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plugin_id  TEXT NOT NULL,
      installed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, plugin_id)
    );
  `);
  console.log('[db] schema ready');
}

module.exports = { getPool, initDb };
