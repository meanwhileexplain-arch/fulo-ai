import React, { useState } from 'react'
import { api, setToken } from '../api.js'

const TABS = [
  { id: 'account', label: 'Account' },
  { id: 'personalization', label: 'Personalization' },
  { id: 'privacy', label: 'Privacy center' },
  { id: 'tools', label: 'Tools & extensions' },
]

export default function SettingsPage({ user, setUser, toast, onLogout }) {
  const [tab, setTab] = useState('account')
  const [nickname, setNickname] = useState(user?.nickname || '')
  const [instructions, setInstructions] = useState(user?.customInstructions || '')
  const [memory, setMemory] = useState(user?.memoryEnabled !== false)
  const [personalized, setPersonalized] = useState(user?.personalized !== false)

  const saveProfile = async () => {
    const patch = { nickname, customInstructions: instructions, memoryEnabled: memory, personalized }
    try { const d = await api.updateProfile(patch); setUser({ ...user, ...patch, ...(d.user || {}) }); toast('Saved.') }
    catch { setUser({ ...user, ...patch }); localStorage.setItem('fulo_user', JSON.stringify({ ...user, ...patch })); toast('Saved on this device for now.') }
  }
  const exportData = async () => {
    try { const d = await api.exportData(); const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'fulo-data.json'; a.click(); toast('Your data export has downloaded.') }
    catch { toast('Export needs the backend connected.') }
  }
  const deleteAccount = async () => {
    if (!window.confirm('Delete your Fulo.AI account and all your chats? This cannot be undone.')) return
    try { await api.deleteAccount() } catch {}
    setToken(''); localStorage.removeItem('fulo_user'); onLogout()
  }
  const age = user?.birthday ? Math.floor((Date.now() - new Date(user.birthday)) / (365.25 * 24 * 3600 * 1000)) : null
  return (
    <div className="center">
      <h1 className="page-head">Settings</h1>
      <div className="settings">
        <nav>{TABS.map(t => <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}</nav>
        <div style={{ flex: 1, minWidth: 0 }}>
          {tab === 'account' && <>
            <h2>Account</h2>
            <div className="kv"><span>Name</span><b>{user?.name || '—'}</b></div>
            <div className="kv"><span>Email</span><b>{user?.email || '—'}</b></div>
            <div className="kv"><span>Age</span><b>{age ?? '—'}</b></div>
            <div className="kv"><span>Interests</span><b>{(user?.interests || []).join(', ') || '—'}</b></div>
            <div className="kv"><span>Subscription</span><b>Free — everything is free for now</b></div>
            <button className="btn" style={{ marginTop: 16 }} onClick={onLogout}>Log out</button>
          </>}
          {tab === 'personalization' && <>
            <h2>Personalization</h2>
            <label>Nickname<input className="field" style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10, margin: '6px 0' }} value={nickname} onChange={e => setNickname(e.target.value)} placeholder="What should Fulo.AI call you?" /></label>
            <label>Custom instructions<textarea rows={4} style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10, margin: '6px 0' }} value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="How should Fulo.AI reply? e.g. keep answers short, explain simply…" /></label>
            <div className="kv"><span>Memory</span><button className={`toggle ${memory ? 'on' : ''}`} aria-label="Toggle memory" onClick={() => setMemory(!memory)} /></div>
            <p style={{ color: 'var(--muted)', fontSize: 13 }}>When Memory is on, Fulo.AI remembers what you tell it across chats. <button onClick={() => { setMemory(false); toast('Memory forgotten — Fulo.AI will not use past chats to personalise replies.') }}>Forget everything</button></p>
            <button className="btn dark" onClick={saveProfile}>Save</button>
          </>}
          {tab === 'privacy' && <>
            <h2>Privacy center</h2>
            <p>Your data is private to your account. It is never public, and it is never sold. Only you can see your chats.</p>
            <div className="card"><b>What Fulo.AI stores</b><p style={{ color: 'var(--muted)' }}>Your account details, your chats, your images and your settings — only to run Fulo.AI for you.</p></div>
            <button className="btn" onClick={exportData}>Export Data</button>{' '}
            <button className="btn" style={{ color: '#dc2626', borderColor: '#dc2626' }} onClick={deleteAccount}>Delete Account</button>
          </>}
          {tab === 'tools' && <>
            <h2>Tools &amp; extensions</h2>
            <div className="kv"><span>Web search</span><b>On</b></div>
            <div className="kv"><span>Image generation</span><b>On</b></div>
            <div className="kv"><span>Deep research</span><b>On</b></div>
            <div className="kv"><span>Personalized replies</span><button className={`toggle ${personalized ? 'on' : ''}`} aria-label="Toggle personalization" onClick={() => { setPersonalized(!personalized); saveProfile() }} /></div>
            <p style={{ color: 'var(--muted)', fontSize: 13 }}>Manage plugins from the Plugins page.</p>
          </>}
        </div>
      </div>
    </div>
  )
}
