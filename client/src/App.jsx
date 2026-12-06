import React, { useEffect, useMemo, useState } from 'react'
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
import { Logo, LogoMark } from './components/Logo.jsx'
import { api, setToken, wakeUp } from './api.js'
import { load, save, uid, offlineReply, WELCOME_MESSAGE, WELCOME_TITLE, isWelcomeOnlyChat, dedupeWelcomeChats } from './store.js'

// Plans are hidden for now — the app is free and unlimited. The user will
// add plans back in 10–15 days: flip this one flag to true and the plans UI
// (sidebar item + Plans view) comes back. Nothing about plans was deleted.
const PLANS_ENABLED = false

export default function App() {
  const [user, setUser] = useState(() => load('fulo_user', null))
  const [view, setView] = useState('chat') // chat|images|plugins|research|video|projects|tasks|study|canvas|explore|settings|help|search|voice
  const [authOpen, setAuthOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // Chats are deduped on load: at most one empty welcome chat survives.
  const [chats, setChats] = useState(() => dedupeWelcomeChats(load('fulo_chats', [])))
  // Never auto-open the welcome conversation as the default view: a fresh
  // login or reload lands on the empty "Where should we begin?" screen,
  // like ChatGPT. The welcome chat stays in the sidebar history and opens
  // only when the user taps it.
  const [activeChatId, setActiveChatId] = useState(() => {
    const id = load('fulo_active_chat', null)
    if (!id) return null
    const chat = dedupeWelcomeChats(load('fulo_chats', [])).find(c => c.id === id)
    return chat && isWelcomeOnlyChat(chat) ? null : id
  })
  const [searching, setSearching] = useState(false)
  const [waking, setWaking] = useState(false)
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState('')
  const [tempChat, setTempChat] = useState(false)
  const [tempPersonalized, setTempPersonalized] = useState(true)
  const [searchQ, setSearchQ] = useState('')

  useEffect(() => { save('fulo_chats', chats) }, [chats])
  useEffect(() => { save('fulo_active_chat', activeChatId) }, [activeChatId])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t) }, [toast])
  useEffect(() => { if (user) api.me().then(d => d.user && setUser(d.user)).catch(() => {}) }, [])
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
  const newChat = () => { setActiveChatId(null); setView('chat'); setTempChat(false) }
  const openAuth = () => setAuthOpen(true)

  const handleAuthDone = ({ user: u, welcome }) => {
    setUser(u); save('fulo_user', u); setAuthOpen(false)
    if (welcome) {
      // The welcome message lives exactly once: only in the first chat
      // created at signup. Never create a second copy, and never auto-open
      // it — the user lands on a fresh empty chat screen, like ChatGPT.
      setChats(cs => {
        const next = dedupeWelcomeChats(cs)
        if (next.some(isWelcomeOnlyChat)) return next
        const chat = { id: uid(), title: WELCOME_TITLE, messages: [{ ...WELCOME_MESSAGE }], createdAt: Date.now() }
        return [chat, ...next]
      })
      setActiveChatId(null)
    }
    setToast(`Welcome to Fulo.AI, ${u.name || ''}!`.trim())
  }
  const logout = () => { setToken(''); setUser(null); localStorage.removeItem('fulo_user'); setActiveChatId(null); setView('chat'); api.logout().catch(() => {}) }

  // Returns the final assistant reply text (so Voice mode can read it
  // aloud). `extra.onToken` receives streamed tokens live, in addition to
  // the tokens rendered in the chat.
  const send = async (text, extra = {}) => {
    if (!requireAuth()) return ''
    if (sending) return ''
    setSending(true)
    let finalReply = ''
    let chatId = activeChatId
    let chat = activeChat
    if (!chat) {
      chat = { id: uid(), title: text.slice(0, 40), messages: [], createdAt: Date.now() }
      setChats(cs => [chat, ...cs]); setActiveChatId(chat.id); chatId = chat.id
    }
    const userMsg = { role: 'user', content: text }
    const update = (fn) => setChats(cs => cs.map(c => c.id === chatId ? fn(c) : c))
    update(c => ({ ...c, messages: [...c.messages, userMsg] }))
    const looksWeb = /news|today|weather|latest|happened|accident|current|price/i.test(text)
    if (looksWeb) setSearching(true)
    // The assistant message appears immediately — empty + streaming — so
    // the user sees a typing indicator at once instead of a blank screen,
    // and tokens append live as they arrive, like ChatGPT.
    const asstIdx = messages.length + 1
    update(c => ({ ...c, messages: [...c.messages, { role: 'assistant', content: '', streaming: true }] }))
    const appendToken = (t) => update(c => ({ ...c, messages: c.messages.map((m, i) => i === asstIdx ? { ...m, content: m.content + t } : m) }))
    const finishAsst = (content, sources) => { finalReply = content; update(c => ({ ...c, messages: c.messages.map((m, i) => i === asstIdx ? { role: 'assistant', content, sources: sources || [] } : m) })) }
    const stopStreaming = () => update(c => ({ ...c, messages: c.messages.map((m, i) => i === asstIdx ? { ...m, streaming: false } : m) }))
    let gotToken = false
    try {
      const data = await api.sendMessageStream(chatId, text, { temporary: tempChat }, {
        onToken: (t) => { gotToken = true; appendToken(t); extra.onToken && extra.onToken(t) },
        onWake: (w) => setWaking(w),
      })
      finishAsst(data.reply || '', data.sources)
    } catch (e) {
      if (!gotToken && !(e && e.streamed)) {
        // Stream failed before the first token — fall back to the plain
        // non-stream route once (protects against a stale/old deploy).
        try {
          const data = await api.sendMessage(chatId, text, { temporary: tempChat }, (w) => setWaking(w))
          finishAsst(data.reply || data.message || offlineReply(), data.sources)
        } catch (e2) {
          // Show the server's honest error when it gave one (e.g. the AI
          // model is busy); only the generic "couldn't reach the server"
          // when the request never reached the server at all.
          const serverMsg = e2 && e2.data && typeof e2.data.message === 'string' ? e2.data.message : ''
          finishAsst(serverMsg || offlineReply(), [])
        }
      } else if (e && e.streamed) {
        // Stream died mid-reply: keep the partial text already shown.
        stopStreaming()
        setToast('The reply stopped early — please send your message again to retry.')
      } else {
        const serverMsg = e && e.data && typeof e.data.message === 'string' ? e.data.message : ''
        finishAsst(serverMsg || offlineReply(), [])
      }
    } finally {
      setSearching(false); setWaking(false); setSending(false)
    }
    return finalReply
  }
  const onPick = (id, item) => {
    if (id === 'voice') return setView('voice')
    if (id === 'video') return setView('video')
    if (id === 'image') return setView('images')
    if (id === 'research') return setView('research')
    if (id === 'task') return setView('tasks')
    if (id === 'study') return setView('study')
    if (id === 'canvas') return setView('canvas')
    if (id === 'thinking') return setToast('Thinking mode on for your next message — Fulo.AI will take longer and reason more carefully.')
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
      <Sidebar open={sidebarOpen} view={view} onCloseSidebar={() => setSidebarOpen(false)} onNavigate={(v) => { if (v === 'search') setView('search'); else if (v === 'help') setView('help'); else if (v === 'plans' && PLANS_ENABLED) setView('plans'); else setView(v) }}
        chats={chats} activeChatId={activeChatId} showPlans={PLANS_ENABLED}
        onSelectChat={(id) => { setActiveChatId(id); setView('chat'); setTempChat(false) }}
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
                  <button className="sugg" onClick={() => { if (!requireAuth()) return; send('What can you do?') }}>What can you do?</button>
                </div>
              </div>
            ) : (
              <>
                <MessageList messages={messages} searching={searching} />
                {waking && <p className="note" style={{ maxWidth: 760, margin: '0 auto', width: 'calc(100% - 40px)', textAlign: 'center' }}>Waking up the server — this can take a few seconds…</p>}
                <Composer draftKey={activeChatId ? `fulo_draft_${activeChatId}` : 'fulo_draft_new'} onSend={send} onRequireAuth={requireAuth} onPick={onPick} disabled={sending} />
              </>
            )}
          </>}
          {view === 'images' && <ImagesPage onRequireAuth={requireAuth} toast={setToast} onSendImage={(p) => send(`Create an image: ${p}`)} />}
          {view === 'plugins' && <PluginsPage onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'research' && <DeepResearchPage user={user} onRequireAuth={requireAuth} onOpenAuth={openAuth} />}
          {view === 'video' && <VideoPage onRequireAuth={requireAuth} />}
          {view === 'projects' && <ExplorePage tab="projects" onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'tasks' && <ExplorePage tab="tasks" onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'study' && <ExplorePage tab="study" onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'canvas' && <ExplorePage tab="canvas" onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'explore' && <ExplorePage tab="explore" onRequireAuth={requireAuth} toast={setToast} />}
          {view === 'settings' && (user ? <SettingsPage user={user} setUser={(u) => { setUser(u); save('fulo_user', u) }} toast={setToast} onLogout={logout} />
            : <div className="center"><h1 className="page-head">Settings</h1><p>Please sign up first to chat with Fulo.AI — and to change settings.</p><button className="btn dark" onClick={openAuth}>Log in or sign up</button></div>)}
          {PLANS_ENABLED && view === 'plans' && <div className="center"><h1 className="page-head">Plans and pricing</h1><div className="card"><b>Free</b><p>Everything in Fulo.AI is free for now — unlimited chat, images, research and more. There are no paid plans yet.</p></div></div>}
          {view === 'help' && <div className="center"><h1 className="page-head">Help</h1><div className="card"><b>Need help?</b><p style={{ color: 'var(--muted)' }}>Ask Fulo.AI in chat, or write to the Fulo.AI team. Fulo.AI was made by ꜱᴀʜɪʟ~ᴋʜᴀɴ — Instagram @is4hiil.</p></div></div>}
          {view === 'search' && <div className="center"><h1 className="page-head">Search chats</h1>
            <input style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="Search your chats…" value={searchQ} onChange={e => setSearchQ(e.target.value)} />
            {filteredChats.map(c => <button key={c.id} className="chat-item" style={{ marginTop: 8 }} onClick={() => { setActiveChatId(c.id); setView('chat') }}><span>{c.title}</span></button>)}
            {filteredChats.length === 0 && <p style={{ color: 'var(--muted)' }}>No chats found.</p>}
          </div>}
          {view === 'voice' && <VoiceMode onExit={() => setView('chat')} onSend={send} onGoImages={() => setView('images')} requireAuth={requireAuth} />}
        </div>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
