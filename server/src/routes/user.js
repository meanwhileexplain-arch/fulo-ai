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

// POST /api/user/profile { name?, birthday?, ageConfirmed?, interests?, onboardingDone?,
//   nickname?, customInstructions?, personality?, appLanguage?, appearance?,
//   accentColor?, visualAnswers?, memoryEnabled?, personalized?,
//   homepageSuggestions?, locationEnabled?, referencePhotos? }
router.post('/profile', async (req, res, next) => {
  try {
    const { name, birthday, ageConfirmed, interests, onboardingDone,
      nickname, customInstructions, personality, appLanguage, appearance,
      accentColor, visualAnswers, memoryEnabled, personalized,
      homepageSuggestions, locationEnabled, referencePhotos } = req.body;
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

    // ChatGPT-parity profile fields.
    if (typeof nickname === 'string') {
      const n = nickname.trim();
      if (n.length > 100) return res.status(400).json({ error: 'invalid_nickname', message: 'Nickname must be 100 characters or fewer.' });
      updates.push(`nickname = $${i++}`); values.push(n);
    }
    if (typeof customInstructions === 'string') {
      if (customInstructions.length > 2000) return res.status(400).json({ error: 'invalid_custom_instructions', message: 'Custom instructions must be 2,000 characters or fewer.' });
      updates.push(`custom_instructions = $${i++}`); values.push(customInstructions);
    }
    const PERSONALITIES = ['default', 'friendly', 'professional', 'concise', 'playful'];
    if (personality !== undefined) {
      if (!PERSONALITIES.includes(personality)) return res.status(400).json({ error: 'invalid_personality', message: 'Personality must be one of: default, friendly, professional, concise, playful.' });
      updates.push(`personality = $${i++}`); values.push(personality);
    }
    const APP_LANGUAGES = ['system', 'en', 'hi', 'hinglish'];
    if (appLanguage !== undefined) {
      if (!APP_LANGUAGES.includes(appLanguage)) return res.status(400).json({ error: 'invalid_app_language', message: 'Language must be one of: system, en, hi, hinglish.' });
      updates.push(`app_language = $${i++}`); values.push(appLanguage);
    }
    const APPEARANCES = ['system', 'light', 'dark'];
    if (appearance !== undefined) {
      if (!APPEARANCES.includes(appearance)) return res.status(400).json({ error: 'invalid_appearance', message: 'Appearance must be one of: system, light, dark.' });
      updates.push(`appearance = $${i++}`); values.push(appearance);
    }
    const ACCENT_COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'teal'];
    if (accentColor !== undefined) {
      if (!ACCENT_COLORS.includes(accentColor)) return res.status(400).json({ error: 'invalid_accent_color', message: 'Accent colour must be one of: blue, green, purple, orange, pink, teal.' });
      updates.push(`accent_color = $${i++}`); values.push(accentColor);
    }
    const boolFields = [
      ['visualAnswers', 'visual_answers', visualAnswers],
      ['memoryEnabled', 'memory_enabled', memoryEnabled],
      ['personalized', 'personalized', personalized],
      ['homepageSuggestions', 'homepage_suggestions', homepageSuggestions],
      ['locationEnabled', 'location_enabled', locationEnabled],
    ];
    for (const [field, column, value] of boolFields) {
      if (value !== undefined) {
        if (typeof value !== 'boolean') return res.status(400).json({ error: 'invalid_' + field, message: `${field} must be true or false.` });
        updates.push(`${column} = $${i++}`); values.push(value);
      }
    }
    if (referencePhotos !== undefined) {
      if (!Array.isArray(referencePhotos)) return res.status(400).json({ error: 'invalid_reference_photos', message: 'Reference photos must be a list of images.' });
      if (referencePhotos.length > 4) return res.status(400).json({ error: 'too_many_reference_photos', message: 'At most 4 reference photos are allowed.' });
      for (const photo of referencePhotos) {
        if (typeof photo !== 'string' || !/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(photo)) {
          return res.status(400).json({ error: 'invalid_reference_photo', message: 'Each reference photo must be a data:image/* URL.' });
        }
        const b64 = photo.slice(photo.indexOf(',') + 1);
        const bytes = Buffer.from(b64, 'base64').length;
        if (bytes > 400 * 1024) return res.status(400).json({ error: 'reference_photo_too_large', message: 'Each reference photo must be 400 KB or smaller.' });
      }
      updates.push(`reference_photos = $${i++}`); values.push(JSON.stringify(referencePhotos));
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

// Memories — facts the user asked Fulo.AI to remember (see chat route
// auto-capture) plus ones added here directly. Private per user.
// GET /api/user/memories — newest first.
router.get('/memories', async (req, res, next) => {
  try {
    const db = getPool();
    const { rows } = await db.query(
      'SELECT id, content, created_at FROM memories WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ memories: rows.map((m) => ({ id: m.id, content: m.content, createdAt: m.created_at })) });
  } catch (err) { next(err); }
});

// POST /api/user/memories { content } — 1..500 chars.
router.post('/memories', async (req, res, next) => {
  try {
    const content = String(req.body.content || '').trim();
    if (!content || content.length > 500) {
      return res.status(400).json({ error: 'invalid_memory', message: 'Memory must be between 1 and 500 characters.' });
    }
    const db = getPool();
    const { rows } = await db.query(
      'INSERT INTO memories (user_id, content) VALUES ($1, $2) RETURNING id, content, created_at',
      [req.user.id, content]
    );
    const m = rows[0];
    res.status(201).json({ memory: { id: m.id, content: m.content, createdAt: m.created_at } });
  } catch (err) { next(err); }
});

// DELETE /api/user/memories — delete all of this user's memories.
router.delete('/memories', async (req, res, next) => {
  try {
    const db = getPool();
    const { rowCount } = await db.query('DELETE FROM memories WHERE user_id = $1', [req.user.id]);
    res.json({ ok: true, deleted: rowCount });
  } catch (err) { next(err); }
});

// DELETE /api/user/memories/:id — delete one memory (404 if not theirs).
router.delete('/memories/:id', async (req, res, next) => {
  try {
    const db = getPool();
    const { rowCount } = await db.query(
      'DELETE FROM memories WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'not_found', message: 'Memory not found.' });
    res.json({ ok: true });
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
