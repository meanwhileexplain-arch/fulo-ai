// Chat route: POST /api/chat
// Modes: chat (default), study (tutor — asks questions, never hands over the
// answer directly), think (deeper reasoning). News/trend questions trigger a
// real web search and the reply is grounded in the returned sources.
// Free and UNLIMITED — no daily usage cap (confirmed 2026-12-06).
// If Gemini is not configured, returns an honest 503 — never a fake answer.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { chatCompletion } = require('../lib/gemini');
const { looksLikeNewsQuery, searchWeb, formatSourcesForPrompt } = require('../lib/search');

const router = express.Router();
router.use(requireAuth);

const MODES = {
  chat: {
    system: 'You are Fulo.AI, a helpful AI assistant like ChatGPT. Answer clearly, helpfully and in the user\'s language. Use simple, professional English unless the user writes in another language.',
  },
  study: {
    system: 'You are Fulo.AI, a patient tutor. Help the user learn by asking guiding questions and giving hints. Do NOT give the final answer directly — lead the user to discover it step by step. If they are stuck after trying, give a small hint, then another, and only explain fully when they explicitly ask for the full answer.',
  },
  think: {
    system: 'You are Fulo.AI in deep-thinking mode. Before answering, reason carefully through the problem: consider different angles, check your logic, weigh trade-offs, and then give a thorough, well-reasoned answer. You may briefly show your reasoning steps before the final answer.',
  },
};

function titleFromMessage(text) {
  const t = String(text).trim().replace(/\s+/g, ' ');
  return t.length > 60 ? t.slice(0, 57) + '…' : t || 'New chat';
}

// POST /api/chat { conversationId?, message, mode? }
router.post('/', async (req, res, next) => {
  const started = Date.now();
  try {
    const message = String(req.body.message || '').trim();
    const mode = MODES[req.body.mode] ? req.body.mode : 'chat';
    let conversationId = req.body.conversationId || null;

    if (!message) {
      return res.status(400).json({ error: 'empty_message', message: 'Please type a message.' });
    }
    if (message.length > 20000) {
      return res.status(400).json({ error: 'message_too_long', message: 'Message is too long (max 20,000 characters).' });
    }
    console.log(`[chat] request user=${req.user.id} mode=${mode} msgLen=${message.length} conv=${conversationId || 'new'}`);

    const db = getPool();

    // Resolve or create the conversation (must belong to this user).
    if (conversationId) {
      const found = await db.query(
        'SELECT id FROM conversations WHERE id = $1 AND user_id = $2',
        [conversationId, req.user.id]
      );
      if (!found.rows.length) {
        return res.status(404).json({ error: 'conversation_not_found', message: 'Conversation not found.' });
      }
    } else {
      const created = await db.query(
        'INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING id',
        [req.user.id, titleFromMessage(message)]
      );
      conversationId = created.rows[0].id;
    }

    // Load recent history so replies have context (last 20 messages).
    const historyRows = await db.query(
      `SELECT role, content FROM messages
       WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [conversationId]
    );
    const history = historyRows.rows.reverse()
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.content }));

    // Web search for news / current-event questions.
    let sources = [];
    let searchContext = '';
    if (looksLikeNewsQuery(message)) {
      sources = await searchWeb(message, 5);
      if (sources.length) {
        searchContext = '\n\nUse ONLY these web results to answer questions about current events, and cite them by number. If the results do not cover the question, say so instead of guessing.\nWeb results:\n' + formatSourcesForPrompt(sources);
      }
    }

    const reply = await chatCompletion({
      prompt: message + searchContext,
      systemInstruction: MODES[mode].system,
      history,
    });
    console.log(`[chat] reply user=${req.user.id} conv=${conversationId} mode=${mode} ${Date.now() - started}ms replyLen=${reply.length} sources=${sources.length}`);

    // Persist both messages.
    await db.query(
      "INSERT INTO messages (conversation_id, role, content, mode) VALUES ($1, 'user', $2, $3)",
      [conversationId, message, mode]
    );
    await db.query(
      "INSERT INTO messages (conversation_id, role, content, mode, sources) VALUES ($1, 'assistant', $2, $3, $4)",
      [conversationId, reply, mode, JSON.stringify(sources)]
    );
    await db.query('UPDATE conversations SET updated_at = now() WHERE id = $1', [conversationId]);

    res.json({ conversationId, reply, sources, mode });
  } catch (err) {
    // Log every chat failure with its duration so a future failure leaves
    // a trace in the logs instead of silence.
    console.error(`[chat] failed user=${req.user && req.user.id} mode=${req.body && req.body.mode ? req.body.mode : 'chat'} ${Date.now() - started}ms: ${err.code || ''} ${err.message}`);
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'ai_not_configured',
        message: 'Fulo.AI is not connected yet — the Gemini API key has not been set on this server. Please ask the administrator to add GEMINI_API_KEY (see server/README.md).',
      });
    }
    if (err.code === 'GEMINI_ERROR') {
      // The AI model itself failed (e.g. overloaded) — say so honestly
      // instead of the generic "couldn't reach the server".
      return res.status(503).json({
        error: 'ai_busy',
        message: "Fulo.AI is busy right now — the AI model is overloaded. Please try again in a moment.",
      });
    }
    next(err);
  }
});

module.exports = router;
