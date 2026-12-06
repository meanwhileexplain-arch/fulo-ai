# Fulo.AI Server — Backend

Standalone, deployable backend for **Fulo.AI**, an AI chat app like ChatGPT.
Node.js (v20+) + Express + PostgreSQL. Plain JavaScript, no build step.

Fulo.AI is **free and unlimited** — there is deliberately no daily usage cap
anywhere in this code (no message limit, no image limit, no 429 limit
response). That was confirmed by the owner on 2026-12-06 and must stay that
way.

## Quick start

```bash
cd server
npm install
cp .env.example .env   # fill in your own values (see below)
npm start              # listens on $PORT (default 3000)
```

`npm run dev` runs with `--watch` for development.

The server will not start without `DATABASE_URL`. Chat, images and research
still boot without a Gemini key, but those endpoints return an honest
`503 …_not_configured` error instead of a fake answer.

## Environment variables

Copy `.env.example` to `.env`. **Never commit a real `.env`, and never paste
real keys into code, chat, or this README.** All values below are placeholders.

| Variable | What it is for | Where to get it |
|---|---|---|
| `PORT` | Port the server listens on (default `3000`). Hosts like Render/Railway set this themselves. | Your hosting provider, or any free port locally. |
| `NODE_ENV` | `development` / `production`. | You set it. |
| `SESSION_SECRET` | Random string used to sign session tokens. Generate one, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Required in production. | Generate it yourself. |
| `DATABASE_URL` | PostgreSQL connection string, e.g. `postgres://user:pass@host:5432/fulo`. Tables are created automatically on boot. | Local Postgres, or a free hosted tier: Neon (neon.tech), Supabase (supabase.com), Railway (railway.app). |
| `GEMINI_API_KEY` | Google Gemini API key — powers chat replies, image generation/editing, and research reports. Model: `gemini-flash-latest` (chat), `gemini-2.5-flash-image` (images). | Google AI Studio: https://aistudio.google.com/app/apikey (free tier available). |
| `GEMINI_CHAT_MODEL` | Optional override for the chat model (default `gemini-flash-latest`). | — |
| `GEMINI_IMAGE_MODEL` | Optional override for the image model (default `gemini-2.5-flash-image`). | — |
| `GMAIL_CLIENT_ID` | OAuth2 client ID for sending OTP emails via the Gmail API. | Google Cloud Console → APIs & Services → Credentials: https://console.cloud.google.com/apis/credentials (create an OAuth 2.0 Client ID; enable the Gmail API). |
| `GMAIL_CLIENT_SECRET` | OAuth2 client secret (same credential as above). | Same place as `GMAIL_CLIENT_ID`. |
| `GMAIL_REFRESH_TOKEN` | OAuth2 refresh token for the Gmail account that sends the OTPs. | Generated once via the OAuth2 consent flow for that account (e.g. with Google's OAuth 2.0 Playground, https://developers.google.com/oauthplayground, scope `https://www.googleapis.com/auth/gmail.send`). |
| `GMAIL_SENDER` | The Gmail address OTPs are sent FROM, e.g. `fulo-ai@example.com`. Must be the account the refresh token belongs to. | Your Gmail address. |
| `SEARCH_API_KEY` | Optional. Reserved for a future search-API key; web search currently uses Bing HTML results (no key needed, best-effort). | Not needed today. |
| `FRONTEND_ORIGIN` | Optional, comma-separated origins allowed by CORS (e.g. `https://fulo-ai.example.com`). If unset, any origin is allowed (fine for local dev only). | Your front-end's deployed URL. |

## API endpoints

Base URL: `http://localhost:3000/api`. All responses are JSON.
Authenticated routes need `Authorization: Bearer <token>` (returned by
signup/login). Unauthenticated requests return
`401 { "error": "unauthenticated", "message": "Please sign up first to chat with Fulo.AI" }`.
There is **no guest chat**.

### Health

| Method & path | Description |
|---|---|
| `GET /api/health` | Server status, DB connectivity, which providers are configured. No auth. |

### Auth — `/api/auth`

| Method & path | Body | Description |
|---|---|---|
| `POST /request-otp` | `{ email }` | Validates email format, generates a 6-digit OTP (only its SHA-256 hash is stored, 10-min expiry, max 5 attempts) and emails it via Gmail. If Gmail is not configured returns `{ emailQueued: false, error: "email_not_configured" }` — the code is **never** returned or logged. |
| `POST /verify-otp` | `{ email, code }` | Verifies the OTP hash. |
| `POST /signup` | `{ email, code, name, password }` | Creates the user only after a verified OTP. bcrypt password hash. Returns `{ user, token }` and seeds the user's first conversation with the Fulo.AI welcome message. |
| `POST /login` | `{ email, password }` | Returns `{ user, token }`. |
| `POST /logout` | — | Revokes the current session token. |
| `GET /me` | — | The signed-in user. |

On signup the server creates a first conversation titled "Welcome to Fulo.AI"
containing the auto welcome message from Fulo.AI, which says Fulo.AI was created
and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ, Instagram @is4hiil, and that the user
can now chat like ChatGPT. (Exact text in `src/lib/helpers.js`.)

### User / onboarding — `/api/user`

| Method & path | Description |
|---|---|
| `GET /profile` | Signed-in user's profile. |
| `POST /profile` | Update onboarding data: `name`, optional `birthday`, `ageConfirmed` (18+), optional `interests[]`, `onboardingDone`. |
| `GET /export` | All of the user's data as JSON (user, conversations, messages, projects, tasks, installed plugins). |
| `DELETE /account` | Deletes the user and everything of theirs (cascades). |

### Chat — `/api/chat`

| Method & path | Body | Description |
|---|---|---|
| `POST /` | `{ conversationId?, message, mode? }` | `mode`: `chat` (default), `study` (tutor — asks questions, does not give the answer directly), `think` (deeper reasoning). If the message asks about news/trends/current events, a real web search runs and the reply is grounded in the returned sources. Returns `{ conversationId, reply, sources[], mode }`. If Gemini is not configured: honest `503 ai_not_configured`, never a fake canned answer. |

### Conversations — `/api/conversations`

| Method & path | Description |
|---|---|
| `GET /` | List the user's conversations, newest first. |
| `POST /` | Create an empty conversation `{ title? }`. |
| `GET /:id` | Conversation + its messages. |
| `DELETE /:id` | Delete a conversation and its messages. |
| `POST /:id/branch` | Copy the conversation (optionally up to `messageIndex`) into a new conversation to take a different direction. |
| `POST /:id/temp` | Temporary chat: `{ message, mode? }` — returns a reply but **writes nothing to the DB** (neither the message nor the reply is stored). |

### Images — `/api/images`

| Method & path | Description |
|---|---|
| `GET /styles` | The 8 style tiles (Anime reaction GIF, Aerial view, Collector's tin, '80s flashback, Caricature, Sketch, Stickers, Photo booth). Each returns its preset prompt text — tiles insert the prompt, they do not generate directly. |
| `POST /generate` | `{ prompt, style? }` — expands the short prompt into a detailed brief server-side, then calls the Gemini image model. Returns `{ image: { mimeType, dataUrl }, expandedPrompt }`. Honest `503 image_not_configured` if no key. |
| `POST /edit` | Multipart: `photo` (JPG/PNG/WebP/GIF, max 10 MB) + `instruction` text. Keeps the SAME person/face/pose/background and applies only the requested change. If the model returns no image, returns an honest error instead of a wrong image. |

### Deep research — `/api/research`

| Method & path | Description |
|---|---|
| `POST /` | `{ question }` — multi-step web search (question + follow-up angles), then Gemini writes a cited report grounded in the sources. Returns `{ question, report, sources[] }`. If Gemini is missing, the sources are still returned with an honest note and no fake report. |

### Projects & tasks

| Method & path | Description |
|---|---|
| `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/:id` | Project CRUD (per user). |
| `GET/POST /api/tasks`, `GET/PUT/DELETE /api/tasks/:id` | Task CRUD (per user). `schedule` is a free-form field (e.g. `daily 09:00` or a cron string); tasks can link to a project and be marked done. Note: the server stores schedules but does **not** run background reminders yet — that is future work, not a hidden feature. |

### Plugins & Explore

| Method & path | Description |
|---|---|
| `GET /api/plugins` | Plugin catalogue with categories (Popular, Productivity, Creativity, Developer Tools, Travel) and per-user installed flags. |
| `POST /api/plugins/:id/install` | Install a plugin for the user. |
| `POST /api/plugins/:id/uninstall` | Uninstall. |
| `GET /api/explore` | Custom GPTs (Fulo.AI Tutor, Thinker, Writer, News, Coder, Chef) and Skills (image styles, same-face edit, deep research, rust-restoration video plan, web search). |

### Video — `/api/video`

| Method & path | Description |
|---|---|
| `GET /` | **Honest endpoint.** Returns `{ connected: false, message: "Video generation is not connected yet", plan: {…} }` — a written video-plan outline (including a Reborn Relics rust-restoration example). No video is ever faked. |

### Voice

Replies are plain text; read-aloud is handled client-side (Web Speech API).
No server TTS is needed.

## Data model (PostgreSQL)

Tables are created automatically on boot (`src/db.js`): `users`, `otps`
(SHA-256 hashes only), `sessions` (token hashes only), `conversations`,
`messages`, `projects`, `tasks`, `plugin_installs`. All user data is
per-user and deleted on account deletion.

## What is honest / stubbed (not faked)

- **No Gemini key** → chat/images/research return clear `503` errors, never
  canned "AI" answers or stock images.
- **No Gmail configured** → OTP requests return `email_not_configured`; the
  code is never returned in the response.
- **Video** → not connected; the endpoint returns a plan, never a fake video.
- **Plugins** → catalogue + install records only; plugins do not yet execute
  third-party calls.
- **Tasks** → schedules are stored, not executed; no background reminder
  runner yet.
- **Web search** → Bing HTML results, best-effort and rate-limited;
  if it fails, chat says so instead of inventing facts.
- **No usage caps** → free and unlimited by design. Do not add any.
