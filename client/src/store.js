// Local persistence helpers. Chats/drafts live in localStorage so a draft
// survives navigation and reload; the server is the source of truth when
// signed in.
export const load = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback } catch { return fallback }
}
export const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} }
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export const WELCOME_TITLE = 'Welcome to Fulo.AI'

// The auto welcome message in the first chat created at signup. Unique,
// warm, with emojis — and it always credits the maker: Fulo.AI was made
// and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ, Instagram @is4hiil (stylised name only,
// never plain "(Sahil Khan)"). Keep this text identical to the server copy
// in server/src/lib/helpers.js.
export const WELCOME_MESSAGE = {
  role: 'assistant',
  content: `Hey, welcome to Fulo.AI! ✨👋

I'm Fulo.AI — your everyday AI buddy. 💬 Ask me anything, brainstorm ideas, write, plan, learn, or create images — I'm here for you, day or night. 🌙

Fulo.AI was made and deployed by ꜱᴀʜɪʟ~ᴋʜᴀɴ — find him on Instagram @is4hiil. 💙

Go on, say hello — what shall we do first? 🚀`
}

// A "welcome-only" chat is one that contains no user message at all — just
// the auto welcome message. It is not a real conversation yet.
export function isWelcomeOnlyChat(chat) {
  if (!chat || chat.title !== WELCOME_TITLE) return false
  const msgs = chat.messages || []
  return msgs.length > 0 && !msgs.some(m => m.role === 'user')
}

// Keep exactly one welcome-only chat — the oldest — and refresh its text to
// the current welcome message; drop any extra copies. Real chats (anything
// with a user message) are never touched. Safe to run on load and on signup.
export function dedupeWelcomeChats(chats) {
  const list = Array.isArray(chats) ? chats : []
  const welcomeOnly = list.filter(isWelcomeOnlyChat)
  if (welcomeOnly.length <= 1) {
    return list.map(c => isWelcomeOnlyChat(c) ? { ...c, messages: [{ ...WELCOME_MESSAGE }] } : c)
  }
  const oldest = welcomeOnly.reduce((a, b) => (a.createdAt || 0) <= (b.createdAt || 0) ? a : b)
  return list
    .filter(c => !isWelcomeOnlyChat(c) || c.id === oldest.id)
    .map(c => isWelcomeOnlyChat(c) ? { ...c, messages: [{ ...WELCOME_MESSAGE }] } : c)
}

// Client-side fallback reply used only when the backend cannot be reached.
// It is an honest error, never a fake answer: nothing here pretends to be
// a live reply from Fulo.AI.
export function offlineReply() {
  return 'Sorry — I couldn\'t reach the Fulo.AI server. Please check your connection and try again.'
}
