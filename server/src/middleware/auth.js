// Session handling + auth middleware.
// Sessions are opaque random tokens: the token itself is only ever sent to the
// user once (in the login/signup response); the DB stores only its SHA-256
// hash. Tokens live 30 days. No guest chat: every protected route requires a
// valid Bearer token, otherwise 401 "Please sign up first to chat with Fulo.AI".
const crypto = require('crypto');
const config = require('../config');
const { getPool } = require('../db');

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Create a session row and return the plain token (shown to the user once).
async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const db = getPool();
  await db.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + ($3 || ' milliseconds')::interval)`,
    [userId, hashToken(token), String(SESSION_TTL_MS)]
  );
  return token;
}

async function revokeSession(token) {
  if (!token) return;
  await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

async function revokeAllSessions(userId) {
  await getPool().query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}

async function getUserFromToken(token) {
  if (!token) return null;
  const db = getPool();
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.name, u.birthday, u.age_confirmed, u.interests,
            u.onboarding_done, u.created_at,
            u.nickname, u.custom_instructions, u.personality, u.app_language,
            u.appearance, u.accent_color, u.visual_answers, u.homepage_suggestions,
            u.location_enabled, u.reference_photos, u.memory_enabled, u.personalized
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)]
  );
  return rows[0] || null;
}

function extractToken(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  // Cookie fallback (set by the client if it prefers cookies).
  if (req.cookies && req.cookies.fulo_token) return req.cookies.fulo_token;
  return null;
}

// Middleware: require a valid session. Attaches req.user.
async function requireAuth(req, res, next) {
  try {
    const user = await getUserFromToken(extractToken(req));
    if (!user) {
      return res.status(401).json({
        error: 'unauthenticated',
        message: 'Please sign up first to chat with Fulo.AI',
      });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { createSession, revokeSession, revokeAllSessions, getUserFromToken, extractToken, requireAuth };
