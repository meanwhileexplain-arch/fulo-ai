import React, { useEffect, useState } from 'react'
import { api } from '../api.js'

// Customize, like ChatGPT's Customize screen (Jeri's screenshots):
// Personality, Memory, Plugins — plus the account connections. Email,
// Calendar and Contacts are honestly "Coming soon": Fulo.AI has no
// Google OAuth, so no connection is faked. Location is a real toggle:
// when on, the app sends the device timezone with chat requests.
const PERSONALITIES = [
  { id: 'default', label: 'Default', desc: 'Balanced, helpful replies' },
  { id: 'friendly', label: 'Friendly', desc: 'Warm, encouraging, conversational' },
  { id: 'professional', label: 'Professional', desc: 'Formal, precise, business-like' },
  { id: 'concise', label: 'Concise', desc: 'As brief as possible' },
  { id: 'playful', label: 'Playful', desc: 'Light-hearted, with gentle humour' },
]

export default function CustomizePage({ user, setUser, toast, onNavigate }) {
  const [personality, setPersonality] = useState(user?.personality || 'default')
  const [memories, setMemories] = useState(null)
  const [newMemory, setNewMemory] = useState('')
  const [location, setLocation] = useState(user?.locationEnabled === true)

  useEffect(() => {
    let cancelled = false
    api.listMemories().then(list => { if (!cancelled) setMemories(list) }).catch(() => { if (!cancelled) setMemories([]) })
    return () => { cancelled = true }
  }, [])

  const savePatch = async (patch, silent) => {
    const next = { ...user, ...patch }
    try {
      const d = await api.updateProfile(patch)
      setUser({ ...next, ...(d.user || {}) })
      if (!silent) toast('Saved.')
    } catch {
      setUser(next)
      if (!silent) toast('Saved on this device for now.')
    }
  }
  const pickPersonality = async (id) => {
    setPersonality(id)
    await savePatch({ personality: id }, true)
    toast(`Personality: ${PERSONALITIES.find(p => p.id === id)?.label}.`)
  }
  const toggleLocation = async () => {
    const next = !location; setLocation(next)
    await savePatch({ locationEnabled: next }, true)
    toast(next ? 'Location on — your timezone is shared with chat for time-sensitive answers.' : 'Location off.')
  }
  const addMemory = async () => {
    const text = newMemory.trim()
    if (!text) return
    try {
      const d = await api.addMemory(text)
      setMemories(m => [d.memory || { id: String(Date.now()), content: text, createdAt: new Date().toISOString() }, ...(m || [])])
      setNewMemory('')
      toast('Saved to memory.')
    } catch { toast('Could not save that memory. Please try again.') }
  }
  const removeMemory = async (id) => {
    try { await api.deleteMemory(id); setMemories(m => (m || []).filter(x => x.id !== id)); toast('Memory deleted.') }
    catch { toast('Could not delete that memory. Please try again.') }
  }
  const forgetAll = async () => {
    if (!window.confirm('Forget everything Fulo.AI remembers about you?')) return
    try { await api.clearMemories(); setMemories([]); toast('All memories forgotten.') }
    catch { toast('Could not clear memories. Please try again.') }
  }

  return (
    <div className="center">
      <h1 className="page-head">Customize</h1>
      <div className="set-list">
        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Personality</h2>
        <div className="set-group">
          {PERSONALITIES.map(p => (
            <button key={p.id} className="set-row" onClick={() => pickPersonality(p.id)}>
              <span>{p.label}<span className="sub">{p.desc}</span></span>
              <span className="val">{personality === p.id ? '✓' : ''} ›</span>
            </button>
          ))}
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Memory</h2>
        <div className="set-group">
          <div className="set-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <span style={{ display: 'flex', gap: 8 }}>
              <input className="field" style={{ flex: 1, minWidth: 0, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--input)', color: 'var(--text)' }} value={newMemory} onChange={e => setNewMemory(e.target.value)} placeholder="Add something to remember…" aria-label="Add a memory"
                onKeyDown={e => { if (e.key === 'Enter') addMemory() }} />
              <button className="btn dark" disabled={!newMemory.trim()} onClick={addMemory}>Add</button>
            </span>
            <span className="set-note">Tip: in any chat, say “remember that …” and Fulo.AI saves it here.</span>
          </div>
          {memories === null && <div className="set-row"><span style={{ color: 'var(--muted)' }}>Loading memories…</span></div>}
          {memories && memories.length === 0 && <div className="set-row"><span style={{ color: 'var(--muted)' }}>Nothing saved yet.</span></div>}
          {memories && memories.map(m => (
            <div key={m.id} className="set-row">
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{m.content}<span className="sub">{m.createdAt ? new Date(m.createdAt).toLocaleDateString() : ''}</span></span>
              <button className="btn" onClick={() => removeMemory(m.id)}>Delete</button>
            </div>
          ))}
          {memories && memories.length > 0 && (
            <button className="set-row" onClick={forgetAll}><span>Forget everything</span><span className="val">›</span></button>
          )}
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Plugins</h2>
        <div className="set-group">
          <button className="set-row" onClick={() => onNavigate && onNavigate('plugins')}>
            <span>Plugins<span className="sub">Manage the tools Fulo.AI can use</span></span>
            <span className="val">›</span>
          </button>
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Connected accounts</h2>
        <div className="set-group">
          <div className="set-row"><span>Email<span className="sub">Coming soon — Fulo.AI has no email connection yet.</span></span><span className="val">Coming soon</span></div>
          <div className="set-row"><span>Calendar<span className="sub">Coming soon — Fulo.AI has no calendar connection yet.</span></span><span className="val">Coming soon</span></div>
          <div className="set-row"><span>Contacts<span className="sub">Coming soon — Fulo.AI has no contacts connection yet.</span></span><span className="val">Coming soon</span></div>
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Location</h2>
        <div className="set-group">
          <div className="set-row">
            <span>Location<span className="sub">Share your timezone so time-sensitive answers match where you are</span></span>
            <button className={`toggle ${location ? 'on' : ''}`} aria-label="Toggle location" onClick={toggleLocation} />
          </div>
        </div>
      </div>
    </div>
  )
}
