// Auth routes: OTP email verification + signup/login/logout.
// Flow: request-otp -> (user reads code from their email) -> verify-otp ->
// signup (with verified OTP) -> session token. Login checks the bcrypt hash.
// The OTP code is never returned in a response and never logged.
const express = require('express');
const bcrypt = require('bcrypt');
const { getPool } = require('../db');
const { generateOtp, hashOtp, isValidEmail, hashesEqual, otpTtlMs, otpMaxAttempts } = require('../lib/otp');
const { sendOtpEmail } = require('../lib/mailer');
const { createSession, revokeSession, extractToken, requireAuth } = require('../middleware/auth');
const { publicUser, WELCOME_MESSAGE } = require('../lib/helpers');

const router = express.Router();

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// POST /api/auth/request-otp { email }
router.post('/request-otp', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'invalid_email', message: 'Please enter a valid email address.' });
    }

    const code = generateOtp();
    const db = getPool();
    await db.query(
      `INSERT INTO otps (email, code_hash, expires_at, attempts, verified)
       VALUES ($1, $2, now() + ($3 || ' milliseconds')::interval, 0, FALSE)
       ON CONFLICT (email) DO UPDATE
         SET code_hash = EXCLUDED.code_hash,
             expires_at = EXCLUDED.expires_at,
             attempts = 0, verified = FALSE, created_at = now()`,
      [email, hashOtp(code), String(otpTtlMs)]
    );

    const result = await sendOtpEmail(email, code);
    if (!result.ok) {
      // Honest failure: Gmail not configured (or send failed). The code is
      // NOT returned as a workaround — that would defeat email verification.
      return res.status(503).json({
        emailQueued: false,
        error: result.reason === 'email_not_configured' ? 'email_not_configured' : 'email_send_failed',
        message: result.reason === 'email_not_configured'
          ? 'Email sending is not configured on this server yet. Please ask the administrator to set up Gmail (see server/README.md).'
          : 'The verification email could not be sent. Please try again in a moment.',
      });
    }

    res.json({ emailQueued: true, message: 'A 6-digit code was sent to your email.' });
  } catch (err) { next(err); }
});

// POST /api/auth/verify-otp { email, code }
router.post('/verify-otp', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const code = String(req.body.code || '').trim();
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'invalid_input', message: 'Please enter a valid email and the 6-digit code.' });
    }

    const db = getPool();
    const { rows } = await db.query('SELECT * FROM otps WHERE email = $1', [email]);
    const row = rows[0];
    if (!row) {
      return res.status(400).json({ error: 'otp_not_found', message: 'No code was requested for this email. Please request a new code.' });
    }
    if (row.verified) {
      return res.json({ verified: true, message: 'Email already verified. You can sign up now.' });
    }
    if (new Date(row.expires_at) < new Date()) {
      return res.status(400).json({ error: 'otp_expired', message: 'This code has expired. Please request a new one.' });
    }
    if (row.attempts >= otpMaxAttempts) {
      return res.status(429).json({ error: 'too_many_attempts', message: 'Too many wrong attempts. Please request a new code.' });
    }
    if (!hashesEqual(hashOtp(code), row.code_hash)) {
      await db.query('UPDATE otps SET attempts = attempts + 1 WHERE email = $1', [email]);
      return res.status(400).json({ error: 'otp_wrong', message: 'That code is incorrect. Please try again.' });
    }

    await db.query('UPDATE otps SET verified = TRUE, verified_at = now() WHERE email = $1', [email]);
    res.json({ verified: true, message: 'Email verified. You can sign up now.' });
  } catch (err) { next(err); }
});

// POST /api/auth/signup { email, code, name, password }
// Only succeeds after a verified OTP for this email.
router.post('/signup', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const code = String(req.body.code || '').trim();
    const name = String(req.body.name || '').trim();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'invalid_input', message: 'Please enter a valid email and the 6-digit code.' });
    }
    if (name.length < 1 || name.length > 100) {
      return res.status(400).json({ error: 'invalid_name', message: 'Please enter your name.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'weak_password', message: 'Password must be at least 8 characters.' });
    }

    const db = getPool();
    const otp = await db.query('SELECT * FROM otps WHERE email = $1', [email]);
    const row = otp.rows[0];
    if (!row || !row.verified || !hashesEqual(hashOtp(code), row.code_hash)) {
      return res.status(400).json({ error: 'otp_not_verified', message: 'Please verify your email with the code first.' });
    }
    if (new Date(row.expires_at) < new Date()) {
      return res.status(400).json({ error: 'otp_expired', message: 'This code has expired. Please request a new one.' });
    }

    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length) {
      return res.status(409).json({ error: 'email_taken', message: 'An account with this email already exists. Please log in instead.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const created = await client.query(
        'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING *',
        [email, name, passwordHash]
      );
      const user = created.rows[0];

      // Seed the first conversation with the auto welcome message from
      // Fulo.AI — but only if this user has no conversations at all, so
      // the welcome can never be created twice (idempotent).
      const existingConvs = await client.query(
        'SELECT id FROM conversations WHERE user_id = $1 LIMIT 1',
        [user.id]
      );
      if (!existingConvs.rows.length) {
        const conv = await client.query(
          "INSERT INTO conversations (user_id, title) VALUES ($1, 'Welcome to Fulo.AI') RETURNING id",
          [user.id]
        );
        await client.query(
          "INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'assistant', $2)",
          [conv.rows[0].id, WELCOME_MESSAGE]
        );
      }

      await client.query('DELETE FROM otps WHERE email = $1', [email]);
      await client.query('COMMIT');

      const token = await createSession(user.id);
      res.status(201).json({ user: publicUser(user), token });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) { next(err); }
});

// POST /api/auth/login { email, password }
router.post('/login', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || '');
    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'invalid_input', message: 'Please enter your email and password.' });
    }
    const db = getPool();
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'invalid_credentials', message: 'Email or password is incorrect.' });
    }
    const token = await createSession(user.id);
    res.json({ user: publicUser(user), token });
  } catch (err) { next(err); }
});

// POST /api/auth/logout — revokes the current session token.
router.post('/logout', async (req, res, next) => {
  try {
    await revokeSession(extractToken(req));
    res.json({ ok: true, message: 'Logged out.' });
  } catch (err) { next(err); }
});

// GET /api/auth/me — the signed-in user, or 401.
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

module.exports = router;
