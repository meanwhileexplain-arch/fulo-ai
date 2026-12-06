// Gemini client (Google Generative Language API, REST — no extra SDK needed).
// Key comes only from GEMINI_API_KEY. If it is missing, every function throws
// a clear "not configured" error and the route turns it into an honest
// 503 — the server NEVER invents a fake canned "AI" reply.
//
// Reliability: Gemini's generateContent can be slow (it has timed out
// before), so every call carries a 60s timeout and one retry on timeout,
// network error or 500/502 before failing honestly. It NEVER retries the
// same model on 429/503 (overload/capacity) — that just burns seconds on a
// model that already said it is busy; the chatCompletion chain moves to
// the next model immediately instead.
const config = require('../config');

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_TIMEOUT_MS = 60000;

function notConfigured() {
  const err = new Error('Gemini is not configured yet (GEMINI_API_KEY is missing).');
  err.code = 'GEMINI_NOT_CONFIGURED';
  err.status = 503;
  return err;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGemini(model, body) {
  if (!config.geminiConfigured) throw notConfigured();
  const url = `${API_BASE}/models/${model}:generateContent?key=${encodeURIComponent(config.gemini.apiKey)}`;
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;
      // 429/503 = the model is overloaded: do NOT retry the same model.
      // 500/502 = a transient server error: one retry is worth it.
      const retryable = res.status >= 500 && res.status !== 503;
      const err = new Error(data?.error?.message || `Gemini request failed (${res.status}).`);
      err.status = res.status === 429 ? 429 : 502;
      err.code = 'GEMINI_ERROR';
      console.error(`[gemini] ${model} attempt ${attempt} failed after ${Date.now() - started}ms: HTTP ${res.status}`);
      if (!retryable || attempt === 2) throw err;
      lastErr = err;
    } catch (err) {
      // A GEMINI_ERROR thrown above already had its retry decided in the
      // try block — never retry it again here.
      if (err && err.code === 'GEMINI_ERROR') throw err;
      // Network error or timeout (AbortError): retry once.
      const isTimeout = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
      console.error(`[gemini] ${model} attempt ${attempt} ${isTimeout ? 'timed out' : 'failed'} after ${Date.now() - started}ms: ${err && err.message ? err.message : err}`);
      if (attempt === 2) {
        const wrapped = new Error(isTimeout ? 'Gemini request timed out.' : 'Gemini request failed.');
        wrapped.status = 502;
        wrapped.code = 'GEMINI_ERROR';
        throw wrapped;
      }
      lastErr = err;
    }
    await sleep(1500);
  }
  throw lastErr;
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => typeof p.text === 'string').map((p) => p.text).join('');
}

function extractInlineImage(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  for (const p of parts) {
    if (p.inlineData && p.inlineData.data) {
      return { mimeType: p.inlineData.mimeType || 'image/png', base64: p.inlineData.data };
    }
  }
  return null;
}

// Plain chat completion. `history` is [{role:'user'|'model', text}] (optional).
// If the primary model is overloaded (HTTP 503 "high demand") or fails,
// fall back to other models before giving up honestly — retrying the same
// overloaded model twice does not help. The lite model is the least likely
// to be overloaded; Pro is the last resort.
const CHAT_FALLBACK_MODELS = ['gemini-flash-lite-latest', 'gemini-2.5-pro'];

async function chatCompletion({ prompt, systemInstruction, history = [], model }) {
  const useModel = model || config.gemini.chatModel;
  const contents = [
    ...history.map((h) => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: prompt }] },
  ];
  const body = { contents };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };

  const models = [useModel, ...CHAT_FALLBACK_MODELS.filter((m) => m !== useModel)];
  let lastErr = null;
  for (const m of models) {
    try {
      const data = await callGemini(m, body);
      if (m !== useModel) console.log(`[gemini] chat answered via fallback model ${m} (primary ${useModel} failed)`);
      return extractText(data);
    } catch (err) {
      if (err.code === 'GEMINI_NOT_CONFIGURED') throw err;
      lastErr = err;
      console.error(`[gemini] chat model ${m} failed: ${err.code || ''} ${err.message}`);
    }
  }
  throw lastErr;
}

// Streaming chat completion — the ChatGPT experience: words appear as they
// are generated instead of the user staring at a blank screen until the
// whole reply is done. Calls `onToken(delta)` for every text delta as it
// arrives and resolves to the full reply text.
//
// Model chain: same fallback order as chatCompletion. If a model answers
// 429/503 (overloaded) BEFORE any token has been produced, the next model
// is tried immediately. Once tokens are flowing, the stream stays on that
// model — a partial reply must never be restarted on another model.
// `signal` (optional) aborts the stream, e.g. when the client disconnects.
async function streamChatCompletion({ prompt, systemInstruction, history = [], model, onToken, signal }) {
  const useModel = model || config.gemini.chatModel;
  const contents = [
    ...history.map((h) => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: prompt }] },
  ];
  const body = { contents };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };

  const models = [useModel, ...CHAT_FALLBACK_MODELS.filter((m) => m !== useModel)];
  let lastErr = null;
  for (const m of models) {
    try {
      const text = await streamGemini(m, body, onToken, signal);
      if (m !== useModel) console.log(`[gemini] stream answered via fallback model ${m} (primary ${useModel} failed)`);
      return text;
    } catch (err) {
      if (err.code === 'GEMINI_NOT_CONFIGURED') throw err;
      // A stream that already produced tokens belongs to that model — never
      // restart it on another model.
      if (err.streamed) throw err;
      lastErr = err;
      console.error(`[gemini] stream model ${m} failed: ${err.code || ''} ${err.message}`);
    }
  }
  throw lastErr;
}

// One streaming request to a single model via streamGenerateContent
// (server-sent events, alt=sse). Resolves to the full text. Throws
// GEMINI_ERROR on failure; the error carries `streamed: true` when tokens
// were already delivered, so the caller knows a partial reply exists.
async function streamGemini(model, body, onToken, externalSignal) {
  if (!config.geminiConfigured) throw notConfigured();
  const url = `${API_BASE}/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(config.gemini.apiKey)}`;

  // Inactivity timeout: the stream stays alive as long as tokens keep
  // flowing, but aborts if nothing arrives for 60s (120s for the first
  // token, which includes the model's cold start).
  const ctrl = new AbortController();
  let timeoutMs = 120000;
  let timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const bump = () => {
    clearTimeout(timer);
    timeoutMs = 60000;
    timer = setTimeout(() => ctrl.abort(), timeoutMs);
  };
  const signal = externalSignal ? AbortSignal.any([ctrl.signal, externalSignal]) : ctrl.signal;

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      const wrapped = new Error('Gemini stream timed out before the first token.');
      wrapped.status = 502; wrapped.code = 'GEMINI_ERROR'; throw wrapped;
    }
    const wrapped = new Error('Gemini stream request failed.');
    wrapped.status = 502; wrapped.code = 'GEMINI_ERROR'; throw wrapped;
  }
  if (!res.ok) {
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    const err = new Error(data?.error?.message || `Gemini request failed (${res.status}).`);
    err.status = res.status === 429 ? 429 : 502;
    err.code = 'GEMINI_ERROR';
    console.error(`[gemini] stream ${model} failed: HTTP ${res.status}`);
    throw err;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let full = '';
  let streamed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bump();
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let data;
        try { data = JSON.parse(payload); } catch { continue; }
        if (data.error) {
          const err = new Error(data.error.message || 'Gemini stream error.');
          err.status = data.error.code === 429 ? 429 : 502;
          err.code = 'GEMINI_ERROR';
          err.streamed = streamed;
          throw err;
        }
        const text = extractText(data);
        if (text) {
          streamed = true;
          full += text;
          if (onToken) onToken(text);
        }
      }
    }
  } catch (err) {
    if (err.code === 'GEMINI_ERROR') throw err;
    if (err.name === 'AbortError') {
      const wrapped = new Error(streamed ? 'Gemini stream stopped.' : 'Gemini stream timed out.');
      wrapped.status = 502; wrapped.code = 'GEMINI_ERROR'; wrapped.streamed = streamed;
      throw wrapped;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    try { reader.releaseLock(); } catch {}
  }
  return full;
}

// Image generation: returns { mimeType, base64 } or throws an honest error.
async function generateImage({ prompt }) {
  const data = await callGemini(config.gemini.imageModel, {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
  });
  const img = extractInlineImage(data);
  if (!img) {
    const err = new Error('The image model did not return an image. Please try a different prompt.');
    err.status = 502;
    err.code = 'IMAGE_NOT_RETURNED';
    throw err;
  }
  return img;
}

// Same-face edit: image buffer + mime type + instruction.
// The prompt is built to keep the SAME person/face/pose/background and change
// only what was asked. If the model returns no image, we error honestly.
async function editImage({ imageBuffer, mimeType, instruction }) {
  const data = await callGemini(config.gemini.imageModel, {
    contents: [{
      parts: [
        { inlineData: { mimeType, data: imageBuffer.toString('base64') } },
        { text: `Edit this photo: ${instruction}\n\nIMPORTANT: Keep the SAME person — same face, same identity, same pose, same background and same framing. Change ONLY what was asked above. Do not change the person's face or identity in any way.` },
      ],
    }],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
  });
  const img = extractInlineImage(data);
  if (!img) {
    const err = new Error('The image could not be edited as requested. Please try a different photo or instruction.');
    err.status = 502;
    err.code = 'IMAGE_EDIT_FAILED';
    throw err;
  }
  return img;
}

module.exports = { chatCompletion, streamChatCompletion, generateImage, editImage, notConfigured };
