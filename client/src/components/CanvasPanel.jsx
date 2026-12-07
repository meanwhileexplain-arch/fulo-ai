import React, { useState } from 'react'
import Markdown from './Markdown.jsx'

// Claude-style artifact panel: when a reply holds a long piece of work
// (code, a table, a document, a plan), it opens here — a side panel on
// desktop, a full overlay on a phone — where it is easy to read, copy
// and download as a file, instead of scrolling a long chat bubble.
export default function CanvasPanel({ title, content, onClose }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(content || '') } catch {}
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }
  const download = () => {
    const blob = new Blob([content || ''], { type: 'text/markdown' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = (title || 'fulo-canvas').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 40) + '.md'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <div className="canvas-backdrop" onClick={onClose}>
      <div className="canvas-panel" onClick={e => e.stopPropagation()} role="dialog" aria-label="Canvas">
        <div className="canvas-head">
          <b>{title || 'Canvas'}</b>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
            <button className="btn" onClick={download}>Download</button>
            <button className="btn" onClick={onClose} aria-label="Close canvas">✕</button>
          </div>
        </div>
        <div className="canvas-body"><Markdown text={content || ''} /></div>
      </div>
    </div>
  )
}
