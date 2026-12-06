import React, { useState } from 'react'
import { api } from '../api.js'

// Video is NOT connected. This page never fakes a video: it says so plainly
// and returns a written video plan instead.
export default function VideoPage({ onRequireAuth }) {
  const [prompt, setPrompt] = useState('')
  const [plan, setPlan] = useState('')
  const [busy, setBusy] = useState(false)
  const makePlan = async () => {
    if (!prompt.trim()) return
    if (!onRequireAuth()) return
    setBusy(true)
    const fallback = `Video plan for: “${prompt}”\n\n1. Opening (0–3s): wide shot, subject introduced, on-screen title.\n2. Middle (3–15s): the main action, step by step, with close-ups.\n3. Ending (15–20s): clean reveal / result, short closing line.\n\nStyle: vertical 9:16, natural light, steady camera, no watermark.\n\nNote: video generation is not connected yet, so Fulo.AI cannot render this video. This plan is ready to hand to a video tool.`
    try { const d = await api.videoPlan(prompt); setPlan(d.plan || fallback) }
    catch { setPlan(fallback) }
    finally { setBusy(false) }
  }
  return (
    <div className="center">
      <h1 className="page-head">Video</h1>
      <p className="note">🎬 Video generation is not connected yet. Fulo.AI will not fake a video — instead, describe your video below and Fulo.AI will write you a full video plan (shots, timing and style) you can use right away.</p>
      <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={3} placeholder="Describe the video you want — e.g. a rusty tractor being restored…" style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 12, padding: 12, marginTop: 14 }} />
      <button className="btn dark" style={{ marginTop: 10 }} disabled={!prompt.trim() || busy} onClick={makePlan}>{busy ? 'Writing plan…' : 'Create video plan'}</button>
      {plan && <div className="card" style={{ whiteSpace: 'pre-wrap', marginTop: 16 }}>{plan}</div>}
    </div>
  )
}
