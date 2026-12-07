import React, { useState } from 'react'
import Markdown from '../components/Markdown.jsx'
import { api } from '../api.js'

export default function DeepResearchPage({ user, onRequireAuth, onOpenAuth }) {
  const [q, setQ] = useState('')
  const [report, setReport] = useState(null)
  const [sources, setSources] = useState([])
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (!q.trim()) return
    if (!onRequireAuth()) return
    setBusy(true); setReport(null); setSources([])
    try { const d = await api.deepResearch(q); setReport(d.report || d); setSources(Array.isArray(d.sources) ? d.sources : []) }
    catch { setReport({ error: 'Deep research failed. Please try again.' }) }
    finally { setBusy(false) }
  }
  return (
    <div className="center">
      <h1 className="page-head">Deep research</h1>
      <div className="card">
        <b>Turn questions into research</b>
        <p style={{ color: 'var(--muted)' }}>Log in to run multi-step research, compare sources, and save cited reports to revisit later.</p>
        {!user && <button className="btn dark" onClick={onOpenAuth}>Log in to use Deep research</button>}
        {user && <>
          <input style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="What should Fulo.AI research?" value={q} onChange={e => setQ(e.target.value)} />
          <button className="btn dark" style={{ marginTop: 10 }} disabled={!q.trim() || busy} onClick={run}>{busy ? 'Researching…' : 'Run research'}</button>
        </>}
      </div>
      {busy && <p className="searching">Searching the web… comparing sources…</p>}
      {report && <div className="card">{report.error ? <p style={{ margin: 0 }}>{report.error}</p> : <div style={{ fontSize: 15, lineHeight: 1.7 }}><Markdown text={report.text || (typeof report === 'string' ? report : JSON.stringify(report, null, 2))} /></div>}</div>}
      {sources.length > 0 && <div className="card"><b>Sources</b><ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>{sources.map((s, i) => (
        <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a> : (s.title || s)}</li>
      ))}</ul></div>}
    </div>
  )
}
