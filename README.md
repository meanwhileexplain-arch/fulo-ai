# Fulo.AI — Free, Unlimited AI Chat (ChatGPT & Claude Alternative)

**Fulo.AI is a free, unlimited AI chat — like ChatGPT and Claude — for chatting, writing, learning, coding, generating images and voice. Free for lifetime, no daily limits, no card needed.**

Chat about anything, search the web with sources, generate images in 25 styles, edit a photo keeping the same face, use full-screen voice mode, run deep research, and save chats in projects with scheduled tasks. It is **free for users, with no paid plans and no usage cap** — sign up with email and OTP, and your chats stay private to your account.

**Live:** https://fulo-ai.onrender.com — **Developed by Sahil Khan from Hojai, Assam — Instagram [@is4hiil](https://www.instagram.com/is4hiil)**

---

## Deployment Guide

This guide takes you from this folder to a free public link, step by step. No custom domain, no payment, no coding needed from you — only creating free accounts and copying/pasting keys.

**Time needed:** about 1–2 hours the first time (most of it is waiting for accounts and copy-pasting).

---

## What you need before you start

- A computer with this `atlas-public` folder on it.
- A Gmail account (for OTP emails and for signing in to Google services).
- A GitHub account (free) — created in Step A.
- A phone, to test the final link like a real user.

---

## Step A — Put the code on GitHub (free)

1. Go to [github.com](https://github.com) and create a free account (or sign in).
2. Click **New repository**, name it `fulo-ai`, leave it **Public**, and create it.
3. On your computer, open a terminal in the `atlas-public` folder and run:
   - `git init`
   - `git add .`
   - `git commit -m "Fulo.AI - first version"`
   - `git branch -M main`
   - `git remote add origin https://github.com/YOUR-USERNAME/fulo-ai.git` (replace `YOUR-USERNAME` with your GitHub username)
   - `git push -u origin main`
   - GitHub will ask for your username and a **Personal Access Token** as the password — create one at GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic), with `repo` permission, and paste it as the password.
4. Check on github.com that your files are there (`server/`, `client/`, `db/schema.sql`, `render.yaml`, `README.md`).

> If the terminal steps feel hard, use **GitHub Desktop** (free app): add the `atlas-public` folder, commit, and publish to GitHub with clicks instead.

---

## Step B — Create the free database on Neon and run the schema

1. Go to [neon.tech](https://neon.tech) and sign up free (you can sign in with GitHub).
2. Create a new project (name it `fulo-ai`), pick the nearest region.
3. In the Neon dashboard, open **Connection Details** and copy the connection string. It looks like:
   `postgres://your-user:your-password@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/fulo?sslmode=require`
   Keep this safe — it is a password. Never post it publicly.
4. In the Neon dashboard, open the **SQL Editor**, open the file `db/schema.sql` from this folder, copy all of it, paste it into the editor, and press **Run**.
5. You should see success messages and a list of empty tables: `users`, `otp_codes`, `sessions`, `conversations`, `messages`, `user_settings`, `projects`, `project_files`, `tasks`, `plugins`, `user_plugins`, `web_search_results`, `image_edits`. No real data is in them yet — users and chats appear automatically when people sign up.

---

## Step C — Deploy on Render (free) from the GitHub repo

1. Go to [render.com](https://render.com) and sign up free (you can sign in with GitHub).
2. In the Render dashboard, click **New → Blueprint**, connect your GitHub account, and select the `fulo-ai` repo.
3. Render reads `render.yaml` from the repo and shows one web service called `fulo-ai`, plan **Free**. Click **Apply**.
4. Render builds the app. The **first build takes a few minutes**. It will show an error about missing environment variables — that is expected; continue to the next step.
5. Open the service → **Environment**, and add each variable (the values come from Steps B, D and E):
   - `DATABASE_URL` — the Neon connection string from Step B.
   - `GEMINI_API_KEY` — from Step D.
   - `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM_ADDRESS` — from Step E.
   - `PUBLIC_URL` — your Render URL, e.g. `https://fulo-ai.onrender.com` (Render shows it at the top of the service page; copy it and paste it here).
6. Click **Save**, then **Manual Deploy → Deploy latest commit**. Wait until the status says **Live**.
7. Open your public URL in a browser. You should see the Fulo.AI login / signup page.

---

## Step D — Get a free Gemini API key (Google AI Studio)

1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Gmail account.
2. Click **Create API key** (create a new project if it asks). Copy the key — it starts with `AIza...`.
3. In Render (service → Environment), set `GEMINI_API_KEY` to this key and redeploy.
4. This key powers chat, image generation and same-face image editing. The free tier is enough to start.

---

## Step E — Set up Gmail OAuth so OTP emails can be sent

Fulo.AI sends the 6-digit signup/login code by email from your Gmail account. Google needs an OAuth setup for that — it is free, but it has a few steps. Do them once.

1. Go to [Google Cloud Console](https://console.cloud.google.com) and sign in with the same Gmail account.
2. Create a new project (name it `Fulo.AI Email`).
3. Left menu → **APIs & Services → Library**, search **Gmail API**, click it and press **Enable**.
4. Left menu → **APIs & Services → Credentials** → **Create Credentials → OAuth client ID**.
   - If it asks, first configure the **OAuth consent screen**: choose **External**, fill in the app name `Fulo.AI`, your email, and save. On the consent screen, under **Test users**, add your own Gmail address.
   - Application type: **Desktop app**. Create it.
5. Copy the **Client ID** and **Client secret** → these are `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` in Render.
6. Get a **refresh token** (a long-lived token so Fulo.AI can send mail without asking you every time):
   - Go to the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/).
   - Click the gear icon (settings) → tick **Use your own OAuth credentials** → paste your Client ID and Client secret.
   - In the left list, find **Gmail API v1**, tick `https://mail.google.com/`, click **Authorize APIs**, sign in with your Gmail, and allow.
   - Click **Exchange authorization code for tokens**. Copy the **Refresh token** → this is `GMAIL_REFRESH_TOKEN` in Render.
   - `GMAIL_FROM_ADDRESS` is your Gmail address itself.
7. Save all four values in Render → Environment, then redeploy.

> **Later alternative (not now):** if OTP mail keeps landing in Spam, the permanent fix is a verified domain with Resend (a paid domain + Resend account). That costs money, so it is **not** part of this free setup — it is only an option for later.

---

## Step F — Smoke-test the public link from a real phone

Do this on your phone, on mobile data (not your home Wi-Fi), exactly like a new user would:

1. Open your public URL: `https://fulo-ai.onrender.com`
   - **First load can take 30–60 seconds** — the free service was asleep. That is normal (see Limits). Just wait; do not refresh again and again.
2. Tap **Sign up**, enter your name, email and a password.
3. Check your email for the 6-digit code. If it is not in the inbox, check **Spam** (see Limits). Enter the code.
4. You should land on the chat screen with the welcome message from Fulo.AI.
5. Send a chat message — you should get a real answer.
6. Try **web search** (ask about today's news) and try **generating an image**.
7. Close the app, open it again, and check your chat is still saved in the sidebar.
8. If any step fails, note exactly where it stopped and what the screen showed — that is what we need to fix it.

---

## Step G — Put the link in the Reborn Relics Facebook bio

1. Open Facebook → your page **Reborn Relics** → **Edit profile / Edit Page info**.
2. In the bio / website field, add the public link, for example:
   `Try Fulo.AI — my free AI chat app: https://fulo-ai.onrender.com`
3. Save, then open the page from another account (or ask a friend) and check the link opens Fulo.AI.

---

## Honest limits of this free setup — please read

- **Render free sleeps after 15 minutes idle.** The first visit after a sleep takes about 30–60 seconds to wake up. After that it is fast. There is no way to keep it awake for free.
- **One free web service only.** This setup uses that one service for the whole app.
- **Neon free tier has limits** (small storage and a limited number of compute hours). It is enough to start; if Fulo.AI grows big, the database will need a paid plan later.
- **Gemini free tier has provider-side rate limits** (Google limits how many AI requests a free key can make in a short time). Fulo.AI itself does **not** impose any daily cap — it stays free and unlimited, exactly like the current Fulo.AI. But if many people use it at the same time, Google may temporarily slow or refuse requests until the limit resets. That is Google's limit, not Fulo.AI's.
- **OTP mail from a personal Gmail may land in Spam.** If a user cannot find the code: check Spam, tap **Report as not spam**, and add the sender address to contacts. A verified domain fixes this permanently, but that is a later paid step, not part of this free setup.
- **Video generation is NOT connected.** Fulo.AI has a video option in the menu, but it does not generate real videos yet — it honestly says so and gives a written plan instead of a fake video. Connecting real video generation needs a separate video API and is a future piece of work, not part of this deployment.
- **No persistent disk on Render free.** Uploaded images are not kept on the server — they must go to object storage (see `.env.example`). Anything saved only on the server disk disappears on restart.
- **No automatic database backups on free tiers.** Export/backup the Neon database yourself from time to time (Neon dashboard → Backups / branches) until a paid plan is in place.

---

## What you (Jeri) must provide yourself

- Your GitHub, Neon, Render and Google accounts (all free).
- The Gemini API key (Step D) and the Gmail OAuth values (Step E).
- The Facebook bio edit (Step G).
- Testing from your own phone (Step F).

## What is NOT included in this setup

- No custom domain purchase (the link is `https://fulo-ai.onrender.com`).
- No paid plans, no payment setup, no Razorpay/Stripe for Fulo.AI (Fulo.AI is free for users).
- No Resend account or verified domain (only a later option — see Step E).
- No real video generation (see Limits).
- No account creation or spending by the assistant — every account above is created by you.

---

## Files in this folder

| File / folder | What it is |
|---|---|
| `server/` | The Fulo.AI backend (Node) — API, auth, OTP mail, Gemini calls. |
| `client/` | The Fulo.AI frontend — the chat pages users see. |
| `db/schema.sql` | The database tables. Run once on Neon (Step B). |
| `render.yaml` | Tells Render how to build and run Fulo.AI. |
| `.env.example` | List of every setting the app needs, with empty values. Copy to `.env` locally; on Render, set them in the dashboard. |
| `.gitignore` | Keeps secrets and build folders out of GitHub. |
| `README.md` | This guide. |
