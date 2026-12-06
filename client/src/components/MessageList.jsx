import React, { useState } from 'react'

function MessageActions({ msg, onShare }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState(null)
  const [speaking, setSpeaking] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(msg.content) } catch {}
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }
  const readAloud = () => {
    if (speaking) { speechSynthesis.cancel(); setSpeaking(false); return }
    const u = new SpeechSynthesisUtterance(msg.content); u.onend = () => setSpeaking(false)
    speechSynthesis.speak(u); setSpeaking(true)
  }
  return (
    <div className="msg-actions">
      <button onClick={copy}>{copied ? '✓ Copied' : '⧉ Copy response'}</button>
      <button onClick={onShare}>↗ Share</button>
      <button onClick={readAloud}>{speaking ? '■ Stop' : '🔊 Read aloud'}</button>
      <button className={vote === 'up' ? 'on' : ''} onClick={() => setVote('up')} aria-label="Good response">👍</button>
      <button className={vote === 'down' ? 'on' : ''} onClick={() => setVote('down')} aria-label="Bad response">👎</button>
    </div>
  )
}

export default function MessageList({ messages, searching }) {
  const [shareFor, setShareFor] = useState(null)
  return (
    <div className="msg-list">
      {messages.map((m, i) => m.role === 'user' ? (
        <div key={i} className="msg-user">{m.content}</div>
      ) : (
        <div key={i} className="msg-asst">
          {m.streaming && !m.content ? (
            <div className="typing-dots" aria-label="Fulo.AI is typing"><span /><span /><span /></div>
          ) : (
            <div className="body">{m.content}{m.streaming && <span className="stream-cursor" />}</div>
          )}
          {m.imageUrl && <img src={m.imageUrl} alt="Generated" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 10 }} />}
          {!m.streaming && <MessageActions msg={m} onShare={() => setShareFor(shareFor === i ? null : i)} />}
          {shareFor === i && (
            <div className="menu-pop" style={{ position: 'static', marginTop: 8, boxShadow: 'none' }}>
              <button onClick={async () => { try { await navigator.clipboard.writeText(location.href) } catch {} ; setShareFor(null) }}>🔗 Copy link</button>
              <button onClick={() => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(location.href)}`, '_blank')}>in LinkedIn</button>
              <button onClick={() => window.open(`https://www.reddit.com/submit?url=${encodeURIComponent(location.href)}`, '_blank')}> Reddit</button>
            </div>
          )}
          {m.sources && m.sources.length > 0 && (
            <div className="sources"><b>Sources</b><ul>{m.sources.map((s, j) => (
              <li key={j}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a> : (s.title || s)}</li>
            ))}</ul></div>
          )}
        </div>
      ))}
      {searching && <div className="searching">Searching the web…</div>}
    </div>
  )
}
