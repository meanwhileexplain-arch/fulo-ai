// Chat route: POST /api/chat
// Modes: chat (default), study (tutor — asks questions, never hands over the
// answer directly), think (deeper reasoning). News/trend questions trigger a
// real web search and the reply is grounded in the returned sources.
// Free and UNLIMITED — no daily usage cap (confirmed 2026-12-06).
// If Gemini is not configured, returns an honest 503 — never a fake answer.
const express = require('express');
const crypto = require('crypto');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { chatCompletion, streamChatCompletion } = require('../lib/gemini');
const { looksLikeNewsQuery, searchWeb, searchImages, buildSearchContext } = require('../lib/search');
const { buildUserContext, extractMemoryFact } = require('../lib/userContext');
const { REPLY_STYLE_WITH_FOLLOWUPS, extractFollowups } = require('../lib/replyStyle');

const router = express.Router();
router.use(requireAuth);

// Reply style lives in lib/replyStyle.js (ChatGPT's brevity + Claude's
// clarity) and is shared with the temp-chat route and deep research, so
// every reply sounds like the same assistant.
const MODES = {
  chat: {
    system: `You are Fulo.AI, a helpful AI assistant like ChatGPT. ${REPLY_STYLE_WITH_FOLLOWUPS}`,
  },
  study: {
    system: `You are Fulo.AI, a patient tutor. ${REPLY_STYLE_WITH_FOLLOWUPS} Teach by asking guiding questions and giving hints — do NOT hand over the final answer directly. Lead the user to discover it step by step; if they are stuck after trying, give a small hint, then another, and only explain fully when they explicitly ask for the full answer.`,
  },
  think: {
    system: `You are Fulo.AI in deep-thinking mode. ${REPLY_STYLE_WITH_FOLLOWUPS} Before answering, reason carefully through the problem: consider different angles, check your logic, weigh trade-offs, and then give a thorough, well-reasoned answer. You may briefly show your reasoning steps before the final answer, as a short list.`,
  },
};

// Load the user's stored memories (newest first) — only called when
// memory is enabled, so a user who turned memory off costs no query.
async function loadMemories(db, userId) {
  const { rows } = await db.query(
    'SELECT content FROM memories WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20',
    [userId]
  );
  return rows.map((r) => r.content);
}

// Memory auto-capture: "remember that X" / "yaad rakhna X" at the start of
// a message stores the fact. Never stores when memory is disabled.
// Returns true only when a fact was stored.
async function maybeSaveMemory(db, user, message) {
  if (user.memory_enabled === false) return false;
  const fact = extractMemoryFact(message);
  if (!fact) return false;
  try {
    await db.query('INSERT INTO memories (user_id, content) VALUES ($1, $2)', [user.id, fact]);
    return true;
  } catch (err) {
    console.error('[chat] memory save failed:', err.message);
    return false;
  }
}

// Visual answers: when the user has them on and web sources were found,
// fetch thumbnail images and attach one to each matching source entry.
// Never fails the chat — on any image-search failure the sources go
// out without images. Returns the image URL list (possibly empty).
async function attachVisuals(user, sources, query) {
  if (user.visual_answers === false || !sources.length) return [];
  try {
    const images = await searchImages(query, 3);
    images.forEach((url, i) => { if (sources[i]) sources[i].image = url; });
    return images;
  } catch (err) {
    console.error('[chat] image attach failed:', err.message);
    return [];
  }
}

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

    // Stored memories feed the reply (unless memory is off) and a
    // "remember that ..." message stores a new fact.
    let memories = [];
    if (req.user.memory_enabled !== false) {
      memories = await loadMemories(db, req.user.id);
    }
    const memorySaved = await maybeSaveMemory(db, req.user, message);

    // Web search for news / current-event questions — or whenever the
    // client asked for it with forceSearch.
    let sources = [];
    let searchContext = '';
    if (req.body.forceSearch === true || looksLikeNewsQuery(message)) {
      sources = await searchWeb(message, 5);
      searchContext = buildSearchContext(sources);
    }
    const images = await attachVisuals(req.user, sources, message);

    const userContext = buildUserContext(req.user, memories, req.body.timezone);
    const systemInstruction = MODES[mode].system + (userContext ? '\n' + userContext : '');
    const reply = await chatCompletion({
      prompt: message + searchContext,
      systemInstruction,
      history,
    });
    console.log(`[chat] reply user=${req.user.id} conv=${conversationId} mode=${mode} ${Date.now() - started}ms replyLen=${reply.length} sources=${sources.length}`);

    // Follow-up suggestions: the model may end its reply with a
    // [[FOLLOWUPS]] line — strip it before saving so it never shows as
    // raw text, and return the questions separately for the client chips.
    const { text: cleanReply, followups } = extractFollowups(reply);

    // Persist both messages.
    await db.query(
      "INSERT INTO messages (conversation_id, role, content, mode) VALUES ($1, 'user', $2, $3)",
      [conversationId, message, mode]
    );
    const assistantRow = await db.query(
      "INSERT INTO messages (conversation_id, role, content, mode, sources) VALUES ($1, 'assistant', $2, $3, $4) RETURNING id",
      [conversationId, cleanReply, mode, JSON.stringify(sources)]
    );
    await db.query('UPDATE conversations SET updated_at = now() WHERE id = $1', [conversationId]);

    res.json({ conversationId, reply: cleanReply, followups, sources, mode,
      messageId: assistantRow.rows[0].id, images,
      ...(memorySaved ? { memorySaved: true } : {}),
    });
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

    // Web search for news / current-event questions — or whenever the
    // client asked for it with forceSearch.
    let sources = [];
    let searchContext = '';
    if (req.body.forceSearch === true || looksLikeNewsQuery(message)) {
      sources = await searchWeb(message, 5);
      searchContext = buildSearchContext(sources);
    }
    const images = await attachVisuals(req.user, sources, message);

    // User context: full (memories + timezone) for normal chats; temp
    // chats get nickname/personality/instructions only — never stored
    // memory.
    let memories = [];
    let memorySaved = false;
    if (!temporary) {
      if (req.user.memory_enabled !== false) {
        memories = await loadMemories(db, req.user.id);
      }
      memorySaved = await maybeSaveMemory(db, req.user, message);
    }
    const userContext = temporary
      ? buildUserContext(req.user, [], undefined)
      : buildUserContext(req.user, memories, req.body.timezone);
    const systemInstruction = MODES[mode].system + (userContext ? '\n' + userContext : '');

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
    sendEvent('meta', { conversationId, sources, mode, images });

    // Abort the Gemini stream if the client disconnects before it finishes.
    const abortCtrl = new AbortController();
    let completed = false;
    const onClose = () => { if (!completed) abortCtrl.abort(); };
    res.on('close', onClose);

    let full = '';
    try {
      full = await streamChatCompletion({
        prompt: message + searchContext,
        systemInstruction,
        history,
        onToken: (t) => sendEvent('token', { text: t }),
        signal: abortCtrl.signal,
      });
    } finally {
      res.off('close', onClose);
    }
    completed = true;

    // The model may end its reply with a [[FOLLOWUPS]] line — strip it
    // before saving so it never shows as raw text, and send the questions
    // with the done event for the client chips.
    const { text: cleanReply, followups } = extractFollowups(full);

    // Persist both messages — exactly like the non-stream route — unless
    // this was a temporary chat.
    let messageId = null;
    if (!temporary) {
      await db.query(
        "INSERT INTO messages (conversation_id, role, content, mode) VALUES ($1, 'user', $2, $3)",
        [conversationId, message, mode]
      );
      const assistantRow = await db.query(
        "INSERT INTO messages (conversation_id, role, content, mode, sources) VALUES ($1, 'assistant', $2, $3, $4) RETURNING id",
        [conversationId, cleanReply, mode, JSON.stringify(sources)]
      );
      messageId = assistantRow.rows[0].id;
      await db.query('UPDATE conversations SET updated_at = now() WHERE id = $1', [conversationId]);
    }
    console.log(`[chat] stream reply user=${req.user.id} conv=${conversationId} mode=${mode} ${Date.now() - started}ms replyLen=${full.length} sources=${sources.length}`);
    sendEvent('done', { reply: cleanReply, followups, sources, conversationId, mode,
      messageId, images, ...(memorySaved ? { memorySaved: true } : {}),
    });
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

// POST /api/chat/regenerate { conversationId, mode? }
// Regenerate the last reply (ChatGPT's "regenerate" button): find the
// last user message in this conversation, delete the assistant reply
// after it, and run the model again on the same question with the same
// history. The client replaces the old reply with the new one — the
// conversation is never duplicated.
router.post('/regenerate', async (req, res, next) => {
  const started = Date.now();
  try {
    const conversationId = req.body.conversationId || null;
    const mode = MODES[req.body.mode] ? req.body.mode : 'chat';
    if (!conversationId) {
      return res.status(400).json({ error: 'empty_conversation', message: 'A conversation id is required.' });
    }
    const db = getPool();
    const found = await db.query(
      'SELECT id FROM conversations WHERE id = $1 AND user_id = $2',
      [conversationId, req.user.id]
    );
    if (!found.rows.length) {
      return res.status(404).json({ error: 'conversation_not_found', message: 'Conversation not found.' });
    }
    const lastUser = await db.query(
      `SELECT id, content, created_at FROM messages
       WHERE conversation_id = $1 AND role = 'user' ORDER BY created_at DESC LIMIT 1`,
      [conversationId]
    );
    if (!lastUser.rows.length) {
      return res.status(400).json({ error: 'nothing_to_regenerate', message: 'There is no message to regenerate a reply for.' });
    }
    const question = lastUser.rows[0].content;
    // Delete the assistant reply that followed this question (and only
    // that one) so the new reply takes its place.
    await db.query(
      `DELETE FROM messages WHERE conversation_id = $1 AND role = 'assistant'
       AND created_at > $2`,
      [conversationId, lastUser.rows[0].created_at]
    );

    const historyRows = await db.query(
      `SELECT role, content FROM messages
       WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [conversationId]
    );
    const history = trimHistory(historyRows.rows.reverse()
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.content })));

    let sources = [];
    let searchContext = '';
    if (looksLikeNewsQuery(question)) {
      sources = await searchWeb(question, 5);
      searchContext = buildSearchContext(sources);
    }
    const images = await attachVisuals(req.user, sources, question);

    let memories = [];
    if (req.user.memory_enabled !== false) {
      memories = await loadMemories(db, req.user.id);
    }
    const userContext = buildUserContext(req.user, memories, req.body.timezone);
    const systemInstruction = MODES[mode].system + (userContext ? '\n' + userContext : '');
    const reply = await chatCompletion({
      prompt: question + searchContext,
      systemInstruction,
      history,
    });
    const { text: cleanReply, followups } = extractFollowups(reply);
    const assistantRow = await db.query(
      "INSERT INTO messages (conversation_id, role, content, mode, sources) VALUES ($1, 'assistant', $2, $3, $4) RETURNING id",
      [conversationId, cleanReply, mode, JSON.stringify(sources)]
    );
    await db.query('UPDATE conversations SET updated_at = now() WHERE id = $1', [conversationId]);
    console.log(`[chat] regenerate user=${req.user.id} conv=${conversationId} ${Date.now() - started}ms replyLen=${cleanReply.length}`);
    res.json({ conversationId, reply: cleanReply, followups, sources, mode,
      messageId: assistantRow.rows[0].id, images });
  } catch (err) {
    console.error(`[chat] regenerate failed user=${req.user && req.user.id} ${Date.now() - started}ms: ${err.code || ''} ${err.message}`);
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'ai_not_configured',
        message: 'Fulo.AI is not connected yet — the Gemini API key has not been set on this server. Please ask the administrator to add GEMINI_API_KEY (see server/README.md).',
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

// POST /api/chat/feedback { conversationId, messageId?, content?, vote }
// Like/dislike on a reply. vote 'up' | 'down' stores (or updates) the
// feedback; vote 'none' removes it. message_key lets one row per user
// cover both cases: the message id when given, otherwise
// 'content:' + md5(content snippet).
router.post('/feedback', async (req, res, next) => {
  try {
    const { conversationId, messageId, content, vote } = req.body;
    if (!['up', 'down', 'none'].includes(vote)) {
      return res.status(400).json({ error: 'invalid_vote', message: "Vote must be 'up', 'down' or 'none'." });
    }
    const db = getPool();
    if (conversationId) {
      const found = await db.query(
        'SELECT id FROM conversations WHERE id = $1 AND user_id = $2',
        [conversationId, req.user.id]
      );
      if (!found.rows.length) {
        return res.status(404).json({ error: 'conversation_not_found', message: 'Conversation not found.' });
      }
    }
    if (messageId) {
      let msg;
      if (conversationId) {
        msg = await db.query(
          'SELECT id FROM messages WHERE id = $1 AND conversation_id = $2',
          [messageId, conversationId]
        );
      } else {
        msg = await db.query(
          `SELECT m.id FROM messages m JOIN conversations c ON c.id = m.conversation_id
           WHERE m.id = $1 AND c.user_id = $2`,
          [messageId, req.user.id]
        );
      }
      if (!msg.rows.length) {
        return res.status(404).json({ error: 'message_not_found', message: 'Message not found.' });
      }
    }
    const snippet = String(content || '').slice(0, 500);
    const messageKey = messageId
      ? String(messageId)
      : 'content:' + crypto.createHash('md5').update(snippet).digest('hex');
    if (vote === 'none') {
      await db.query(
        'DELETE FROM message_feedback WHERE user_id = $1 AND message_key = $2',
        [req.user.id, messageKey]
      );
      return res.json({ ok: true, vote: null });
    }
    await db.query(
      `INSERT INTO message_feedback (user_id, message_id, conversation_id, content_snippet, vote, message_key)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, message_key)
       DO UPDATE SET vote = EXCLUDED.vote, content_snippet = EXCLUDED.content_snippet,
                     message_id = EXCLUDED.message_id, conversation_id = EXCLUDED.conversation_id,
                     updated_at = now()`,
      [req.user.id, messageId || null, conversationId || null, snippet, vote, messageKey]
    );
    res.json({ ok: true, vote });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.trimHistory = trimHistory;
