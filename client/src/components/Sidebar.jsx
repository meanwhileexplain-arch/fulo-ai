import React from 'react'
import { Logo } from './Logo.jsx'

// Sidebar, ordered like ChatGPT's: Search chats, New chat, Images, Plugins,
// Help, "Deep research", Settings — then the Fulo.AI extras (Video,
// Projects, Explore, Tasks) and the chat list. No plans anywhere: Fulo.AI
// is free and unlimited. Logged out, the bottom panel is ChatGPT's
// "Get responses tailored to you" panel with a Log in button. Logged in,
// the account sits at the bottom.
const I = ({ d, filled }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)
const ICONS = {
  search: <I d="M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 0L20 20" />,
  pencil: <I d="M16.5 4.5l3 3L8 19H5v-3L16.5 4.5z" />,
  images: <I d="M4 5h16v14H4z M4 15l4-4 4 4 3-3 5 5" />,
  plugins: <I d="M9 3v3H6a2 2 0 0 0-2 2v3H2v2h2v3a2 2 0 0 0 2 2h3v3h2v-3h3a2 2 0 0 0 2-2v-3h2v-2h-2V8a2 2 0 0 0-2-2h-3V3H9z" />,
  plans: <I d="M12 20V10m0 0l-4 4m4-4l4 4M5 4h14" />,
  help: <I d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13a2.5 2.5 0 0 1 2.4 3.2c-.3 1.2-1.4 1.8-2.4 2.3v.5m0 2.5v.5" />,
  research: <I d="M3 21l9-9M12 12l2.5-2.5M14.5 9.5L17 7M17 7l2.5-2.5M8 16l-3 6M8 16l5.5 3.5" />,
  settings: <I d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.5-3l1.8-1.4-1.8-3.1-2.1.8a7 7 0 0 0-1.7-1L15.3 5h-3.6l-.4 2.3a7 7 0 0 0-1.7 1l-2.1-.8-1.8 3.1L7.5 12l-1.8 1.4 1.8 3.1 2.1-.8a7 7 0 0 0 1.7 1l.4 2.3h3.6l.4-2.3a7 7 0 0 0 1.7-1l2.1.8 1.8-3.1L19.5 12z" />,
  video: <I d="M4 5h16v14H4z M10 9.5l5 2.5-5 2.5z" filled />,
  projects: <I d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />,
  explore: <I d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm3.5-12.5L12 12l-3.5 3.5L12 12l3.5-3.5z" />,
  tasks: <I d="M5 12.5l4.5 4.5L19 7.5" />,
}

export default function Sidebar({ open, view, onNavigate, onCloseSidebar, chats, activeChatId, onSelectChat, onNewChat, user, onLogin, showPlans }) {
  const item = (id, icon, label) => (
    <button key={id} className={`side-item ${view === id ? 'active' : ''}`} onClick={() => onNavigate(id)}>
      <span className="ico">{ICONS[icon]}</span>{label}
    </button>
  )
  return (
    <aside className={`sidebar ${open ? '' : 'closed'}`} aria-label="Sidebar">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px 10px' }}>
        <Logo size={28} />
        <button className="icon-btn" title="Close sidebar" onClick={onCloseSidebar} aria-label="Close sidebar">‹</button>
      </div>
      <nav>
        <button className="side-item" onClick={() => onNavigate('search')}><span className="ico">{ICONS.search}</span>Search chats</button>
        <button className="side-item" onClick={onNewChat}><span className="ico">{ICONS.pencil}</span>New chat</button>
        {item('images', 'images', 'Images')}
        {item('plugins', 'plugins', 'Plugins')}
        {showPlans && item('plans', 'plans', 'See plans and pricing')}
        {item('help', 'help', 'Help')}
        {item('research', 'research', 'Deep research')}
        {item('settings', 'settings', 'Settings')}
        {item('video', 'video', 'Video')}
        {item('projects', 'projects', 'Projects')}
        {item('explore', 'explore', 'Explore')}
        {item('tasks', 'tasks', 'Tasks')}
        <div className="side-section">Chats</div>
        {chats.length === 0 && <div style={{ padding: '4px 10px', color: 'var(--muted)', fontSize: 13 }}>No chats yet</div>}
        {chats.map(c => (
          <button key={c.id} className="chat-item" onClick={() => onSelectChat(c.id)}>
            <span>{c.title || 'New chat'}</span>
          </button>
        ))}
        <div style={{ flex: 1 }} />
      </nav>
      {!user && (
        <>
          <div className="login-panel">
            <b style={{ fontSize: 14 }}>Get responses tailored to you</b>
            <p>Log in to get answers based on saved chats, plus create images and upload files.</p>
            <button className="btn panel" onClick={onLogin}>Log in</button>
          </div>
          <div className="side-bottom">
            <button className="chat-fab" onClick={onNewChat}><span className="ico">{ICONS.pencil}</span>Chat</button>
            <button className="gear-btn" title="Settings" aria-label="Settings" onClick={() => onNavigate('settings')}>{ICONS.settings}</button>
          </div>
        </>
      )}
      {user && <button className="login-panel" style={{ textAlign: 'left', width: '100%', cursor: 'pointer' }} title="Account settings" onClick={() => onNavigate('settings')}><b style={{ fontSize: 14 }}>{user.name || user.email}</b><p>{user.email}</p></button>}
    </aside>
  )
}
