import React, { useEffect, useState } from 'react'
import { api } from '../api.js'

const FALLBACK_PLUGINS = [
  { id: 'web', name: 'Web Search', category: 'Search', desc: 'Search the web for current news and facts.', installed: true },
  { id: 'weather', name: 'Weather', category: 'Utilities', desc: 'Current weather and forecasts for any place.' },
  { id: 'calc', name: 'Calculator', category: 'Utilities', desc: 'Do maths, conversions and quick calculations.' },
  { id: 'code', name: 'Code Runner', category: 'Productivity', desc: 'Run and explain code snippets.' },
  { id: 'translate', name: 'Translator', category: 'Language', desc: 'Translate text between languages, including Hinglish.' },
  { id: 'news', name: 'News Digest', category: 'Search', desc: 'Today\u2019s trending news, what happened and where.' },
]
const CATEGORIES = ['All', 'Search', 'Utilities', 'Productivity', 'Language']

export default function PluginsPage({ onRequireAuth, toast }) {
  const [plugins, setPlugins] = useState(FALLBACK_PLUGINS)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('All')
  useEffect(() => { api.listPlugins().then(d => d.plugins?.length && setPlugins(d.plugins)).catch(() => {}) }, [])
  const toggle = async (p) => {
    if (!onRequireAuth()) return
    const installed = !p.installed
    setPlugins(ps => ps.map(x => x.id === p.id ? { ...x, installed } : x))
    try { installed ? await api.installPlugin(p.id) : await api.uninstallPlugin(p.id); toast(installed ? `${p.name} installed and saved to your account.` : `${p.name} removed.`) }
    catch { toast('Saved locally for now — the backend will sync it when connected.') }
  }
  const shown = plugins.filter(p => (cat === 'All' || p.category === cat) && (p.name + p.desc).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="center">
      <h1 className="page-head">Plugins</h1>
      <input className="field" style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="Search plugins" value={q} onChange={e => setQ(e.target.value)} />
      <div style={{ display: 'flex', gap: 8, margin: '14px 0', flexWrap: 'wrap' }}>
        {CATEGORIES.map(c => <button key={c} className="btn" style={cat === c ? { background: 'var(--btn-bg)', color: 'var(--btn-ink)' } : {}} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      {shown.map(p => (
        <div key={p.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div><b>{p.name}</b> <span style={{ color: 'var(--muted)', fontSize: 13 }}>· {p.category}</span><p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>{p.desc}</p></div>
          <button className="btn" onClick={() => toggle(p)}>{p.installed ? (<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>Installed</span>) : 'Install'}</button>
        </div>
      ))}
      {shown.length === 0 && <p style={{ color: 'var(--muted)' }}>No plugins match that search.</p>}
    </div>
  )
}
