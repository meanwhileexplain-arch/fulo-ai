// PostgreSQL pool + schema setup.
// The server will not start without DATABASE_URL — Fulo.AI stores users, chats,
// OTP hashes and sessions in Postgres, so there is no in-memory fallback
// that could silently lose data.
const { Pool } = require('pg');
const config = require('./config');
const { WELCOME_MESSAGE } = require('./lib/helpers');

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

  // ChatGPT-parity profile / memory / feedback columns and tables.
  // Idempotent ALTERs — safe to run on every boot.
  await db.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS nickname TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_instructions TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS personality TEXT NOT NULL DEFAULT 'default';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS app_language TEXT NOT NULL DEFAULT 'system';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS appearance TEXT NOT NULL DEFAULT 'system';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS accent_color TEXT NOT NULL DEFAULT 'blue';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS visual_answers BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS homepage_suggestions BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS location_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS reference_photos JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS memory_enabled BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS personalized BOOLEAN NOT NULL DEFAULT TRUE;

    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS memories (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);

    CREATE TABLE IF NOT EXISTS message_feedback (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message_id UUID NULL,
      conversation_id UUID NULL,
      content_snippet TEXT NOT NULL DEFAULT '',
      vote TEXT NOT NULL CHECK (vote IN ('up', 'down')),
      message_key TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (user_id, message_key)
    );
    CREATE INDEX IF NOT EXISTS idx_feedback_user ON message_feedback(user_id);
  `);
  console.log('[db] schema ready');

  // Self-healing cleanup, safe to run on every boot (idempotent): if a user
  // somehow ended up with more than one empty "Welcome to Fulo.AI" chat —
  // no user message in it — keep the oldest and remove the extras, and
  // refresh the kept one's text to the current welcome message. Chats with
  // a user message are real conversations and are never touched.
  try {
    const removed = await db.query(`
      DELETE FROM conversations
      WHERE id IN (
        SELECT id FROM (
          SELECT c.id,
                 ROW_NUMBER() OVER (PARTITION BY c.user_id ORDER BY c.created_at ASC, c.id ASC) AS rn
          FROM conversations c
          WHERE c.title = 'Welcome to Fulo.AI'
            AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user')
        ) ranked
        WHERE rn > 1
      )`);
    if (removed.rowCount) console.log(`[db] removed ${removed.rowCount} duplicate empty welcome chat(s)`);
    const refreshed = await db.query(`
      UPDATE messages m
      SET content = $1
      FROM conversations c
      WHERE m.conversation_id = c.id
        AND c.title = 'Welcome to Fulo.AI'
        AND m.role = 'assistant'
        AND m.content <> $1
        AND NOT EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = c.id AND x.role = 'user')
        AND (SELECT COUNT(*) FROM messages y WHERE y.conversation_id = c.id) = 1`,
      [WELCOME_MESSAGE]);
    if (refreshed.rowCount) console.log(`[db] refreshed ${refreshed.rowCount} welcome message(s) to the current wording`);
  } catch (err) {
    console.error('[db] welcome-chat cleanup skipped:', err.message);
  }
  // Backfill on every boot (idempotent) — see backfillWelcomeChats below.
  try {
    await backfillWelcomeChats(db);
  } catch (err) {
    console.error('[db] welcome-chat backfill skipped:', err.message);
  }
}

// Backfill: any user with no 'Welcome to Fulo.AI' conversation at all gets
// one with the exact welcome message — so accounts created before seeding
// existed (or whose welcome chat was lost) still get the welcome. Users who
// already have one — empty or already chatted in — are never touched, and
// no chat with a user message is ever created or changed here. Safe to run
// on every boot; also exported so tests can run it directly.
async function backfillWelcomeChats(db) {
  const seeded = await db.query(`
    INSERT INTO conversations (user_id, title)
    SELECT u.id, 'Welcome to Fulo.AI' FROM users u
    LEFT JOIN conversations c
      ON c.user_id = u.id AND c.title = 'Welcome to Fulo.AI'
    WHERE c.id IS NULL`);
  if (seeded.rowCount) console.log(`[db] seeded ${seeded.rowCount} missing welcome chat(s)`);
  const messaged = await db.query(`
    INSERT INTO messages (conversation_id, role, content)
    SELECT c.id, 'assistant', $1 FROM conversations c
    LEFT JOIN messages m ON m.conversation_id = c.id
    WHERE c.title = 'Welcome to Fulo.AI' AND m.id IS NULL`,
    [WELCOME_MESSAGE]);
  if (messaged.rowCount) console.log(`[db] added welcome message to ${messaged.rowCount} empty welcome chat(s)`);
}

module.exports = { getPool, initDb, backfillWelcomeChats };
