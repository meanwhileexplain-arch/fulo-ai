// Local persistence helpers. Chats/drafts live in localStorage so a draft
// survives navigation and reload; the server is the source of truth when
// signed in, local storage is the offline/demo fallback.
export const load = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback } catch { return fallback }
}
export const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} }
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export const WELCOME_MESSAGE = {
  role: 'assistant',
  content: `Hi, I'm Fulo.AI! 👋 I was made and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ — find him on Instagram @is4hiil.\n\nI can chat about anything, answer questions, help you write, plan, learn and create — and I can generate images too. What would you like to do first?`
}

// Client-side fallback reply used only when the backend is unreachable
// (demo/offline mode). The real reply always comes from the server.
export function demoReply(text) {
  if (text.trim().toLowerCase() === 'hi') return 'Hi! 😊 How can I help you today?'
  return `I'm running in demo mode right now — the Fulo.AI backend isn't connected, so I can't give you a live answer yet. Once the backend is connected I'll answer properly. You asked: “${text}”`
}
