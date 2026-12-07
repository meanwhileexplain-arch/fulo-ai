// Fulo.AI API client — talks to the backend only via fetch to /api.
// Base URL from import.meta.env.VITE_API_URL, defaulting to same origin.
// No API keys live in this client. Auth token is stored in localStorage.
//
// Render's free tier sleeps after 15 minutes idle, so the first request
// after a pause can take 30-90s while the instance (and the Neon database)
// wake up. Requests therefore carry a long timeout and the auth calls retry
// after a wake-up poll — the client never pretends the backend is gone and
// never falls back to a fake offline mode.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') || ''

export function getToken() { return localStorage.getItem('fulo_token') || '' }
export function setToken(t) { t ? localStorage.setItem('fulo_token', t) : localStorage.removeItem('fulo_token') }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchWithTimeout(url, options = {}, timeoutMs = 120000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: ctrl.signal })
  } catch (err) {
    if (err && err.name === 'AbortError') throw new TypeError('Request timed out')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// Poll /api/health until the server answers (or give up). Used while a
// sleeping free-tier instance wakes up. Returns true when reachable.
export async function wakeUp({ tries = 8, delayMs = 5000 } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/health`, {}, 10000)
      if (res.ok) return true
    } catch { /* instance still waking — retry */ }
    if (i < tries - 1) await sleep(delayMs)
  }
  return false
}

async function req(path, { method = 'GET', body, auth = true, timeoutMs } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (auth && getToken()) headers.Authorization = `Bearer ${getToken()}`
  const res = await fetchWithTimeout(`${API_BASE}/api${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  }, timeoutMs || 120000)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed (${res.status})`)
    err.status = res.status; err.data = data
    throw err
  }
  return data
}

// Same as req, but if the first attempt fails because the server cannot be
// reached (or answers 5xx), wait for the instance to wake up and try once
// more. Used for the OTP calls and for chat sends, which are safe to retry.
// onWake, when given, is called with true/false while the wake-up poll is
// running so the UI can say so honestly.
async function reqWake(path, opts, onWake) {
  try {
    return await req(path, opts)
  } catch (err) {
    const unreachable = err instanceof TypeError || (err && err.status >= 500)
    if (!unreachable) throw err
    if (onWake) onWake(true)
    try {
      const awake = await wakeUp()
      if (!awake) throw err
      return await req(path, opts)
    } finally {
      if (onWake) onWake(false)
    }
  }
}

// Streaming chat: POST /api/chat/stream, server-sent events. Calls onToken
// for every text delta as it arrives, so replies appear word by word like
// ChatGPT; resolves with { reply, sources, conversationId, mode } when the
// server sends `done`. If the stream fails before any token arrives
// (network error / 5xx / timeout), wakes a sleeping instance and retries
// once — the same pattern as reqWake. Once tokens have arrived there is no
// retry: the caller keeps the partial reply instead of duplicating it.
async function streamChat(body, { onToken, onMeta, onWake } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`
  let lastErr = null
  for (let attempt = 1; attempt <= 2; attempt++) {
    let gotToken = false
    // Inactivity timeout: 120s for the first token (covers a cold server
    // AND the server's own 120s first-token budget), then 60s between
    // tokens — the stream stays alive as long as words keep flowing.
    // The 120s-before-first-token matters: the old code reset the timer
    // to 60s as soon as the `meta` event arrived, so a model that took
    // 61–120s for its first word was aborted by the client even though
    // the server was still working on the reply.
    const ctrl = new AbortController()
    let timeoutMs = 120000
    let timer = setTimeout(() => ctrl.abort(), timeoutMs)
    const bump = () => { clearTimeout(timer); timeoutMs = gotToken ? 60000 : 120000; timer = setTimeout(() => ctrl.abort(), timeoutMs) }
    try {
      const res = await fetch(`${API_BASE}/api/chat/stream`, {
        method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal,
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        const err = new Error(data.message || data.error || `Request failed (${res.status})`)
        err.status = res.status; err.data = data
        throw err
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      let full = ''
      let sources = []
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          bump()
          buf += decoder.decode(value, { stream: true })
          let idx
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const raw = buf.slice(0, idx)
            buf = buf.slice(idx + 2)
            let event = 'message'
            const dataLines = []
            for (const line of raw.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim()
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
            }
            if (!dataLines.length) continue
            let data
            try { data = JSON.parse(dataLines.join('\n')) } catch { continue }
            if (event === 'meta') { if (data.sources) sources = data.sources; onMeta && onMeta(data) }
            else if (event === 'token') { gotToken = true; full += data.text || ''; onToken && onToken(data.text || '') }
            else if (event === 'done') { return { reply: data.reply || full, followups: data.followups || [], sources: data.sources || sources, conversationId: data.conversationId, mode: data.mode, messageId: data.messageId, memorySaved: data.memorySaved, images: data.images } }
            else if (event === 'error') {
              const err = new Error(data.message || 'The AI reply failed.')
              err.streamed = gotToken; err.partial = full
              throw err
            }
          }
        }
      } finally {
        clearTimeout(timer)
        try { reader.releaseLock() } catch {}
      }
      // Stream ended without a `done` event.
      const err = new Error('The AI reply ended early.')
      err.streamed = gotToken; err.partial = full
      throw err
    } catch (err) {
      clearTimeout(timer)
      if (err.streamed) throw err
      lastErr = err
      const unreachable = err instanceof TypeError || err.name === 'AbortError' || (err && err.status >= 500)
      if (!unreachable || attempt === 2) throw err
      if (onWake) onWake(true)
      try {
        const awake = await wakeUp()
        if (!awake) throw err
      } finally {
        if (onWake) onWake(false)
      }
    }
  }
  throw lastErr
}

export const api = {
  // Auth — real server endpoints only. There is no offline fallback: if
  // the server cannot be reached, these throw and the UI shows an error.
  requestOtp: (email, onWake) => reqWake('/auth/request-otp', { method: 'POST', body: { email }, auth: false }, onWake),
  verifyOtp: (email, code, onWake) => reqWake('/auth/verify-otp', { method: 'POST', body: { email, code }, auth: false }, onWake),
  signup: (email, code, name, password) => req('/auth/signup', { method: 'POST', body: { email, code, name, password }, auth: false }),
  login: (email, password) => req('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  me: () => req('/auth/me'),
  logout: () => req('/auth/logout', { method: 'POST' }),
  // Profile / data live under /api/user on the server.
  updateProfile: (profile) => req('/user/profile', { method: 'POST', body: profile }),
  exportData: () => req('/user/export'),
  deleteAccount: () => req('/user/account', { method: 'DELETE' }),
  // Memories — the facts Fulo.AI remembers about this user (Customize screen).
  listMemories: async () => (await req('/user/memories')).memories || [],
  addMemory: (content) => req('/user/memories', { method: 'POST', body: { content } }),
  deleteMemory: (id) => req(`/user/memories/${id}`, { method: 'DELETE' }),
  clearMemories: () => req('/user/memories', { method: 'DELETE' }),
  // Like / dislike on an assistant reply (stored per message on the server).
  sendFeedback: (conversationId, messageId, content, vote) => req('/chat/feedback', { method: 'POST', body: { conversationId, messageId, content, vote } }),
  // Pin / unpin a conversation (server stores it per user).
  pinChat: (id, pinned) => req(`/conversations/${id}/pin`, { method: 'PUT', body: { pinned } }),
  // Chat — real server routes only. The chat backend lives at /api/chat
  // (reply) and /api/conversations (list/read/create/delete/rename).
  // sendMessage wakes a sleeping free-tier instance and retries once on
  // network failure/timeout, like the OTP calls: a cold Render instance
  // can take 50s+ to spin up, and the first chat attempt must not fail
  // with "couldn't reach the server" for that reason.
  listChats: async () => (await req('/conversations')).conversations || [],
  getChat: (id) => req(`/conversations/${id}`),
  sendMessage: (chatId, message, opts = {}, onWake) => {
    const body = { message }
    if (opts.mode) body.mode = opts.mode
    if (opts.conversationId) body.conversationId = opts.conversationId
    if (opts.forceSearch) body.forceSearch = true
    if (opts.timezone) body.timezone = opts.timezone
    if (opts.temporary) return reqWake('/conversations/new/temp', { method: 'POST', body, auth: true, timeoutMs: 300000 }, onWake)
    return reqWake('/chat', { method: 'POST', body, auth: true, timeoutMs: 300000 }, onWake)
  },
  // Streaming chat — the default send path. Tokens render live as they
  // arrive; the non-stream sendMessage above stays as the fallback.
  sendMessageStream: (chatId, message, opts = {}, cbs = {}) => {
    const body = { message }
    if (opts.mode) body.mode = opts.mode
    if (opts.conversationId) body.conversationId = opts.conversationId
    if (opts.forceSearch) body.forceSearch = true
    if (opts.timezone) body.timezone = opts.timezone
    if (opts.temporary) body.temporary = true
    return streamChat(body, cbs)
  },
  createChat: (title) => req('/conversations', { method: 'POST', body: { title } }),
  deleteChat: (id) => req(`/conversations/${id}`, { method: 'DELETE' }),
  renameChat: (id, title) => req(`/conversations/${id}`, { method: 'PUT', body: { title } }),
  // Regenerate the last reply in a conversation (server deletes the old
  // assistant reply and runs the model again on the same question).
  regenerateChat: (conversationId) => reqWake('/chat/regenerate', { method: 'POST', body: { conversationId }, auth: true, timeoutMs: 300000 }),
  // Delete every message after the given one (edit-and-resend support).
  truncateChat: (conversationId, messageId) => req(`/conversations/${conversationId}/truncate`, { method: 'POST', body: { messageId } }),
  // Images / plugins / projects / tasks / research / video
  // Image calls get a 300s budget (the model chain can try three models)
  // and a wake-up retry like chat sends — a cold free-tier instance must
  // not fail the first image with "couldn't reach the server".
  generateImage: (prompt, style, aspectRatio) => reqWake('/images/generate', { method: 'POST', body: { prompt, style, aspectRatio }, timeoutMs: 300000 }),
  // Same-face editing is a multipart POST to /images/edit (photo +
  // instruction) — it must NOT go through /images/generate, which has no
  // photo input and would silently ignore the reference image.
  editImage: async (prompt, dataUrl, aspectRatio) => {
    const blob = await (await fetch(dataUrl)).blob()
    const fd = new FormData()
    fd.append('photo', blob, 'photo.png')
    fd.append('instruction', prompt)
    if (aspectRatio) fd.append('aspectRatio', aspectRatio)
    const headers = {}
    if (getToken()) headers.Authorization = `Bearer ${getToken()}`
    const res = await fetchWithTimeout(`${API_BASE}/api/images/edit`, { method: 'POST', headers, body: fd }, 300000)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = new Error(data.message || data.error || `Request failed (${res.status})`)
      err.status = res.status; err.data = data
      throw err
    }
    return data
  },
  listPlugins: () => req('/plugins'),
  installPlugin: (id) => req(`/plugins/${id}/install`, { method: 'POST' }),
  uninstallPlugin: (id) => req(`/plugins/${id}/uninstall`, { method: 'POST' }),
  listProjects: () => req('/projects'),
  createProject: (name) => req('/projects', { method: 'POST', body: { name } }),
  listTasks: () => req('/tasks'),
  createTask: (task) => req('/tasks', { method: 'POST', body: task }),
  deepResearch: (question) => req('/research', { method: 'POST', body: { question } }),
  videoPlan: (prompt) => req('/video/plan', { method: 'POST', body: { prompt } }),
  // Web search is done server-side; the client only renders `sources` the server returns.
}

export { API_BASE }
