// Fulo.AI API client — talks to the backend only via fetch to /api.
// Base URL from import.meta.env.VITE_API_URL, defaulting to same origin.
// No API keys live in this client. Auth token is stored in localStorage.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') || ''

export function getToken() { return localStorage.getItem('fulo_token') || '' }
export function setToken(t) { t ? localStorage.setItem('fulo_token', t) : localStorage.removeItem('fulo_token') }

async function req(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (auth && getToken()) headers.Authorization = `Bearer ${getToken()}`
  const res = await fetch(`${API_BASE}/api${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed (${res.status})`)
    err.status = res.status; err.data = data
    throw err
  }
  return data
}

export const api = {
  // Auth
  requestOtp: (email) => req('/auth/request-otp', { method: 'POST', body: { email }, auth: false }),
  verifyOtp: (email, code) => req('/auth/verify-otp', { method: 'POST', body: { email, code }, auth: false }),
  completeOnboarding: (profile) => req('/auth/onboarding', { method: 'POST', body: profile }),
  me: () => req('/auth/me'),
  logout: () => req('/auth/logout', { method: 'POST' }),
  exportData: () => req('/auth/export'),
  deleteAccount: () => req('/auth/delete', { method: 'DELETE' }),
  updateProfile: (profile) => req('/auth/profile', { method: 'PUT', body: profile }),
  // Chat
  listChats: () => req('/chats'),
  getChat: (id) => req(`/chats/${id}`),
  sendMessage: (chatId, message, opts = {}) => req('/chats/message', { method: 'POST', body: { chatId, message, ...opts } }),
  createChat: (title) => req('/chats', { method: 'POST', body: { title } }),
  deleteChat: (id) => req(`/chats/${id}`, { method: 'DELETE' }),
  renameChat: (id, title) => req(`/chats/${id}`, { method: 'PUT', body: { title } }),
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

export const isBackendError = (e) => e instanceof TypeError || (e && e.status >= 500)
export { API_BASE }
