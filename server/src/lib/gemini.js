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

// Safety settings for the CHAT path only.
// Gemini applies restrictive DEFAULT thresholds when a request carries no
// safetySettings (BLOCK_MEDIUM_AND_ABOVE). With the defaults, ordinary
// questions can be silently blocked — the API answers HTTP 200 with
// finishReason "SAFETY" and no text, which used to reach the user as an
// empty blank bubble ("Fulo.AI only replies to some things").
// BLOCK_NONE is the least restrictive option the API allows for these four
// categories, so Fulo.AI answers as broadly as ChatGPT. Content that is
// illegal by law (e.g. child safety) is enforced by the model itself and
// cannot be switched off — this changes nothing there.
const SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
];

// A Gemini response whose content was blocked by the safety filter (HTTP
// 200, no text). Returns a GEMINI_BLOCKED error, or null when the response
// was not blocked. Callers treat this as a failure so the fallback chain
// tries the next model instead of delivering a silent empty reply.
function blockedError(data) {
  const cand = data && data.candidates && data.candidates[0];
  const blockReason = data && data.promptFeedback && data.promptFeedback.blockReason;
  const finishReason = cand && cand.finishReason;
  if (blockReason || finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT') {
    const err = new Error('Gemini blocked this reply (safety filter).');
    err.code = 'GEMINI_BLOCKED';
    err.status = 422;
    return err;
  }
  return null;
}

// Classify a non-2xx Gemini HTTP failure into an error the routes can act
// on. Two cases used to be misreported as "the AI model is overloaded":
//   - 400/403 with an API-key or permission message means the key is bad —
//     retrying and falling back to other models can never fix it.
//   - Any other 400 means THIS request was rejected (e.g. the prompt plus
//     history exceeds the model's input limit) — the other models would
//     reject the identical request too, so falling back only burns time.
// Everything else (429 overload, 500/502/503) stays GEMINI_ERROR.
function classifyGeminiHttpError(status, message) {
  const msg = String(message || '');
  if ((status === 400 || status === 403) && /api[_ ]?key|API_KEY_INVALID|permission|PERMISSION_DENIED/i.test(msg)) {
    const err = new Error('Gemini API key is invalid or lacks permission.');
    err.code = 'GEMINI_NOT_CONFIGURED';
    err.status = 503;
    return err;
  }
  if (status === 400) {
    const err = new Error('Gemini rejected this request.');
    err.code = 'GEMINI_BAD_REQUEST';
    err.status = 400;
    return err;
  }
  const err = new Error(msg || `Gemini request failed (${status}).`);
  err.status = status === 429 ? 429 : 502;
  err.code = 'GEMINI_ERROR';
  return err;
}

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
      // 400 (bad request / bad key) is never retryable and never worth
      // falling back on — the other models would reject the same request.
      const retryable = res.status >= 500 && res.status !== 503;
      const err = classifyGeminiHttpError(res.status, data?.error?.message);
      console.error(`[gemini] ${model} attempt ${attempt} failed after ${Date.now() - started}ms: HTTP ${res.status}`);
      if (err.code === 'GEMINI_BAD_REQUEST' || err.code === 'GEMINI_NOT_CONFIGURED' || !retryable || attempt === 2) throw err;
      lastErr = err;
    } catch (err) {
      // An error already classified above already had its retry decided in
      // the try block — never retry it again here.
      if (err && typeof err.code === 'string' && err.code.startsWith('GEMINI_')) throw err;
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
const CHAT_FALLBACK_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-2.5-pro'];

async function chatCompletion({ prompt, systemInstruction, history = [], model }) {
  const useModel = model || config.gemini.chatModel;
  const contents = [
    ...history.map((h) => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: prompt }] },
  ];
  const body = { contents, safetySettings: SAFETY_SETTINGS };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };

  const models = [useModel, ...CHAT_FALLBACK_MODELS.filter((m) => m !== useModel)];
  let lastErr = null;
  for (const m of models) {
    try {
      const data = await callGemini(m, body);
      // A blocked or empty reply is a failure, not an answer: fall through
      // to the next model instead of handing the user a blank bubble.
      const blocked = blockedError(data);
      if (blocked) throw blocked;
      const text = extractText(data);
      if (!text) {
        const err = new Error('Gemini returned an empty reply.');
        err.code = 'GEMINI_ERROR';
        err.status = 502;
        throw err;
      }
      if (m !== useModel) console.log(`[gemini] chat answered via fallback model ${m} (primary ${useModel} failed)`);
      return text;
    } catch (err) {
      if (err.code === 'GEMINI_NOT_CONFIGURED' || err.code === 'GEMINI_BAD_REQUEST') throw err;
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
  const body = { contents, safetySettings: SAFETY_SETTINGS };
  if (systemInstruction) body.systemInstruction = { parts: [{ text: systemInstruction }] };

  const models = [useModel, ...CHAT_FALLBACK_MODELS.filter((m) => m !== useModel)];
  let lastErr = null;
  for (const m of models) {
    try {
      const text = await streamGemini(m, body, onToken, signal);
      if (m !== useModel) console.log(`[gemini] stream answered via fallback model ${m} (primary ${useModel} failed)`);
      return text;
    } catch (err) {
      if (err.code === 'GEMINI_NOT_CONFIGURED' || err.code === 'GEMINI_BAD_REQUEST') throw err;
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
    const err = classifyGeminiHttpError(res.status, data?.error?.message);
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
          const err = classifyGeminiHttpError(typeof data.error.code === 'number' ? data.error.code : 502, data.error.message);
          err.streamed = streamed;
          throw err;
        }
        // A chunk that carries a safety block instead of text: fail so the
        // caller can fall back to the next model (before any token) or keep
        // the partial reply (after tokens). Never silently end with nothing.
        const blocked = blockedError(data);
        if (blocked) {
          blocked.streamed = streamed;
          throw blocked;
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
  // The stream ended with no words at all (e.g. the reply was blocked) —
  // fail so the fallback chain tries the next model instead of resolving
  // with an empty string the user would see as a blank bubble.
  if (!full) {
    const err = new Error('Gemini returned an empty reply.');
    err.status = 502;
    err.code = 'GEMINI_ERROR';
    err.streamed = false;
    throw err;
  }
  return full;
}

// Image models, best first. gemini-3-pro-image ("Nano Banana Pro") is the
// highest-quality image model; gemini-3.1-flash-image is the fast newer
// model; gemini-2.5-flash-image is the original. All three are verified to
// exist in the API model list. Each model has its own quota, so a 429 on
// one does not mean the next is out too — the chain tries each in turn
// before giving up honestly instead of failing on the first busy model.
const IMAGE_MODELS = ['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

// Aspect ratios the image API accepts. Verified against the live API: an
// invalid value returns 400 listing exactly these. The client only offers
// a subset (square, portrait, landscape, wide, tall).
const IMAGE_ASPECT_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9'];

// One image request across the model chain. `contents` is the Gemini
// contents array; `aspectRatio` (optional) is passed as
// generationConfig.imageConfig.aspectRatio. A safety block is about THIS
// prompt, not the model, so it fails at once instead of burning the other
// models. A 429 moves to the next model; if every model is out of quota
// the error is IMAGE_QUOTA (429) so the route can say so honestly instead
// of a generic 502. Image calls carry the same BLOCK_NONE safety settings
// as chat — without them the model silently blocks ordinary prompts and
// the user gets "no image returned" for no visible reason.
async function callImageModel({ contents, aspectRatio }) {
  const ratio = IMAGE_ASPECT_RATIOS.includes(aspectRatio) ? aspectRatio : undefined;
  let sawQuota = false;
  let lastErr = null;
  for (const m of IMAGE_MODELS) {
    const body = {
      contents,
      safetySettings: SAFETY_SETTINGS,
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    };
    if (ratio) body.generationConfig.imageConfig = { aspectRatio: ratio };
    try {
      const data = await callGemini(m, body);
      const blocked = blockedError(data);
      if (blocked) {
        const err = new Error('The image model could not make that image. Please try a different prompt.');
        err.code = 'IMAGE_BLOCKED';
        err.status = 422;
        throw err;
      }
      const img = extractInlineImage(data);
      if (!img) {
        const err = new Error('The image model did not return an image. Please try a different prompt.');
        err.status = 502;
        err.code = 'IMAGE_NOT_RETURNED';
        throw err;
      }
      if (m !== IMAGE_MODELS[0]) console.log(`[gemini] image answered via fallback model ${m}`);
      return img;
    } catch (err) {
      if (err.code === 'IMAGE_BLOCKED' || err.code === 'IMAGE_NOT_RETURNED' || err.code === 'GEMINI_NOT_CONFIGURED' || err.code === 'GEMINI_BAD_REQUEST') throw err;
      if (err.status === 429) {
        sawQuota = true;
        lastErr = err;
        console.error(`[gemini] image model ${m} quota exhausted, trying next model`);
        continue;
      }
      lastErr = err;
      console.error(`[gemini] image model ${m} failed: ${err.code || ''} ${err.message}`);
    }
  }
  if (sawQuota) {
    const err = new Error('Image generation is busy right now — the image quota is used up. Please try again in a little while.');
    err.code = 'IMAGE_QUOTA';
    err.status = 429;
    throw err;
  }
  throw lastErr;
}

// Image generation: returns { mimeType, base64 } or throws an honest error.
async function generateImage({ prompt, aspectRatio }) {
  return callImageModel({
    contents: [{ parts: [{ text: prompt }] }],
    aspectRatio,
  });
}

// Same-face edit: image buffer + mime type + instruction.
// The prompt is built to keep the SAME person/face/pose/background and change
// only what was asked. If the model returns no image, we error honestly.
async function editImage({ imageBuffer, mimeType, instruction, aspectRatio }) {
  return callImageModel({
    contents: [{
      parts: [
        { inlineData: { mimeType, data: imageBuffer.toString('base64') } },
        { text: `Edit this photo: ${instruction}\n\nIMPORTANT: Keep the SAME person — same face, same identity, same pose, same background and same framing. Change ONLY what was asked above. Do not change the person's face or identity in any way.` },
      ],
    }],
    aspectRatio,
  });
}

module.exports = { chatCompletion, streamChatCompletion, generateImage, editImage, notConfigured, SAFETY_SETTINGS, blockedError, extractText, classifyGeminiHttpError, IMAGE_MODELS, IMAGE_ASPECT_RATIOS };
