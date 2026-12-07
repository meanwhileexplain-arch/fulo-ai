// Conversations: list, create, read, delete, branch, temporary chat.
// Temporary chats (is_temp) are kept in the DB only for the session view —
// POST /:id/temp creates an ephemeral conversation that the client treats as
// non-persisted: its messages are never written to the DB. The /api/chat
// route is used for temp chats by passing temp:true and no conversationId;
// this router documents that contract and offers the explicit endpoint too.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { chatCompletion } = require('../lib/gemini');
const { looksLikeNewsQuery, searchWeb, buildSearchContext } = require('../lib/search');

const router = express.Router();
router.use(requireAuth);

// GET /api/conversations — newest first.
router.get('/', async (req, res, next) => {
  try {
    const db = getPool();
    const { rows } = await db.query(
      `SELECT id, title, is_temp, created_at, updated_at FROM conversations
       WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100`,
      [req.user.id]
    );
    res.json({ conversations: rows });
  } catch (err) { next(err); }
});

// POST /api/conversations { title? } — create an empty conversation.
router.post('/', async (req, res, next) => {
  try {
    const title = String(req.body.title || 'New chat').trim().slice(0, 120) || 'New chat';
    const db = getPool();
    const { rows } = await db.query(
      'INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING id, title, created_at, updated_at',
      [req.user.id, title]
    );
    res.status(201).json({ conversation: rows[0] });
  } catch (err) { next(err); }
});

// GET /api/conversations/:id — conversation + its messages.
router.get('/:id', async (req, res, next) => {
  try {
    const db = getPool();
    const conv = await db.query(
      'SELECT id, title, is_temp, created_at, updated_at FROM conversations WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!conv.rows.length) return res.status(404).json({ error: 'not_found', message: 'Conversation not found.' });
    const msgs = await db.query(
      'SELECT id, role, content, mode, sources, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at',
      [req.params.id]
    );
    res.json({ conversation: conv.rows[0], messages: msgs.rows });
  } catch (err) { next(err); }
});

// DELETE /api/conversations/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const db = getPool();
    const { rowCount } = await db.query(
      'DELETE FROM conversations WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'not_found', message: 'Conversation not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// PUT /api/conversations/:id { title } — rename a conversation.
router.put('/:id', async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim().slice(0, 120);
    if (!title) return res.status(400).json({ error: 'empty_title', message: 'A title is required.' });
    const db = getPool();
    const { rows } = await db.query(
      'UPDATE conversations SET title = $1, updated_at = now() WHERE id = $2 AND user_id = $3 RETURNING id, title, updated_at',
      [title, req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found', message: 'Conversation not found.' });
    res.json({ conversation: rows[0] });
  } catch (err) { next(err); }
});

// POST /api/conversations/:id/branch { messageIndex? } — copy the conversation
// (and its messages up to the given index) into a new conversation, so the
// user can take a different direction from that point.
router.post('/:id/branch', async (req, res, next) => {
  try {
    const db = getPool();
    const conv = await db.query(
      'SELECT id, title FROM conversations WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!conv.rows.length) return res.status(404).json({ error: 'not_found', message: 'Conversation not found.' });

    const msgs = await db.query(
      'SELECT role, content, mode, sources FROM messages WHERE conversation_id = $1 ORDER BY created_at',
      [req.params.id]
    );
    let toCopy = msgs.rows;
    const idx = req.body.messageIndex;
    if (typeof idx === 'number' && idx >= 0 && idx < msgs.rows.length) {
      toCopy = msgs.rows.slice(0, idx + 1);
    }

    const created = await db.query(
      'INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING id, title, created_at, updated_at',
      [req.user.id, conv.rows[0].title + ' (branch)']
    );
    const newId = created.rows[0].id;
    for (const m of toCopy) {
      await db.query(
        'INSERT INTO messages (conversation_id, role, content, mode, sources) VALUES ($1, $2, $3, $4, $5)',
        [newId, m.role, m.content, m.mode, JSON.stringify(m.sources || [])]
      );
    }
    res.status(201).json({ conversation: created.rows[0], copiedMessages: toCopy.length });
  } catch (err) { next(err); }
});

// POST /api/conversations/:id/temp { message, mode? }
// Temporary chat: a one-off reply that is NOT written to the DB at all —
// neither the user's message nor the assistant's reply is stored. The
// conversation id in the URL is only used to scope the request to the user
// (any of their conversations, or "new" to skip lookup); history is not read.
router.post('/:id/temp', async (req, res, next) => {
  const started = Date.now();
  try {
    const message = String(req.body.message || '').trim();
    if (!message) return res.status(400).json({ error: 'empty_message', message: 'Please type a message.' });

    let sources = [];
    let searchContext = '';
    if (looksLikeNewsQuery(message)) {
      sources = await searchWeb(message, 5);
      searchContext = buildSearchContext(sources);
    }

    // Temp chats get the same ChatGPT-style reply instruction as normal
    // chats (short for greetings, structured for long answers, user's
    // language) — they only skip saving, not the reply style.
    const reply = await chatCompletion({
      prompt: message + searchContext,
      history: [],
      systemInstruction: 'You are Fulo.AI, a helpful AI assistant like ChatGPT. Answer like ChatGPT: lead with the direct answer first, then add detail only if needed. Match the reply length to the question — a greeting or a simple question gets 1–2 short lines, never a paragraph. For longer answers, use short paragraphs, **bold** key terms, and bullet or numbered lists instead of one long block of text, with a blank line between sections. Write in a natural, conversational tone. Always reply in the user\'s language: Hinglish questions get Hinglish replies, English gets English, and so on. Never pad with filler, never repeat the question, and never add a long closing paragraph the user did not ask for.',
    });
    console.log(`[chat] temp reply user=${req.user.id} ${Date.now() - started}ms replyLen=${reply.length}`);
    // Deliberately NOT saving anything to the database here.
    res.json({ reply, sources, temp: true, saved: false });
  } catch (err) {
    console.error(`[chat] temp failed user=${req.user && req.user.id} ${Date.now() - started}ms: ${err.code || ''} ${err.message}`);
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'ai_not_configured',
        message: 'Fulo.AI is not connected yet — the Gemini API key has not been set on this server.',
      });
    }
    if (err.code === 'GEMINI_BLOCKED') {
      return res.status(422).json({
        error: 'reply_blocked',
        message: "I couldn't answer that one — please try asking it in a different way.",
      });
    }
    if (err.code === 'GEMINI_BAD_REQUEST') {
      return res.status(400).json({
        error: 'bad_request',
        message: "That message couldn't be processed — please try a shorter or different message.",
      });
    }
    if (err.code === 'GEMINI_ERROR') {
      return res.status(503).json({
        error: 'ai_busy',
        message: "Fulo.AI is busy right now — the AI model is overloaded. Please try again in a moment.",
      });
    }
    next(err);
  }
});

module.exports = router;
