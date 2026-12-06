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

async function req(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (auth && getToken()) headers.Authorization = `Bearer ${getToken()}`
  const res = await fetchWithTimeout(`${API_BASE}/api${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  })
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
    if (opts.temporary) return reqWake('/conversations/new/temp', { method: 'POST', body, auth: true }, onWake)
    return reqWake('/chat', { method: 'POST', body, auth: true }, onWake)
  },
  createChat: (title) => req('/conversations', { method: 'POST', body: { title } }),
  deleteChat: (id) => req(`/conversations/${id}`, { method: 'DELETE' }),
  renameChat: (id, title) => req(`/conversations/${id}`, { method: 'PUT', body: { title } }),
  // Images / plugins / projects / tasks / research / video
  generateImage: (prompt, style, referenceImage) => req('/images/generate', { method: 'POST', body: { prompt, style, referenceImage } }),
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
