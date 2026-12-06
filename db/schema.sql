-- ============================================================================
-- Fulo.AI — PostgreSQL schema
-- AI chat app (ChatGPT-style). Run this file once against a fresh database
-- (for example a free Neon Postgres database) to create every table Fulo.AI
-- needs. It contains NO real data — only empty tables.
--
-- How to run it (Neon dashboard -> SQL Editor -> paste this file -> Run),
-- or from a terminal:  psql "$DATABASE_URL" -f db/schema.sql
-- Safe to re-run: every statement uses IF NOT EXISTS.
-- Requires PostgreSQL 14+ (Neon ships 16+).
-- ============================================================================

-- Needed for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- users
-- One row per signed-up person. Email is the login identity and must be
-- unique. Passwords are NEVER stored in plain text — only a bcrypt/argon2
-- hash goes in password_hash. age_group is a coarse bucket derived from
-- birthday (e.g. '18-24', '25-34') so the app never has to expose an exact
-- age; birthday itself is kept only for the onboarding flow.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name          TEXT,
    birthday      DATE,
    age_group     TEXT,
    interests     TEXT,              -- free-text / comma-separated interests from onboarding
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE users IS 'Registered Fulo.AI users. Email is the unique login identity; password_hash holds only a hash, never a plain-text password.';

-- ----------------------------------------------------------------------------
-- otp_codes
-- One-time 6-digit codes emailed for signup / login verification.
-- Only the SHA-256 hash of the code is stored (code_hash), never the code
-- itself. A code is single-use: the server deletes the row (or marks it
-- used) after a successful check. attempts counts failed guesses so the
-- server can lock a code after too many wrong tries.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_codes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email      TEXT NOT NULL,
    code_hash  TEXT NOT NULL,        -- SHA-256 hash of the 6-digit code, never the code itself
    purpose    TEXT NOT NULL DEFAULT 'signup',  -- 'signup' | 'login' | 'reset'
    expires_at TIMESTAMPTZ NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_otp_codes_email_created ON otp_codes (email, created_at DESC);
COMMENT ON TABLE otp_codes IS 'Email OTP codes. Only hashes are stored; codes expire (typically 10 minutes) and are single-use.';

-- ----------------------------------------------------------------------------
-- sessions
-- Login sessions. token_hash is the hash of the random session token sent
-- to the browser as a cookie; the raw token is never stored. Deleting a
-- row logs that session out. expires_at is extended on activity.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions (token_hash);
COMMENT ON TABLE sessions IS 'Login sessions. Only the token hash is stored; deleting a row logs that session out.';

-- ----------------------------------------------------------------------------
-- conversations
-- One chat thread per row. is_temporary marks a temporary chat: its
-- messages are not used for memory and the conversation can be wiped
-- automatically after the session ends.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title        TEXT NOT NULL DEFAULT 'New chat',
    is_temporary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON conversations (user_id, updated_at DESC);
COMMENT ON TABLE conversations IS 'Chat threads. is_temporary marks temporary chats that are not kept for memory.';

-- ----------------------------------------------------------------------------
-- messages
-- Every message inside a conversation, user or assistant. sources holds
-- the web-search results that backed an assistant reply, as a JSON array
-- of {title, url, snippet} objects (the same data is also stored in the
-- web_search_results table for querying).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content         TEXT NOT NULL,
    sources         JSONB,           -- [{title, url, snippet}] web sources for this reply
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages (conversation_id, created_at ASC);
COMMENT ON TABLE messages IS 'Chat messages. sources is a JSONB array of web-search sources backing an assistant reply.';

-- ----------------------------------------------------------------------------
-- user_settings
-- One row per user (user_id is the primary key). Personalisation and
-- preferences: display nickname, custom instructions, whether memory and
-- web search are on, appearance (light/dark/system) and language.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_settings (
    user_id             UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    nickname            TEXT,
    custom_instructions TEXT,
    memory_enabled      BOOLEAN NOT NULL DEFAULT TRUE,
    web_search_enabled  BOOLEAN NOT NULL DEFAULT TRUE,
    appearance          TEXT NOT NULL DEFAULT 'system',  -- 'light' | 'dark' | 'system'
    language            TEXT NOT NULL DEFAULT 'en'       -- e.g. 'en', 'hi', 'hinglish'
);
COMMENT ON TABLE user_settings IS 'Per-user preferences and personalisation. One row per user.';

-- ----------------------------------------------------------------------------
-- projects
-- Named collections of chats with their own instructions (like ChatGPT
-- Projects). Chats can be grouped under a project.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS projects (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    instructions TEXT,              -- extra instructions applied to chats in this project
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects (user_id);
COMMENT ON TABLE projects IS 'User projects: named groups of chats with their own instructions.';

-- ----------------------------------------------------------------------------
-- project_files
-- Files uploaded into a project (reference documents the model can use).
-- file_url points at object storage (for example Cloudflare R2 / S3) —
-- files are NOT stored in the database and NOT on the Render free disk,
-- because the free disk is wiped on every restart. Deleting a project
-- deletes its file rows (the stored objects themselves must be deleted
-- by the app at the same time).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS project_files (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    file_name  TEXT NOT NULL,
    file_url   TEXT NOT NULL,        -- object-storage URL (R2 / S3), never a local disk path
    file_type  TEXT,
    file_size  INTEGER,              -- bytes
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_project_files_project_id ON project_files (project_id);
COMMENT ON TABLE project_files IS 'Files attached to a project. file_url is an object-storage URL; files are never stored on the app server disk.';

-- ----------------------------------------------------------------------------
-- tasks
-- Scheduled / recurring prompts (like ChatGPT Tasks): the user writes a
-- prompt and a schedule, and the app runs it at next_run_at, then moves
-- next_run_at forward. active = FALSE pauses a task without deleting it.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tasks (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    prompt      TEXT NOT NULL,       -- the prompt to run on schedule
    schedule    TEXT NOT NULL,       -- cron expression, e.g. '0 9 * * *' (daily 09:00)
    next_run_at TIMESTAMPTZ,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tasks_next_run ON tasks (next_run_at) WHERE active = TRUE;
COMMENT ON TABLE tasks IS 'Scheduled prompts. schedule is a cron expression; next_run_at is advanced after each run.';

-- ----------------------------------------------------------------------------
-- plugins
-- Catalogue of available plugins (tools Fulo.AI can call), e.g. web search,
-- image generation, code runner. Installed per user via user_plugins.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS plugins (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL UNIQUE,
    description TEXT,
    category    TEXT,                -- e.g. 'search', 'image', 'productivity'
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE plugins IS 'Catalogue of plugins the app can offer. Users install them via user_plugins.';

-- ----------------------------------------------------------------------------
-- user_plugins
-- Which plugins a user has installed. Composite primary key prevents
-- installing the same plugin twice.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_plugins (
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    plugin_id  UUID NOT NULL REFERENCES plugins (id) ON DELETE CASCADE,
    installed  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, plugin_id)
);
COMMENT ON TABLE user_plugins IS 'Plugins installed per user.';

-- ----------------------------------------------------------------------------
-- web_search_results
-- Individual web results backing an assistant message. message_id links
-- each result to the reply that used it; the same data is also embedded
-- in messages.sources for fast rendering.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS web_search_results (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
    title      TEXT,
    url        TEXT NOT NULL,
    snippet    TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_web_search_results_message_id ON web_search_results (message_id);
COMMENT ON TABLE web_search_results IS 'Web-search results cited by an assistant message.';

-- ----------------------------------------------------------------------------
-- image_edits
-- Same-face / edited images: the original image URL, the edited result
-- URL and the prompt that produced it. URLs point at object storage,
-- not at the app server disk (see project_files).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS image_edits (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    original_url TEXT NOT NULL,
    edited_url   TEXT NOT NULL,
    prompt       TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_image_edits_user_created ON image_edits (user_id, created_at DESC);
COMMENT ON TABLE image_edits IS 'Image edits (including same-face edits). URLs point at object storage, not the app server disk.';

-- ============================================================================
-- End of Fulo.AI schema. No seed data is included on purpose — the app creates
-- its own rows as users sign up and chat.
-- ============================================================================
