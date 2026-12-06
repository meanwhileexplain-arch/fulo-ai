# Fulo.AI — client

Standalone deployable frontend for Fulo.AI, an AI chat app like ChatGPT.
React + Vite, plain JavaScript. No API keys in this client — it talks to
the Fulo.AI backend only via `fetch` to `/api`.

## Run

```bash
npm install
npm run dev      # http://localhost:5173 — /api is proxied to http://localhost:3001
npm run build    # outputs static files to dist/
npm run preview  # serve the production build locally
```

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_URL` | same origin | Backend origin, e.g. `https://fulo-ai.example.com`. Leave unset when the backend serves these static files. |
| `VITE_API_PROXY_TARGET` | `http://localhost:3001` | Backend origin used by the Vite dev proxy for `/api`. |

## How it works

- **Login wall:** no guest chat. Sending a message, tapping a suggestion,
  or opening Images / Plugins / Settings while logged out shows
  “Please sign up first to chat with Fulo.AI” and opens the auth flow.
- **Auth:** one combined “Log in or sign up” page (Google / Apple /
  Microsoft via the backend, or email). Email gets a 6-digit OTP
  (“Check your inbox”), then 3-step onboarding (name + password,
  birthday + 18+, optional interests). No phone signup.
- **Chat:** sidebar, “Where should we begin?”, composer “Ask Fulo.AI”
  with + / @ menus, mic dictation, voice mode, Temporary Chat,
  suggestions, “Surprise me”, sources under web-search replies,
  Copy / Share / Read aloud / like-dislike on replies.
  Composer drafts persist in `localStorage` across navigation/reload.
- **Pages:** Images (8 style tiles + same-face photo upload), Plugins,
  Deep research, Video, Projects (+ Tasks), Study mode, Canvas,
  Explore (custom GPTs / Skills), Settings (Account, Personalization
  with Memory/Forget, Privacy center with Export Data & Delete
  Account, Tools & extensions), Plans (everything is free for now).
- **Honest limits:** video generation is not connected — the Video
  page says so and returns a written video plan instead of faking a
  video. The @ menu “OpenAI Platform” entry explains Fulo.AI runs on
  Muse’s built-in AI in the demo / Gemini in the public build.
  **There is no daily usage limit — Fulo.AI is free and unlimited.**
- **Signup welcome:** after signup the first chat already contains
  Fulo.AI’s auto welcome message crediting creator
  ꜱᴀʜɪʟ~ᴋʜᴀɴ, Instagram @is4hiil.

## Production

The backend serves `dist/` as static files, or deploy `dist/` to any
static host and set `VITE_API_URL` to the backend origin at build time.
