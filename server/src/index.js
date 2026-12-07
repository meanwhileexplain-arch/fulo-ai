// Fulo.AI server — entry point.
// Node.js + Express + PostgreSQL. Run with: npm install && npm start
// Listens on process.env.PORT (default 3000).
//
// Auth is required for all chat/image/data routes — no guest chat. Unauthed
// requests get 401 "Please sign up first to chat with Fulo.AI".
// Fulo.AI is free and UNLIMITED: there is deliberately NO daily usage cap
// anywhere in this codebase (confirmed by the user, 2026-12-06).
const express = require('express');
const path = require('path');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');

const config = require('./config');
const { initDb } = require('./db');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const chatRoutes = require('./routes/chat');
const conversationRoutes = require('./routes/conversations');
const imageRoutes = require('./routes/images');
const researchRoutes = require('./routes/research');
const projectRoutes = require('./routes/projects');
const taskRoutes = require('./routes/tasks');
const pluginRoutes = require('./routes/plugins');
const exploreRoutes = require('./routes/explore');
const videoRoutes = require('./routes/video');
const healthRoutes = require('./routes/health');

const app = express();

// Behind Render's proxy (and any reverse proxy): trust the first proxy so
// req.ip and rate-limiting see the real client IP, and express-rate-limit
// stops logging the X-Forwarded-For "trust proxy" ValidationError.
app.set('trust proxy', 1);

// CORS: allow the Fulo.AI front-end origin(s). Set FRONTEND_ORIGIN in production
// (comma-separated allowed). Defaults to permissive local dev.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(cors({
  origin: allowedOrigins.length ? allowedOrigins : true,
  credentials: true,
}));
// 10 MB: reference photos are sent as base64 data URLs in the profile
// body (up to 4 photos × 400 KB ≈ 2.1 MB of JSON) — the old 1 MB limit
// would reject a full set before route validation ever saw it.
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

// Basic abuse protection on the auth endpoints only (NOT a usage cap — this
// only slows brute-force OTP/password guessing).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_requests', message: 'Too many attempts. Please wait a few minutes and try again.' },
});
app.use('/api/auth', authLimiter);

// Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/research', researchRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/plugins', pluginRoutes);
app.use('/api/explore', exploreRoutes);
app.use('/api/video', videoRoutes);

// Serve the built React front-end (client/dist) from this same service,
// so the public link opens the Fulo.AI app, not just the API.
// The client is built during the Render build step (see render.yaml).
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(clientDist, 'index.html'));
});

// 404 for unknown API paths
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'not_found', message: 'Unknown API endpoint.' });
});

// Central error handler — never leaks stack traces or secrets to clients.
app.use((err, req, res, next) => {
  console.error('[error]', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'file_too_large', message: 'Photo is too large (max 10 MB).' });
  }
  if (err.message && err.message.startsWith('Only JPG')) {
    return res.status(400).json({ error: 'invalid_file', message: err.message });
  }
  const status = err.status && Number.isInteger(err.status) ? err.status : 500;
  res.status(status).json({
    error: err.code || 'server_error',
    message: status === 500
      ? 'Something went wrong on the server. Please try again.'
      : err.message,
  });
});

async function start() {
  if (!config.dbConfigured) {
    console.error('FATAL: DATABASE_URL is not set. Copy .env.example to .env and fill it in (see server/README.md).');
    process.exit(1);
  }
  if (!config.sessionSecret) {
    console.warn('WARNING: SESSION_SECRET is not set. Sessions will not be secure — set it in .env before going live.');
  }
  await initDb();
  app.listen(config.port, () => {
    console.log(`Fulo.AI server listening on port ${config.port}`);
    console.log(`  Gemini: ${config.geminiConfigured ? 'configured' : 'NOT configured (chat/images will return an honest error)'}`);
    console.log(`  Gmail:  ${config.gmailConfigured ? 'configured' : 'NOT configured (OTP email will return email_not_configured)'}`);
    console.log('  Limits: none — Fulo.AI is free and unlimited');
  });
}

start().catch((err) => {
  console.error('FATAL: server failed to start:', err.message);
  process.exit(1);
});
