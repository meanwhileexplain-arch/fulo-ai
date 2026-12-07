// Chat route: POST /api/chat
// Modes: chat (default), study (tutor — asks questions, never hands over the
// answer directly), think (deeper reasoning). News/trend questions trigger a
// real web search and the reply is grounded in the returned sources.
// Free and UNLIMITED — no daily usage cap (confirmed 2026-12-06).
// If Gemini is not configured, returns an honest 503 — never a fake answer.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { chatCompletion, streamChatCompletion } = require('../lib/gemini');
const { looksLikeNewsQuery, searchWeb, buildSearchContext } = require('../lib/search');

const router = express.Router();
router.use(requireAuth);

// Reply style — ChatGPT's, not one long wall of text: the direct answer
// first, as short as the question allows, structured with short paragraphs,
// bold key terms and lists, in the user's own language.
const REPLY_STYLE = 'Answer like ChatGPT: lead with the direct answer first, then add detail only if needed. Match the reply length to the question — a greeting or a simple question gets 1–2 short lines, never a paragraph. For longer answers, use short paragraphs, **bold** key terms, and bullet or numbered lists instead of one long block of text, with a blank line between sections. Write in a natural, conversational tone. Always reply in the user\'s language: Hinglish questions get Hinglish replies, English gets English, and so on. Never pad with filler, never repeat the question, and never add a long closing paragraph the user did not ask for.';

const MODES = {
  chat: {
    system: `You are Fulo.AI, a helpful AI assistant like ChatGPT. ${REPLY_STYLE}`,
  },
  study: {
    system: `You are Fulo.AI, a patient tutor. ${REPLY_STYLE} Teach by asking guiding questions and giving hints — do NOT hand over the final answer directly. Lead the user to discover it step by step; if they are stuck after trying, give a small hint, then another, and only explain fully when they explicitly ask for the full answer.`,
  },
  think: {
    system: `You are Fulo.AI in deep-thinking mode. ${REPLY_STYLE} Before answering, reason carefully through the problem: consider different angles, check your logic, weigh trade-offs, and then give a thorough, well-reasoned answer. You may briefly show your reasoning steps before the final answer, as a short list.`,
  },
};

function titleFromMessage(text) {
  const t = String(text).trim().replace(/\s+/g, ' ');
  return t.length > 60 ? t.slice(0, 57) + '…' : t || 'New chat';
}

// Keep the history sent to the model under ~12,000 characters: in a very
// long conversation the prompt plus history can exceed the model's input
// limit, and Gemini then answers EVERY later message with a 400 the user
// sees as a failure. Oldest messages go first; the newest exchange is
// always kept.
const MAX_HISTORY_CHARS = 12000;
function trimHistory(history, maxChars = MAX_HISTORY_CHARS) {
  const list = Array.isArray(history) ? history : [];
  let total = list.reduce((n, m) => n + (m.text || '').length, 0);
  let start = 0;
  while (start < list.length - 1 && total > maxChars) {
    total -= (list[start].text || '').length;
    start++;
  }
  return list.slice(start);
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
    const history = trimHistory(historyRows.rows.reverse()
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.content })));

    // Web search for news / current-event questions.
    let sources = [];
    let searchContext = '';
    if (looksLikeNewsQuery(message)) {
      sources = await searchWeb(message, 5);
      searchContext = buildSearchContext(sources);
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
    if (err.code === 'GEMINI_BLOCKED') {
      // Every model refused this one — say so plainly and ask for a
      // rephrase, instead of the misleading "overloaded" message.
      return res.status(422).json({
        error: 'reply_blocked',
        message: "I couldn't answer that one — please try asking it in a different way.",
      });
    }
    if (err.code === 'GEMINI_BAD_REQUEST') {
      // The request itself was rejected (e.g. too long) — not overload.
      return res.status(400).json({
        error: 'bad_request',
        message: "That message couldn't be processed — please try a shorter or different message.",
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

// POST /api/chat/stream { conversationId?, message, mode?, temporary? }
// Server-sent events: meta, token, done, error. Streams the reply token by
// token like ChatGPT, so the first words appear within seconds instead of
// after the whole reply is generated. The full reply is persisted to the DB
// when the stream completes, exactly like POST /api/chat. Temporary chats
// are never persisted. If the client disconnects mid-stream, the Gemini
// stream is aborted and nothing partial is saved.
router.post('/stream', async (req, res, next) => {
  const started = Date.now();
  const temporary = req.body.temporary === true;
  const sendEvent = (event, data) => {
    try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {}
  };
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

    const db = getPool();
    let history = [];
    if (!temporary) {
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
      const historyRows = await db.query(
        `SELECT role, content FROM messages
         WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 20`,
        [conversationId]
      );
      history = trimHistory(historyRows.rows.reverse()
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.content })));
    }

    // Web search for news / current-event questions.
    let sources = [];
    let searchContext = '';
    if (looksLikeNewsQuery(message)) {
      sources = await searchWeb(message, 5);
      searchContext = buildSearchContext(sources);
    }

    // SSE headers — sent immediately so the client can show its typing
    // indicator at once. X-Accel-Buffering off so proxies don't hold the
    // stream back until it finishes.
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    console.log(`[chat] stream request user=${req.user.id} mode=${mode} msgLen=${message.length} conv=${conversationId || 'new'}${temporary ? ' temp' : ''}`);
    sendEvent('meta', { conversationId, sources, mode });

    // Abort the Gemini stream if the client disconnects before it finishes.
    const abortCtrl = new AbortController();
    let completed = false;
    const onClose = () => { if (!completed) abortCtrl.abort(); };
    res.on('close', onClose);

    let full = '';
    try {
      full = await streamChatCompletion({
        prompt: message + searchContext,
        systemInstruction: MODES[mode].system,
        history,
        onToken: (t) => sendEvent('token', { text: t }),
        signal: abortCtrl.signal,
      });
    } finally {
      res.off('close', onClose);
    }
    completed = true;

    // Persist both messages — exactly like the non-stream route — unless
    // this was a temporary chat.
    if (!temporary) {
      await db.query(
        "INSERT INTO messages (conversation_id, role, content, mode) VALUES ($1, 'user', $2, $3)",
        [conversationId, message, mode]
      );
      await db.query(
        "INSERT INTO messages (conversation_id, role, content, mode, sources) VALUES ($1, 'assistant', $2, $3, $4)",
        [conversationId, full, mode, JSON.stringify(sources)]
      );
      await db.query('UPDATE conversations SET updated_at = now() WHERE id = $1', [conversationId]);
    }
    console.log(`[chat] stream reply user=${req.user.id} conv=${conversationId} mode=${mode} ${Date.now() - started}ms replyLen=${full.length} sources=${sources.length}`);
    sendEvent('done', { reply: full, sources, conversationId, mode });
    res.end();
  } catch (err) {
    console.error(`[chat] stream failed user=${req.user && req.user.id} mode=${req.body && req.body.mode ? req.body.mode : 'chat'} ${Date.now() - started}ms: ${err.code || ''} ${err.message}`);
    // Headers already sent: the client is listening on the stream, so send
    // an error event instead of a JSON response.
    if (res.headersSent) {
      const msg = err.code === 'GEMINI_NOT_CONFIGURED'
        ? 'Fulo.AI is not connected yet — the Gemini API key has not been set on this server. Please ask the administrator to add GEMINI_API_KEY (see server/README.md).'
        : err.code === 'GEMINI_BLOCKED'
          ? "I couldn't answer that one — please try asking it in a different way."
          : err.code === 'GEMINI_BAD_REQUEST'
            ? "That message couldn't be processed — please try a shorter or different message."
            : err.code === 'GEMINI_ERROR'
            ? "Fulo.AI is busy right now — the AI model is overloaded. Please try again in a moment."
            : 'Something went wrong on the server. Please try again.';
      sendEvent('error', { message: msg });
      try { res.end(); } catch {}
      return;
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
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'ai_not_configured',
        message: 'Fulo.AI is not connected yet — the Gemini API key has not been set on this server. Please ask the administrator to add GEMINI_API_KEY (see server/README.md).',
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
module.exports.trimHistory = trimHistory;
