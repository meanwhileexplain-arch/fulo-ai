// ChatGPT-parity server tests (node:test + node:assert, no new deps).
// Pure-function tests always run. DB-backed tests (profile update, pin,
// feedback, memories) run only when DATABASE_URL is set and a test DB is
// reachable; otherwise they print "DB tests skipped (no DATABASE_URL)"
// and the rest still passes.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Load server/.env if present (dev convenience only — never printed).
try { require('dotenv').config({ path: path.join(__dirname, '..', '.env') }); } catch {}

const { buildUserContext, extractMemoryFact } = require('../src/lib/userContext');
const { REPLY_STYLE } = require('../src/lib/replyStyle');
const { parseBingImages } = require('../src/lib/search');
const { expandPrompt } = require('../src/routes/images');

const NEW_SENTENCE = 'For explanations and how-tos, after the direct answer use a short heading and a numbered list with **bold** labels for each point or step.';

// --- memory-capture regex / prefix strip ---------------------------------
test('extractMemoryFact: remember that / remember this / remember / yaad rakhna', () => {
  assert.equal(extractMemoryFact('remember that I like masala chai'), 'I like masala chai');
  assert.equal(extractMemoryFact('Remember this my birthday is 3 March'), 'my birthday is 3 March');
  assert.equal(extractMemoryFact('remember my dog is called Bruno'), 'my dog is called Bruno');
  assert.equal(extractMemoryFact('yaad rakhna meri flight kal subah hai'), 'meri flight kal subah hai');
  assert.equal(extractMemoryFact('Remember that I am allergic to peanuts'), 'I am allergic to peanuts');
});

test('extractMemoryFact: non-remember messages and empty facts return null', () => {
  assert.equal(extractMemoryFact('what is the weather today?'), null);
  assert.equal(extractMemoryFact('please remember to call me later'), null);
  assert.equal(extractMemoryFact('rememberthat I like tea'), null);
  assert.equal(extractMemoryFact('remember'), null);
  assert.equal(extractMemoryFact('remember that'), null);
  assert.equal(extractMemoryFact(''), null);
  assert.equal(extractMemoryFact(null), null);
});

test('extractMemoryFact: fact is capped at 500 chars', () => {
  const fact = extractMemoryFact('remember ' + 'x'.repeat(600));
  assert.equal(fact.length, 500);
});

// --- buildUserContext ------------------------------------------------------
test('buildUserContext: empty user returns empty string', () => {
  assert.equal(buildUserContext({}, [], undefined), '');
  assert.equal(buildUserContext(null, [], undefined), '');
  assert.equal(buildUserContext({ personality: 'default', appLanguage: 'system' }, [], undefined), '');
});

test('buildUserContext: nickname line', () => {
  const ctx = buildUserContext({ nickname: 'Sahil' }, [], undefined);
  assert.ok(ctx.includes('The user\'s name is Sahil. Address them by this name when it feels natural.'));
});

test('buildUserContext: each personality', () => {
  assert.ok(buildUserContext({ personality: 'friendly' }, [], undefined).includes('Be warm, encouraging and conversational.'));
  assert.ok(buildUserContext({ personality: 'professional' }, [], undefined).includes('Be formal, precise and business-like.'));
  assert.ok(buildUserContext({ personality: 'concise' }, [], undefined).includes('Be as brief as possible — short answers, no extra detail unless asked.'));
  assert.ok(buildUserContext({ personality: 'playful' }, [], undefined).includes('Be playful and light-hearted, with gentle humour where it fits.'));
  assert.equal(buildUserContext({ personality: 'default' }, [], undefined), '');
  assert.equal(buildUserContext({ personality: 'unknown' }, [], undefined), '');
});

test('buildUserContext: each language', () => {
  assert.ok(buildUserContext({ app_language: 'en' }, [], undefined).includes('Reply in English by default'));
  assert.ok(buildUserContext({ app_language: 'hi' }, [], undefined).includes('Reply in Hindi (Devanagari) by default'));
  assert.ok(buildUserContext({ app_language: 'hinglish' }, [], undefined).includes('Reply in Hinglish (Hindi in Roman script) by default'));
  assert.equal(buildUserContext({ app_language: 'system' }, [], undefined), '');
  // camelCase shape is accepted too
  assert.ok(buildUserContext({ appLanguage: 'hi' }, [], undefined).includes('Reply in Hindi (Devanagari)'));
});

test('buildUserContext: custom instructions', () => {
  const ctx = buildUserContext({ custom_instructions: 'Always answer in bullet points.' }, [], undefined);
  assert.ok(ctx.includes("User's instructions for how you should reply: Always answer in bullet points."));
});

test('buildUserContext: memories listed only when memory enabled', () => {
  const ctx = buildUserContext({ memory_enabled: true }, ['likes chai', 'has a dog called Bruno'], undefined);
  assert.ok(ctx.includes('Things you remember about this user:'));
  assert.ok(ctx.includes('- likes chai'));
  assert.ok(ctx.includes('- has a dog called Bruno'));
  // memory_enabled false -> no memories
  assert.equal(buildUserContext({ memory_enabled: false }, ['likes chai'], undefined), '');
  // memory_enabled unset -> memories included (default on)
  assert.ok(buildUserContext({}, ['likes chai'], undefined).includes('- likes chai'));
  // empty memories -> no section
  assert.equal(buildUserContext({ memory_enabled: true }, [], undefined), '');
});

test('buildUserContext: timezone only when location enabled', () => {
  assert.ok(buildUserContext({ location_enabled: true }, [], 'Asia/Kolkata')
    .includes('The user\'s local timezone is Asia/Kolkata.'));
  assert.equal(buildUserContext({ location_enabled: false }, [], 'Asia/Kolkata'), '');
  assert.equal(buildUserContext({}, [], 'Asia/Kolkata'), '');
  assert.equal(buildUserContext({ location_enabled: true }, [], undefined), '');
});

test('buildUserContext: combines all applicable lines in order', () => {
  const ctx = buildUserContext(
    { nickname: 'Sahil', personality: 'friendly', app_language: 'hinglish',
      custom_instructions: 'Keep it short.', memory_enabled: true, location_enabled: true },
    ['likes chai'], 'Asia/Kolkata');
  const lines = ctx.split('\n');
  assert.ok(lines[0].startsWith("The user's name is Sahil."));
  assert.ok(ctx.includes('Be warm, encouraging and conversational.'));
  assert.ok(ctx.includes('Reply in Hinglish'));
  assert.ok(ctx.includes("User's instructions for how you should reply: Keep it short."));
  assert.ok(ctx.includes('Things you remember about this user:\n- likes chai'));
  assert.ok(ctx.includes("The user's local timezone is Asia/Kolkata."));
});

// --- replyStyle ------------------------------------------------------------
test('replyStyle contains the new explainer sentence', () => {
  assert.ok(REPLY_STYLE.includes(NEW_SENTENCE));
});

// --- searchImages URL parsing ----------------------------------------------
test('parseBingImages: extracts murl URLs, dedupes, filters non-http, caps count', () => {
  const html = [
    '{"murl":"https:\\/\\/example.com\\/a.jpg"}',
    '{"murl":"https://example.com/b.png"}',
    '{"murl":"https://example.com/a.jpg"}',
    '{"murl":"//example.com/c.jpg"}',
    '{"murl":"https://example.com/d.jpg"}',
    '{"murl":"https://example.com/e.jpg"}',
  ].join(' ');
  const out = parseBingImages(html, 3);
  assert.deepEqual(out, [
    'https://example.com/a.jpg',
    'https://example.com/b.png',
    'https://example.com/d.jpg',
  ]);
});

test('parseBingImages: empty / junk HTML returns []', () => {
  assert.deepEqual(parseBingImages('', 3), []);
  assert.deepEqual(parseBingImages('<html>no images here</html>', 3), []);
  assert.deepEqual(parseBingImages(null, 3), []);
});

// --- expandPrompt unchanged --------------------------------------------------
test('expandPrompt behaviour unchanged', () => {
  const brief = expandPrompt('a red sports car', 'anime', '9:16');
  assert.ok(brief.startsWith('Create a high-quality, richly detailed image of: a red sports car.'));
  assert.ok(brief.includes('Anime-style reaction image'));
  assert.ok(brief.includes('Vertical portrait composition'));
  const plain = expandPrompt('a cat', undefined, undefined);
  assert.ok(plain.includes('a cat'));
  assert.ok(!plain.includes('Style:'));
});

// --- DB-backed behaviour -----------------------------------------------------
// Runs only with a reachable DATABASE_URL; otherwise skipped with a note.
test('DB: profile columns, pin, memories and feedback (skipped without DATABASE_URL)', async (t) => {
  if (!process.env.DATABASE_URL) {
    console.log('DB tests skipped (no DATABASE_URL)');
    t.skip('no DATABASE_URL');
    return;
  }
  let db;
  try {
    const { getPool, initDb } = require('../src/db');
    db = getPool();
    await initDb();
  } catch (err) {
    console.log('DB tests skipped (no DATABASE_URL)');
    t.skip('test DB not reachable: ' + err.message);
    return;
  }

  const email = `parity-test-${Date.now()}@example.invalid`;
  const client = await db.connect();
  try {
    const { rows: [user] } = await client.query(
      `INSERT INTO users (email, name, password_hash) VALUES ($1, 'Parity Test', 'x') RETURNING id`,
      [email]
    );
    const uid = user.id;

    // Profile columns round-trip (mirrors POST /api/user/profile SQL).
    const { rows: [updated] } = await client.query(
      `UPDATE users SET nickname = $2, custom_instructions = $3, personality = $4,
         app_language = $5, appearance = $6, accent_color = $7, visual_answers = $8,
         memory_enabled = $9, personalized = $10, homepage_suggestions = $11,
         location_enabled = $12, reference_photos = $13
       WHERE id = $1 RETURNING *`,
      [uid, 'Sahil', 'Keep it short.', 'friendly', 'hinglish', 'dark', 'purple',
       false, true, true, false, true, JSON.stringify([])]
    );
    assert.equal(updated.nickname, 'Sahil');
    assert.equal(updated.personality, 'friendly');
    assert.equal(updated.app_language, 'hinglish');
    assert.equal(updated.appearance, 'dark');
    assert.equal(updated.accent_color, 'purple');
    assert.equal(updated.visual_answers, false);
    assert.equal(updated.location_enabled, true);
    const { publicUser } = require('../src/lib/helpers');
    const pub = publicUser(updated);
    assert.equal(pub.nickname, 'Sahil');
    assert.equal(pub.customInstructions, 'Keep it short.');
    assert.equal(pub.appLanguage, 'hinglish');
    assert.equal(pub.accentColor, 'purple');
    assert.equal(pub.visualAnswers, false);
    assert.deepEqual(pub.referencePhotos, []);

    // Conversation pin / unpin (mirrors PUT /:id/pin SQL).
    const { rows: [conv] } = await client.query(
      'INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING id, pinned',
      [uid, 'Pin test']
    );
    assert.equal(conv.pinned, false);
    const { rows: [pinned] } = await client.query(
      `UPDATE conversations SET pinned = $1, pinned_at = CASE WHEN $1 THEN now() ELSE NULL END
       WHERE id = $2 AND user_id = $3 RETURNING id, pinned, pinned_at`,
      [true, conv.id, uid]
    );
    assert.equal(pinned.pinned, true);
    assert.ok(pinned.pinned_at);
    const { rows: list } = await client.query(
      `SELECT id FROM conversations WHERE user_id = $1 ORDER BY pinned DESC, updated_at DESC`,
      [uid]
    );
    assert.equal(list[0].id, conv.id);
    const { rows: [unpinned] } = await client.query(
      `UPDATE conversations SET pinned = $1, pinned_at = CASE WHEN $1 THEN now() ELSE NULL END
       WHERE id = $2 AND user_id = $3 RETURNING id, pinned, pinned_at`,
      [false, conv.id, uid]
    );
    assert.equal(unpinned.pinned, false);
    assert.equal(unpinned.pinned_at, null);

    // Memories CRUD (mirrors /api/user/memories SQL).
    const { rows: [mem] } = await client.query(
      'INSERT INTO memories (user_id, content) VALUES ($1, $2) RETURNING id, content, created_at',
      [uid, 'likes masala chai']
    );
    assert.equal(mem.content, 'likes masala chai');
    const { rows: mems } = await client.query(
      'SELECT id, content FROM memories WHERE user_id = $1 ORDER BY created_at DESC', [uid]
    );
    assert.equal(mems.length, 1);
    const delOne = await client.query('DELETE FROM memories WHERE id = $1 AND user_id = $2', [mem.id, uid]);
    assert.equal(delOne.rowCount, 1);
    await client.query('INSERT INTO memories (user_id, content) VALUES ($1, $2)', [uid, 'second memory']);
    const delAll = await client.query('DELETE FROM memories WHERE user_id = $1', [uid]);
    assert.equal(delAll.rowCount, 1);

    // Feedback upsert by message_key (mirrors POST /api/chat/feedback SQL).
    const crypto = require('node:crypto');
    const { rows: [msg] } = await client.query(
      "INSERT INTO messages (conversation_id, role, content) VALUES ($1, 'assistant', 'hello') RETURNING id",
      [conv.id]
    );
    const key = String(msg.id);
    await client.query(
      `INSERT INTO message_feedback (user_id, message_id, conversation_id, content_snippet, vote, message_key)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, message_key)
       DO UPDATE SET vote = EXCLUDED.vote, updated_at = now()`,
      [uid, msg.id, conv.id, 'hello', 'up', key]
    );
    // Second upsert with same key flips the vote instead of adding a row.
    await client.query(
      `INSERT INTO message_feedback (user_id, message_id, conversation_id, content_snippet, vote, message_key)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, message_key)
       DO UPDATE SET vote = EXCLUDED.vote, updated_at = now()`,
      [uid, msg.id, conv.id, 'hello', 'down', key]
    );
    const { rows: fb } = await client.query(
      'SELECT vote FROM message_feedback WHERE user_id = $1 AND message_key = $2', [uid, key]
    );
    assert.equal(fb.length, 1);
    assert.equal(fb[0].vote, 'down');
    // Content-keyed feedback (no message id).
    const contentKey = 'content:' + crypto.createHash('md5').update('hello').digest('hex');
    await client.query(
      `INSERT INTO message_feedback (user_id, message_id, conversation_id, content_snippet, vote, message_key)
       VALUES ($1, NULL, $2, $3, $4, $5)
       ON CONFLICT (user_id, message_key)
       DO UPDATE SET vote = EXCLUDED.vote, updated_at = now()`,
      [uid, conv.id, 'hello', 'up', contentKey]
    );
    const { rows: fb2 } = await client.query(
      'SELECT vote FROM message_feedback WHERE user_id = $1 AND message_key = $2', [uid, contentKey]
    );
    assert.equal(fb2.length, 1);
    assert.equal(fb2[0].vote, 'up');
    // 'none' removes it.
    const removed = await client.query(
      'DELETE FROM message_feedback WHERE user_id = $1 AND message_key = $2', [uid, contentKey]
    );
    assert.equal(removed.rowCount, 1);
  } finally {
    // Cascades remove the test user's conversations, messages, memories
    // and feedback.
    await client.query('DELETE FROM users WHERE email = $1', [email]);
    client.release();
  }
});
