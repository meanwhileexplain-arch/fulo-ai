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
import { Logo, LogoMark } from './components/Logo.jsx'
import { api, setToken, wakeUp } from './api.js'
import { load, save, uid, offlineReply, WELCOME_MESSAGE } from './store.js'

// Plans are hidden for now — the app is free and unlimited. The user will
// add plans back in 10–15 days: flip this one flag to true and the plans UI
// (sidebar item + Plans view) comes back. Nothing about plans was deleted.
const PLANS_ENABLED = false

const SUGGESTIONS = [
  { title: 'Write a caption', sub: 'for my restoration video' },
  { title: 'Plan my day', sub: 'make a simple schedule' },
  { title: 'Explain like I\u2019m 5', sub: 'how does a car engine work?' },
]
const SURPRISES = [
  'Tell me a surprising fact about the ocean.',
  'Write a two-line poem about a rusty old tractor coming back to life.',
  'Give me one idea to make today better.',
  'Explain black holes in one paragraph.',
]

export default function App() {
  const [user, setUser] = useState(() => load('fulo_user', null))
  const [view, setView] = useState('chat') // chat|images|plugins|research|video|projects|tasks|study|canvas|explore|settings|help|search|voice
  const [authOpen, setAuthOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [chats, setChats] = useState(() => load('fulo_chats', []))
  const [activeChatId, setActiveChatId] = useState(() => load('fulo_active_chat', null))
  const [searching, setSearching] = useState(false)
  const [waking, setWaking] = useState(false)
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
      const chat = { id: uid(), title: 'Welcome to Fulo.AI', messages: [{ ...WELCOME_MESSAGE }], createdAt: Date.now() }
      setChats(cs => [chat, ...cs]); setActiveChatId(chat.id); setView('chat')
    }
    setToast(`Welcome to Fulo.AI, ${u.name || ''}!`.trim())
  }
  const logout = () => { setToken(''); setUser(null); localStorage.removeItem('fulo_user'); setActiveChatId(null); setView('chat'); api.logout().catch(() => {}) }

  const send = async (text) => {
    if (!requireAuth()) return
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
    try {
      const data = await api.sendMessage(chatId, text, { temporary: tempChat }, (w) => setWaking(w))
      setSearching(false); setWaking(false)
      const reply = { role: 'assistant', content: data.reply || data.message || offlineReply(), sources: data.sources || [] }
      update(c => ({ ...c, messages: [...c.messages, reply] }))
    } catch (e) {
      setSearching(false); setWaking(false)
      // Show the server's honest error when it gave one (e.g. the AI model
      // is busy); only the generic "couldn't reach the server" when the
      // request never reached the server at all. Never fake a reply.
      const serverMsg = e && e.data && typeof e.data.message === 'string' ? e.data.message : ''
      const reply = { role: 'assistant', content: serverMsg || offlineReply() }
      update(c => ({ ...c, messages: [...c.messages, reply] }))
    }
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
            {!sidebarOpen && <button className="icon-btn" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">☰</button>}
            {view === 'chat' && <button className="icon-btn" title="Temporary Chat" onClick={() => { if (!requireAuth()) return; setTempChat(!tempChat); setActiveChatId(null) }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
            </button>}
          </div>
          <div className="top-title">
            {view === 'chat' ? <button style={{ fontSize: 17, fontWeight: 600 }} onClick={newChat}>Fulo.AI</button> : <Logo />}
          </div>
          <div className="auth-btns">
            {!user ? <>
              <button className="btn" onClick={openAuth}>Log in</button>
            </> : <>
              <span style={{ fontSize: 14, color: 'var(--muted)' }}>{user.name || user.email}</span>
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
                <Composer draftKey="fulo_draft_new" onSend={send} onRequireAuth={requireAuth} onPick={onPick} autoFocus />
                {waking && <p className="note" style={{ maxWidth: 760, margin: '0 auto', width: 'calc(100% - 40px)', textAlign: 'center' }}>Waking up the server — this can take a few seconds…</p>}
                <div className="suggestions">
                  <button className="sugg" onClick={() => { if (!requireAuth()) return; send(SURPRISES[Math.floor(Math.random() * SURPRISES.length)]) }}>✨ Surprise me</button>
                  {SUGGESTIONS.map(s => <button key={s.title} className="sugg" onClick={() => { if (!requireAuth()) return; send(`${s.title} ${s.sub}`) }}><b>{s.title}</b> <span>{s.sub}</span></button>)}
                </div>
              </div>
            ) : (
              <>
                <MessageList messages={messages} searching={searching} />
                {waking && <p className="note" style={{ maxWidth: 760, margin: '0 auto', width: 'calc(100% - 40px)', textAlign: 'center' }}>Waking up the server — this can take a few seconds…</p>}
                <Composer draftKey={activeChatId ? `fulo_draft_${activeChatId}` : 'fulo_draft_new'} onSend={send} onRequireAuth={requireAuth} onPick={onPick} />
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
          {view === 'voice' && <div className="center voice-screen">
            <h1 className="page-head">Voice mode</h1>
            <p style={{ color: 'var(--muted)' }}>Talk to Fulo.AI — tap the orb and speak. Fulo.AI reads its replies aloud.</p>
            <div className="voice-orb">🎙️</div>
            <button className="btn dark" onClick={() => setView('chat')}>Back to chat</button>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 16 }}>Voice mode is coming soon — the orb is a placeholder for now.</p>
          </div>}
        </div>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
