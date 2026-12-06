// User profile / onboarding.
// After OTP signup the user completes 3 steps, saved on the user row:
//   1. name (already collected at signup, editable here)
//   2. optional birthday + age confirmation (18+)
//   3. optional interests
// All data is per-user and private; export/delete live in the same router.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth, revokeAllSessions } = require('../middleware/auth');
const { publicUser } = require('../lib/helpers');

const router = express.Router();
router.use(requireAuth);

function ageFromBirthday(birthday) {
  const b = new Date(birthday);
  const now = new Date();
  let age = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
  return age;
}

// GET /api/user/profile
router.get('/profile', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// POST /api/user/profile { name?, birthday?, ageConfirmed?, interests?, onboardingDone? }
router.post('/profile', async (req, res, next) => {
  try {
    const { name, birthday, ageConfirmed, interests, onboardingDone } = req.body;
    const updates = [];
    const values = [];
    let i = 1;

    if (typeof name === 'string') {
      const n = name.trim();
      if (!n || n.length > 100) return res.status(400).json({ error: 'invalid_name', message: 'Please enter a valid name.' });
      updates.push(`name = $${i++}`); values.push(n);
    }
    if (birthday !== undefined) {
      if (birthday === null || birthday === '') {
        updates.push(`birthday = NULL`);
      } else {
        const d = new Date(birthday);
        if (isNaN(d) || d > new Date()) {
          return res.status(400).json({ error: 'invalid_birthday', message: 'Please enter a valid birthday in the past.' });
        }
        updates.push(`birthday = $${i++}`); values.push(birthday);
      }
    }
    if (typeof ageConfirmed === 'boolean') {
      // Age confirmation means "I confirm I am 18 or older". If a birthday is
      // on file, it must agree; otherwise trust the explicit confirmation.
      if (ageConfirmed && birthday) {
        if (ageFromBirthday(birthday) < 18) {
          return res.status(400).json({ error: 'under_18', message: 'You must be 18 or older to use Fulo.AI.' });
        }
      }
      updates.push(`age_confirmed = $${i++}`); values.push(ageConfirmed);
    }
    if (Array.isArray(interests)) {
      const clean = interests.filter((x) => typeof x === 'string').map((x) => x.trim()).filter(Boolean).slice(0, 20);
      updates.push(`interests = $${i++}`); values.push(clean);
    }
    if (typeof onboardingDone === 'boolean') {
      updates.push(`onboarding_done = $${i++}`); values.push(onboardingDone);
    }

    if (!updates.length) return res.status(400).json({ error: 'nothing_to_update', message: 'No profile fields were provided.' });

    updates.push('updated_at = now()');
    values.push(req.user.id);
    const db = getPool();
    const { rows } = await db.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${i} RETURNING *`,
      values
    );
    res.json({ user: publicUser(rows[0]) });
  } catch (err) { next(err); }
});

// GET /api/user/export — everything Fulo.AI stores about this user, as JSON.
router.get('/export', async (req, res, next) => {
  try {
    const db = getPool();
    const uid = req.user.id;
    const [user, conversations, messages, projects, tasks, plugins] = await Promise.all([
      db.query('SELECT id, email, name, birthday, age_confirmed, interests, onboarding_done, created_at, updated_at FROM users WHERE id = $1', [uid]),
      db.query('SELECT * FROM conversations WHERE user_id = $1 ORDER BY created_at', [uid]),
      db.query(`SELECT m.* FROM messages m JOIN conversations c ON c.id = m.conversation_id
                WHERE c.user_id = $1 ORDER BY m.created_at`, [uid]),
      db.query('SELECT * FROM projects WHERE user_id = $1 ORDER BY created_at', [uid]),
      db.query('SELECT * FROM tasks WHERE user_id = $1 ORDER BY created_at', [uid]),
      db.query('SELECT plugin_id, installed_at FROM plugin_installs WHERE user_id = $1', [uid]),
    ]);
    res.json({
      exportedAt: new Date().toISOString(),
      user: user.rows[0],
      conversations: conversations.rows,
      messages: messages.rows,
      projects: projects.rows,
      tasks: tasks.rows,
      installedPlugins: plugins.rows,
    });
  } catch (err) { next(err); }
});

// DELETE /api/user/account — delete the user and everything of theirs.
// Cascades remove sessions, conversations, messages, projects, tasks, plugins.
router.delete('/account', async (req, res, next) => {
  try {
    const db = getPool();
    await db.query('DELETE FROM users WHERE id = $1', [req.user.id]);
    await revokeAllSessions(req.user.id);
    res.json({ ok: true, message: 'Your account and all your data have been deleted.' });
  } catch (err) { next(err); }
});

module.exports = router;
