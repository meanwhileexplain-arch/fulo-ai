import React from 'react'
import { LogoMark } from './Logo.jsx'

export default function Sidebar({ open, view, onNavigate, onCloseSidebar, chats, activeChatId, onSelectChat, onNewChat, user, onLogin }) {
  const item = (id, icon, label) => (
    <button key={id} className={`side-item ${view === id ? 'active' : ''}`} onClick={() => onNavigate(id)}>
      <span className="ico">{icon}</span>{label}
    </button>
  )
  return (
    <aside className={`sidebar ${open ? '' : 'closed'}`} aria-label="Sidebar">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 6px 10px' }}>
        <LogoMark size={28} />
        <button className="icon-btn" title="Close sidebar" onClick={onCloseSidebar} aria-label="Close sidebar">‹</button>
      </div>
      <nav>
        <button className="side-item" onClick={onNewChat}><span className="ico">✎</span>New chat</button>
        <button className="side-item" onClick={() => onNavigate('search')}><span className="ico">🔍</span>Search chats</button>
        {item('images', '🖼️', 'Images')}
        {item('plugins', '🧩', 'Plugins')}
        {item('research', '🔬', 'Deep research')}
        {item('video', '🎬', 'Video')}
        {item('projects', '📁', 'Projects')}
        {item('explore', '🧭', 'Explore')}
        {item('tasks', '✓', 'Tasks')}
        {item('plans', '⬆️', 'See plans and pricing')}
        <div className="side-section">Chats</div>
        {chats.length === 0 && <div style={{ padding: '4px 10px', color: '#6b7280', fontSize: 13 }}>No chats yet</div>}
        {chats.map(c => (
          <button key={c.id} className="chat-item" onClick={() => onSelectChat(c.id)}>
            <span>{c.title || 'New chat'}</span>
          </button>
        ))}
        <div style={{ flex: 1 }} />
        {item('help', '❓', 'Help')}
        {item('settings', '⚙️', 'Settings')}
      </nav>
      {!user && (
        <div className="login-panel">
          <b style={{ fontSize: 14 }}>Log in or sign up</b>
          <p>Save chats, generate images and more.</p>
          <button className="btn dark" style={{ width: '100%' }} onClick={onLogin}>Log in</button>
        </div>
      )}
      {user && <div className="login-panel"><b style={{ fontSize: 14 }}>{user.name || user.email}</b><p>{user.email}</p></div>}
    </aside>
  )
}
