import React, { useState } from 'react'
import Markdown from './Markdown.jsx'
import { speechSupported, speakText, stripMarkdownForSpeech } from '../speech.js'

// ChatGPT-style action row: small icon-only buttons (copy, share,
// read aloud, good/bad response) — no emoji, no wrapping text.
const I = ({ d, filled }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

function MessageActions({ msg, onShare }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState(null)
  const [speaking, setSpeaking] = useState(false)
  const speakRef = React.useRef(null)
  const copy = async () => {
    try { await navigator.clipboard.writeText(msg.content) } catch {}
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }
  const readAloud = () => {
    if (speaking) { speakRef.current?.cancel(); speakRef.current = null; setSpeaking(false); return }
    if (!speechSupported()) return
    speakRef.current = speakText(stripMarkdownForSpeech(msg.content), {
      onStart: () => setSpeaking(true),
      onEnd: () => { setSpeaking(false); speakRef.current = null },
    })
    if (speakRef.current) setSpeaking(true)
  }
  return (
    <div className="msg-actions">
      <button onClick={copy} title={copied ? 'Copied' : 'Copy'} aria-label="Copy response">
        {copied ? <I d="M5 12.5l4.5 4.5L19 7.5" /> : <I d="M9 9h11v11H9z M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />}
      </button>
      <button onClick={onShare} title="Share" aria-label="Share">
        <I d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7" />
      </button>
      <button onClick={readAloud} title={speaking ? 'Stop' : 'Read aloud'} aria-label="Read aloud">
        {speaking
          ? <I d="M6 6h12v12H6z" filled />
          : <I d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />}
      </button>
      <button className={vote === 'up' ? 'on' : ''} onClick={() => setVote(vote === 'up' ? null : 'up')} title="Good response" aria-label="Good response">
        <I d="M7 21v-9m0 0l3.5-6.5c1.4 0 2.5 1 2.5 2.4L12.6 10H17a2 2 0 0 1 2 2.4l-1.2 5.6a2 2 0 0 1-2 1.6H7z M7 12H4.5A1.5 1.5 0 0 0 3 13.5v6A1.5 1.5 0 0 0 4.5 21H7" />
      </button>
      <button className={vote === 'down' ? 'on' : ''} onClick={() => setVote(vote === 'down' ? null : 'down')} title="Bad response" aria-label="Bad response">
        <I d="M17 3v9m0 0l-3.5 6.5c-1.4 0-2.5-1-2.5-2.4L11.4 14H7a2 2 0 0 1-2-2.4l1.2-5.6a2 2 0 0 1 2-1.6H17z M17 12h2.5A1.5 1.5 0 0 0 21 10.5v-6A1.5 1.5 0 0 0 19.5 3H17" />
      </button>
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
            <div className="body"><Markdown text={m.content} />{m.streaming && <span className="stream-cursor" />}</div>
          )}
          {m.imageUrl && <img src={m.imageUrl} alt="Generated" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 10 }} />}
          {!m.streaming && <MessageActions msg={m} onShare={() => setShareFor(shareFor === i ? null : i)} />}
          {shareFor === i && (
            <div className="menu-pop" style={{ position: 'static', marginTop: 8, boxShadow: 'none' }}>
              <button onClick={async () => { try { await navigator.clipboard.writeText(location.href) } catch {} ; setShareFor(null) }}>Copy link</button>
              <button onClick={() => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(location.href)}`, '_blank')}>LinkedIn</button>
              <button onClick={() => window.open(`https://www.reddit.com/submit?url=${encodeURIComponent(location.href)}`, '_blank')}>Reddit</button>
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
