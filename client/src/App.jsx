import React, { useEffect, useMemo, useRef, useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import Composer from './components/Composer.jsx'
import MessageList from './components/MessageList.jsx'
import AuthFlow from './components/AuthFlow.jsx'
import ImagesPage from './pages/ImagesPage.jsx'
import PluginsPage from './pages/PluginsPage.jsx'
import VideoPage from './pages/VideoPage.jsx'
import DeepResearchPage from './pages/DeepResearchPage.jsx'
import ExplorePage from './pages/ExplorePage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import VoiceMode from './components/VoiceMode.jsx'
import CanvasPanel from './components/CanvasPanel.jsx'
import { Logo, LogoMark } from './components/Logo.jsx'
import { api, setToken, wakeUp } from './api.js'
import { load, save, uid, offlineReply, WELCOME_MESSAGE, WELCOME_TITLE, isWelcomeOnlyChat, dedupeWelcomeChats, findWelcomeOnlyChat, ensureWelcomeChat, hasSeenWelcome, markWelcomeSeen } from './store.js'

// Plans are hidden for now — the app is free and unlimited. The user will
// add plans back in 10–15 days: flip this one flag to true and the plans UI
// (sidebar item + Plans view) comes back. Nothing about plans was deleted.
const PLANS_ENABLED = false

// Smart prompt starters for the fresh-chat screen (Perplexity / ChatGPT
// style): four chips that rotate every day, across news, learning,
// writing, coding and fun — tapping one starts that chat for real.
const STARTERS = [
  { label: 'Top news today', prompt: 'What are the top news stories today?' },
  { label: 'Learn something new', prompt: 'Teach me something interesting I can learn in 2 minutes' },
  { label: 'Write a caption', prompt: 'Write a catchy Instagram caption for a photo of a sunset' },
  { label: 'Explain like I’m 10', prompt: 'Explain how airplanes fly like I am 10 years old' },
  { label: 'Plan my day', prompt: 'Help me plan a productive day tomorrow' },
  { label: 'Python for beginners', prompt: 'Give me a beginner-friendly Python example that prints a pattern' },
  { label: 'A short story', prompt: 'Write a very short funny story about a robot learning to cook' },
  { label: 'Improve my English', prompt: 'Teach me 5 useful English phrases for daily conversation' },
  { label: 'Health tips', prompt: 'Give me 5 simple daily health tips' },
  { label: 'Business idea', prompt: 'Give me 3 small business ideas I can start with very little money' },
  { label: 'Today in history', prompt: 'What interesting things happened on this day in history?' },
  { label: 'What can you do?', prompt: 'What can you do?' },
]
const pickStarters = () => {
  const day = Math.floor(Date.now() / 86400000)
  const start = (day * 4) % STARTERS.length
  return [0, 1, 2, 3].map(i => STARTERS[(start + i) % STARTERS.length])
}

export default function App() {
  const [user, setUser] = useState(() => load('fulo_user', null))
  const [view, setView] = useState('chat') // chat|images|plugins|research|video|projects|tasks|study|canvas|explore|settings|help|search|voice
  const [authOpen, setAuthOpen] = useState(false)
  // ChatGPT's mobile sidebar starts closed (you tap the menu button to
  // open it) — on a phone the drawer must not cover the home screen on load.
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 860))
  // On a phone the sidebar is a drawer over the content: tapping any
  // sidebar item must navigate AND close the drawer, or the page behind
  // stays covered. Desktop is unaffected (width > 860).
  const closeDrawerOnMobile = () => { if (typeof window !== 'undefined' && window.innerWidth <= 860) setSidebarOpen(false) }
  const [thinkMode, setThinkMode] = useState(false)
  // Local chat id -> server conversation id. The server is the source of
  // truth for history: without this, every send created a brand-new server
  // conversation and the model never saw earlier turns. Persisted so a
  // reload keeps the link between a local chat and its server history.
  const serverIdsRef = useRef(load('fulo_server_ids', {}))
  const saveServerId = (localId, serverId) => {
    if (!serverId || serverIdsRef.current[localId] === serverId) return
    serverIdsRef.current = { ...serverIdsRef.current, [localId]: serverId }
    save('fulo_server_ids', serverIdsRef.current)
  }
  const forgetServerId = (localId) => {
    const { [localId]: _drop, ...rest } = serverIdsRef.current
    serverIdsRef.current = rest
    save('fulo_server_ids', rest)
  }
  // Chats are deduped on load: at most one empty welcome chat survives.
  const [chats, setChats] = useState(() => dedupeWelcomeChats(load('fulo_chats', [])))
  // Default view: a fresh login or reload lands on the empty "Where should
  // we begin?" screen, like ChatGPT — EXCEPT the first login after signup,
  // when the welcome conversation opens so the welcome message is seen at
  // once. A saved welcome-only chat is kept as the active chat only while
  // this account has never seen the welcome; afterwards it is never
  // auto-opened again.
  const [activeChatId, setActiveChatId] = useState(() => {
    const id = load('fulo_active_chat', null)
    if (!id) return null
    const chat = dedupeWelcomeChats(load('fulo_chats', [])).find(c => c.id === id)
    if (!chat) return null
    if (isWelcomeOnlyChat(chat)) {
      const u = load('fulo_user', null)
      return u && !hasSeenWelcome(u.id) ? id : null
    }
    return id
  })
  const [searching, setSearching] = useState(false)
  const [waking, setWaking] = useState(false)
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState('')
  const [tempChat, setTempChat] = useState(false)
  const [tempPersonalized, setTempPersonalized] = useState(true)
  const [searchQ, setSearchQ] = useState('')
  // Claude-style canvas panel: { title, content } when a long reply is
  // opened in the side panel, null otherwise.
  const [canvas, setCanvas] = useState(null)
  // Smart starters rotate daily so the fresh-chat screen always shows
  // four fresh prompts.
  const starters = useMemo(() => pickStarters(), [])

  useEffect(() => { save('fulo_chats', chats) }, [chats])
  useEffect(() => { save('fulo_active_chat', activeChatId) }, [activeChatId])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t) }, [toast])
  useEffect(() => { if (user) api.me().then(d => d.user && setUser(d.user)).catch(() => {}) }, [])
  // First login after signup — and the first login of an older account
  // that never saw it: open the welcome conversation so the welcome
  // message is SEEN immediately, without hunting in the sidebar. Exactly
  // once per account (tracked per user id); after that, logins land on
  // the fresh "Where should we begin?" screen as before. The local
  // welcome chat is linked to the server welcome conversation (seeded at
  // signup / backfilled on boot), so the first user message continues
  // that conversation instead of creating a duplicate on the server.
  useEffect(() => {
    if (!user?.id || hasSeenWelcome(user.id)) return
    let cancelled = false
    ;(async () => {
      let list = dedupeWelcomeChats(load('fulo_chats', []))
      let serverWelcomeId = null
      try {
        const serverList = await api.listChats()
        const sw = (serverList || []).find(c => c.title === WELCOME_TITLE)
        if (sw) {
          serverWelcomeId = sw.id
          if (!findWelcomeOnlyChat(list)) {
            let msgs = null
            try {
              const d = await api.getChat(sw.id)
              if (Array.isArray(d.messages) && d.messages.length) {
                msgs = d.messages.map(m => ({ role: m.role, content: m.content }))
              }
            } catch { /* fall back to the local welcome text below */ }
            list = ensureWelcomeChat(list, msgs).chats
          }
        }
      } catch { /* server unreachable (cold free-tier instance) — local copy only */ }
      // No server welcome yet: still show the local welcome text, so the
      // first screen after signup is never an empty chat.
      const merged = ensureWelcomeChat(list, null)
      const welcome = merged.welcome
      if (cancelled || !welcome) return
      if (serverWelcomeId) saveServerId(welcome.id, serverWelcomeId)
      setChats(merged.chats)
      setActiveChatId(welcome.id)
      setView('chat')
      markWelcomeSeen(user.id)
    })()
    return () => { cancelled = true }
  }, [user?.id])
  // Warm up the server in the background: on the free tier it sleeps after
  // 15 idle minutes, and waking it early means the first real request is fast.
  useEffect(() => { wakeUp({ tries: 3, delayMs: 4000 }).catch(() => {}) }, [])

  const activeChat = useMemo(() => chats.find(c => c.id === activeChatId) || null, [chats, activeChatId])
  const messages = activeChat ? activeChat.messages : []

  // Login wall: every gated action goes through here.
  const requireAuth = () => {
    if (user) return true
    setToast('Please sign up first to chat with Fulo.AI')
    setAuthOpen(true)
    return false
  }
  const newChat = () => { setActiveChatId(null); setView('chat'); setTempChat(false); closeDrawerOnMobile() }
  const openAuth = () => { closeDrawerOnMobile(); setAuthOpen(true) }

  const handleAuthDone = ({ user: u, welcome }) => {
    setUser(u); save('fulo_user', u); setAuthOpen(false)
    // The welcome conversation is NOT created here: the effect below is the
    // single place that ensures it and opens it exactly once (first login
    // after signup), so a signup and a reload can never create two copies.
    setToast(`Welcome to Fulo.AI, ${u.name || ''}!`.trim())
  }
  const logout = () => { setToken(''); setUser(null); localStorage.removeItem('fulo_user'); setActiveChatId(null); setView('chat'); closeDrawerOnMobile(); api.logout().catch(() => {}) }

  // Returns the final assistant reply text (so Voice mode can read it
  // aloud). `extra.onToken` receives streamed tokens live, in addition to
  // the tokens rendered in the chat. `extra.newChat` forces a fresh chat;
  // `extra.mode` picks a reply mode (study/think) for this message.
  const send = async (text, extra = {}) => {
    if (!requireAuth()) return ''
    if (sending) return ''
    setSending(true)
    let finalReply = ''
    let chatId = activeChatId
    let chat = extra.newChat ? null : activeChat
    if (!chat) {
      chat = { id: uid(), title: text.slice(0, 40), messages: [], createdAt: Date.now() }
      setChats(cs => [chat, ...cs]); setActiveChatId(chat.id); chatId = chat.id
    }
    const update = (fn) => setChats(cs => cs.map(c => c.id === chatId ? fn(c) : c))
    let asstIdx
    if (typeof extra.editIndex === 'number') {
      // Edit-and-resend: replace the user message at editIndex, drop
      // everything after it, and put the fresh assistant placeholder
      // right after it.
      const idx = extra.editIndex
      update(c => ({ ...c, messages: [...c.messages.slice(0, idx), { ...c.messages[idx], content: text, createdAt: Date.now() }, { role: 'assistant', content: '', streaming: true, createdAt: Date.now() }] }))
      asstIdx = idx + 1
    } else {
      const userMsg = { role: 'user', content: text, createdAt: Date.now() }
      update(c => ({ ...c, messages: [...c.messages, userMsg] }))
      asstIdx = chat.messages.length + 1
      update(c => ({ ...c, messages: [...c.messages, { role: 'assistant', content: '', streaming: true, createdAt: Date.now() }] }))
    }
    const looksWeb = /news|today|weather|latest|happened|accident|current|price/i.test(text)
    if (looksWeb) setSearching(true)
    // The assistant message appears immediately — empty + streaming — so
    // the user sees a typing indicator at once instead of a blank screen,
    // and tokens append live as they arrive, like ChatGPT.
    // NOTE: asstIdx comes from `chat.messages` (not the `messages`
    // closure) — when a fresh chat was just created, `messages` still
    // holds the previous chat's list and the index would point past the
    // new chat's messages.
    const appendToken = (t) => update(c => ({ ...c, messages: c.messages.map((m, i) => i === asstIdx ? { ...m, content: m.content + t } : m) }))
    const finishAsst = (content, sources, followups) => { finalReply = content; update(c => ({ ...c, messages: c.messages.map((m, i) => i === asstIdx ? { role: 'assistant', content, sources: sources || [], followups: followups || [], createdAt: Date.now() } : m) })) }
    const stopStreaming = () => update(c => ({ ...c, messages: c.messages.map((m, i) => i === asstIdx ? { ...m, streaming: false } : m) }))
    // Send the server conversation id when this local chat already has
    // one, so the model sees the earlier turns (multi-turn memory, like
    // ChatGPT). Temporary chats never send one — nothing is saved there.
    const mode = extra.mode || (thinkMode ? 'think' : null)
    const sendOpts = { temporary: tempChat }
    if (mode) sendOpts.mode = mode
    if (!tempChat && serverIdsRef.current[chatId]) sendOpts.conversationId = serverIdsRef.current[chatId]
    const serverErrorText = (e) => (e && e.data && typeof e.data.message === 'string' ? e.data.message : '')
    let gotToken = false
    try {
      const data = await api.sendMessageStream(chatId, text, sendOpts, {
        onToken: (t) => { gotToken = true; appendToken(t); extra.onToken && extra.onToken(t) },
        onWake: (w) => setWaking(w),
        onMeta: (m) => { if (m && m.conversationId) saveServerId(chatId, m.conversationId) },
      })
      if (data.conversationId) saveServerId(chatId, data.conversationId)
      // An empty reply must never render as a blank bubble (that is what a
      // safety-blocked answer used to look like) — show the rephrase hint.
      finishAsst(data.reply || "I couldn't answer that one — please try asking it in a different way.", data.sources, data.followups)
    } catch (e) {
      if (!gotToken && !(e && e.streamed)) {
        // Stream failed before the first token — fall back to the plain
        // non-stream route once (protects against a stale/old deploy).
        try {
          const data = await api.sendMessage(chatId, text, sendOpts, (w) => setWaking(w))
          if (data.conversationId) saveServerId(chatId, data.conversationId)
          finishAsst(data.reply || data.message || offlineReply(), data.sources, data.followups)
        } catch (e2) {
          if (e2 && e2.status === 404 && serverIdsRef.current[chatId]) {
            // The server-side conversation is gone (deleted) — forget the
            // stale id and retry once as a fresh chat instead of failing.
            forgetServerId(chatId)
            try {
              const data = await api.sendMessage(chatId, text, { ...sendOpts, conversationId: undefined }, (w) => setWaking(w))
              if (data.conversationId) saveServerId(chatId, data.conversationId)
              finishAsst(data.reply || data.message || offlineReply(), data.sources, data.followups)
            } catch (e3) {
              finishAsst(serverErrorText(e3) || offlineReply(), [])
            }
          } else {
            // Show the server's honest error when it gave one (e.g. the AI
            // model is busy); only the generic "couldn't reach the server"
            // when the request never reached the server at all.
            finishAsst(serverErrorText(e2) || offlineReply(), [])
          }
        }
      } else if (e && e.streamed) {
        // Stream died mid-reply: keep the partial text already shown.
        stopStreaming()
        setToast('The reply stopped early — please send your message again to retry.')
      } else {
        finishAsst(serverErrorText(e) || offlineReply(), [])
      }
    } finally {
      setSearching(false); setWaking(false); setSending(false)
    }
    return finalReply
  }
  // Regenerate the last reply (ChatGPT's regenerate button): the server
  // deletes the old assistant reply and runs the model again on the same
  // question. Only for saved chats — temporary chats have no server
  // history to regenerate from.
  const regenerateLast = async () => {
    if (!requireAuth() || sending || !activeChat || tempChat) return
    const serverId = serverIdsRef.current[activeChat.id]
    if (!serverId) return
    const msgs = activeChat.messages
    let lastAsst = -1
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'assistant' && !msgs[i].streaming) { lastAsst = i; break }
    }
    if (lastAsst < 0) return
    setSending(true)
    const chatId = activeChat.id
    const update = (fn) => setChats(cs => cs.map(c => c.id === chatId ? fn(c) : c))
    update(c => ({ ...c, messages: c.messages.map((m, i) => i === lastAsst ? { ...m, content: '', streaming: true, followups: [] } : m) }))
    try {
      const data = await api.regenerateChat(serverId)
      update(c => ({ ...c, messages: c.messages.map((m, i) => i === lastAsst ? { role: 'assistant', content: data.reply || "I couldn't answer that one — please try asking it in a different way.", sources: data.sources || [], followups: data.followups || [], createdAt: Date.now() } : m) }))
    } catch (e) {
      const msg = (e && e.data && typeof e.data.message === 'string' ? e.data.message : '') || offlineReply()
      update(c => ({ ...c, messages: c.messages.map((m, i) => i === lastAsst ? { role: 'assistant', content: msg, sources: [], followups: [], createdAt: Date.now() } : m) }))
    } finally {
      setSending(false)
    }
  }
  // Edit-and-resend (ChatGPT's edit button): the user fixes their own
  // message, everything after it is dropped, and the edited text is sent
  // again. The server history is truncated first (best effort) so the
  // model never sees the superseded exchange.
  const editUserMessage = async (index, newText) => {
    if (!activeChat || sending) return
    const target = activeChat.messages[index]
    if (!target || target.role !== 'user' || target.content === newText) return
    const serverId = serverIdsRef.current[activeChat.id]
    if (serverId && !tempChat) {
      try {
        const d = await api.getChat(serverId)
        const serverMsgs = Array.isArray(d.messages) ? d.messages : []
        const match = serverMsgs[index]
        if (match && match.role === 'user' && match.content === target.content && match.id) {
          await api.truncateChat(serverId, match.id)
        }
      } catch { /* fall back to a plain re-send; the old text stays in server history */ }
    }
    send(newText, { editIndex: index })
  }
  const onPick = (id, item) => {
    if (id === 'voice') return setView('voice')
    if (id === 'video') return setView('video')
    if (id === 'image') return setView('images')
    if (id === 'files') return setView('images') // photo upload lives on the Images page (same-face editing) — the old dead toast is gone
    if (id === 'research') return setView('research')
    if (id === 'task') return setView('tasks')
    if (id === 'study') return setView('study')
    if (id === 'canvas') return setView('canvas')
    if (id === 'thinking') {
      // Thinking mode is real, not a toast-only label: the next message
      // goes out in 'think' mode and the model reasons longer.
      const next = !thinkMode
      setThinkMode(next)
      setToast(next ? 'Thinking mode on — Fulo.AI will take longer and reason more carefully.' : 'Thinking mode off.')
      return
    }
    setToast(item?.label ? `${item.label} selected.` : '')
  }
  const filteredChats = chats.filter(c => (c.title || '').toLowerCase().includes(searchQ.toLowerCase()))

  if (authOpen) return (
    <div className="app" style={{ display: 'block', overflow: 'auto' }}>
      <AuthFlow onDone={handleAuthDone} onCancel={() => setAuthOpen(false)} />
      {toast && <div className="toast">{toast}</div>}
    </div>
  )

  return (
    <div className="app">
      <Sidebar open={sidebarOpen} view={view} onCloseSidebar={() => setSidebarOpen(false)} onNavigate={(v) => { closeDrawerOnMobile(); if (v === 'search') setView('search'); else if (v === 'help') setView('help'); else if (v === 'plans' && PLANS_ENABLED) setView('plans'); else setView(v) }}
        chats={chats} activeChatId={activeChatId} showPlans={PLANS_ENABLED}
        onSelectChat={(id) => { setActiveChatId(id); setView('chat'); setTempChat(false); closeDrawerOnMobile() }}
        onNewChat={newChat} user={user} onLogin={openAuth} />
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close sidebar" onClick={() => setSidebarOpen(false)} />}
      <main className="main">
        <header className="topbar">
          <div className="top-left">
            {!sidebarOpen && <button className="icon-btn top-menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h9M4 12h16" /></svg>
            </button>}
            {view === 'chat' && <button className="icon-btn" title="Temporary Chat" onClick={() => { if (!requireAuth()) return; setTempChat(!tempChat); setActiveChatId(null) }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
            </button>}
          </div>
          <div className="top-title">
            {view === 'chat' ? <button style={{ fontSize: 17, fontWeight: 600 }} onClick={newChat}>Fulo.AI</button> : <Logo />}
          </div>
          <div className="auth-btns">
            {!user ? <>
              <button className="btn dark" onClick={openAuth}>Log in</button>
            </> : <>
              <span className="top-user">{user.name || user.email}</span>
              <button className="btn" onClick={logout}>Log out</button>
            </>}
          </div>
        </header>

        <div className="content">
          {view === 'chat' && <>
            {tempChat && <div className="note" style={{ maxWidth: 760, margin: '0 auto', width: 'calc(100% - 40px)' }}>
              <b>Temporary Chat</b> — This chat won&apos;t appear in history. Nothing is saved.
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>Personalized <button className={`toggle ${tempPersonalized ? 'on' : ''}`} aria-label="Personalized toggle" onClick={() => setTempPersonalized(!tempPersonalized)} /></label>
            </div>}
            {messages.length === 0 ? (
              <div className="center hero">
                <h1>Where should we begin?</h1>
                <Composer draftKey="fulo_draft_new" onSend={send} onRequireAuth={requireAuth} onPick={onPick} autoFocus disabled={sending} />
                {waking && <p className="note" style={{ maxWidth: 760, margin: '0 auto', width: 'calc(100% - 40px)', textAlign: 'center' }}>Waking up the server — this can take a few seconds…</p>}
                <div className="suggestions">
                  {starters.map(s => (
                    <button key={s.label} className="sugg" onClick={() => { if (!requireAuth()) return; send(s.prompt) }}>{s.label}</button>
                  ))}
                </div>
                <p className="hero-foot">Fulo.AI is AI. By using it, you agree to our <a href="#terms">Terms</a> &amp; <a href="#privacy">Privacy Policy</a>. Chats may be reviewed and used to improve our AI models. <a href="#learn">Learn more</a></p>
              </div>
            ) : (
              <>
                <MessageList messages={messages} searching={searching} isTemp={tempChat}
                  onFollowup={(q) => send(q)}
                  onRegenerate={regenerateLast}
                  onEditUser={editUserMessage}
                  onOpenCanvas={(content) => {
                    const firstLine = String(content || '').split('\n').find(l => l.trim() && !l.trim().startsWith('```')) || 'Canvas'
                    setCanvas({ title: firstLine.replace(/[#*`]/g, '').trim().slice(0, 60) || 'Canvas', content })
                  }} />
                {waking && <p className="note" style={{ maxWidth: 760, margin: '0 auto', width: 'calc(100% - 40px)', textAlign: 'center' }}>Waking up the server — this can take a few seconds…</p>}
                <Composer draftKey={activeChatId ? `fulo_draft_${activeChatId}` : 'fulo_draft_new'} onSend={send} onRequireAuth={requireAuth} onPick={onPick} disabled={sending} />
              </>
            )}
          </>}
          {view === 'images' && <ImagesPage onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'plugins' && <PluginsPage onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'research' && <DeepResearchPage user={user} onRequireAuth={requireAuth} onOpenAuth={openAuth} />}
          {view === 'video' && <VideoPage onRequireAuth={requireAuth} />}
          {view === 'projects' && <ExplorePage tab="projects" onRequireAuth={requireAuth} toast={setToast} onStartChat={(t) => { setView('chat'); send(t, { newChat: true }) }} onStartStudy={(q) => { setView('chat'); send(q, { newChat: true, mode: 'study' }) }} />}
          {view === 'tasks' && <ExplorePage tab="tasks" onRequireAuth={requireAuth} toast={setToast} onStartChat={(t) => { setView('chat'); send(t, { newChat: true }) }} onStartStudy={(q) => { setView('chat'); send(q, { newChat: true, mode: 'study' }) }} />}
          {view === 'study' && <ExplorePage tab="study" onRequireAuth={requireAuth} toast={setToast} onStartChat={(t) => { setView('chat'); send(t, { newChat: true }) }} onStartStudy={(q) => { setView('chat'); send(q, { newChat: true, mode: 'study' }) }} />}
          {view === 'canvas' && <ExplorePage tab="canvas" onRequireAuth={requireAuth} toast={setToast} onStartChat={(t) => { setView('chat'); send(t, { newChat: true }) }} onStartStudy={(q) => { setView('chat'); send(q, { newChat: true, mode: 'study' }) }} />}
          {view === 'explore' && <ExplorePage tab="explore" onRequireAuth={requireAuth} toast={setToast} onStartChat={(t) => { setView('chat'); send(t, { newChat: true }) }} onStartStudy={(q) => { setView('chat'); send(q, { newChat: true, mode: 'study' }) }} />}
          {view === 'settings' && (user ? <SettingsPage user={user} setUser={(u) => { setUser(u); save('fulo_user', u) }} toast={setToast} onLogout={logout} />
            : <div className="center"><h1 className="page-head">Settings</h1><p>Please sign up first to chat with Fulo.AI — and to change settings.</p><button className="btn dark" onClick={openAuth}>Log in or sign up</button></div>)}
          {PLANS_ENABLED && view === 'plans' && <div className="center"><h1 className="page-head">Plans and pricing</h1><div className="card"><b>Free</b><p>Everything in Fulo.AI is free for now — unlimited chat, images, research and more. There are no paid plans yet.</p></div></div>}
          {view === 'help' && <div className="center"><h1 className="page-head">Help</h1><div className="card"><b>Need help?</b><p style={{ color: 'var(--muted)' }}>Ask Fulo.AI in chat, or write to the Fulo.AI team. Fulo.AI was made by ꜱᴀʜɪʟ~ᴋʜᴀɴ — Instagram @is4hiil.</p></div></div>}
          {view === 'search' && <div className="center"><h1 className="page-head">Search chats</h1>
            <input style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="Search your chats…" value={searchQ} onChange={e => setSearchQ(e.target.value)} />
            {filteredChats.map(c => <button key={c.id} className="chat-item" style={{ marginTop: 8 }} onClick={() => { setActiveChatId(c.id); setView('chat'); closeDrawerOnMobile() }}><span>{c.title}</span></button>)}
            {filteredChats.length === 0 && <p style={{ color: 'var(--muted)' }}>No chats found.</p>}
          </div>}
          {view === 'voice' && <VoiceMode onExit={() => setView('chat')} onSend={send} onGoImages={() => setView('images')} requireAuth={requireAuth} />}
        </div>
      </main>
      {toast && <div className="toast">{toast}</div>}
      {canvas && <CanvasPanel title={canvas.title} content={canvas.content} onClose={() => setCanvas(null)} />}
    </div>
  )
}
