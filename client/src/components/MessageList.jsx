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

// A leftover [[FOLLOWUPS]] marker must never show as raw text — the
// server strips it before saving, but an old or streamed message could
// still carry one, so the display strips it too.
const stripFollowupsMarker = (t) => String(t || '').replace(/\n?\[\[FOLLOWUPS\]\][^\n]*$/, '')

// A reply is worth opening in the canvas panel when it holds a code
// block, a markdown table, or a long piece of writing.
const hasCanvasContent = (t) => {
  const s = String(t || '')
  return s.includes('```') || /(^|\n)\|.*\|(\n|$)/.test(s) || s.length > 1200
}

const fmtTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function MessageActions({ msg, onShare, onCanvas, onRegenerate, onVote }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState(msg.feedback || null)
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
  // Like / dislike is stored on the server (a real preference signal),
  // not just a local highlight — tapping again removes the vote.
  const castVote = (v) => {
    const next = vote === v ? null : v
    setVote(next)
    onVote && onVote(msg.id, msg.content, next)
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
      {onCanvas && (
        <button onClick={onCanvas} title="Open in canvas" aria-label="Open in canvas">
          <I d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M9 4v16" />
        </button>
      )}
      {onRegenerate && (
        <button onClick={onRegenerate} title="Regenerate response" aria-label="Regenerate response">
          <I d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5" />
        </button>
      )}
      <button className={vote === 'up' ? 'on' : ''} onClick={() => castVote('up')} title="Good response" aria-label="Good response">
        <I d="M7 21v-9m0 0l3.5-6.5c1.4 0 2.5 1 2.5 2.4L12.6 10H17a2 2 0 0 1 2 2.4l-1.2 5.6a2 2 0 0 1-2 1.6H7z M7 12H4.5A1.5 1.5 0 0 0 3 13.5v6A1.5 1.5 0 0 0 4.5 21H7" />
      </button>
      <button className={vote === 'down' ? 'on' : ''} onClick={() => castVote('down')} title="Bad response" aria-label="Bad response">
        <I d="M17 3v9m0 0l-3.5 6.5c-1.4 0-2.5-1-2.5-2.4L11.4 14H7a2 2 0 0 1-2-2.4l1.2-5.6a2 2 0 0 1 2-1.6H17z M17 12h2.5A1.5 1.5 0 0 0 21 10.5v-6A1.5 1.5 0 0 0 19.5 3H17" />
      </button>
    </div>
  )
}

// Turn a whole conversation into clean Markdown text for sharing —
// "You:" / "Fulo.AI:" lines, in order. Nothing is uploaded anywhere;
// the text is copied to the clipboard only.
const conversationToMarkdown = (messages) => (messages || []).map((m) => {
  const who = m.role === 'user' ? 'You' : 'Fulo.AI'
  return `**${who}:** ${stripFollowupsMarker(m.content || '')}`
}).join('\n\n')

export default function MessageList({ messages, searching, onFollowup, onRegenerate, onEditUser, onOpenCanvas, isTemp, onVote, onImageEdit, onImageRetry }) {
  const [shareFor, setShareFor] = useState(null)
  const [editingIdx, setEditingIdx] = useState(null)
  const [editText, setEditText] = useState('')
  const [copiedChat, setCopiedChat] = useState(false)
  const [imgEditFor, setImgEditFor] = useState(null)
  const [imgEditText, setImgEditText] = useState('')
  const lastAsstIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant' && !messages[i].streaming) return i
    }
    return -1
  })()
  const copyConversation = async () => {
    try { await navigator.clipboard.writeText(conversationToMarkdown(messages)) } catch {}
    setCopiedChat(true); setTimeout(() => setCopiedChat(false), 1500)
    setShareFor(null)
  }
  return (
    <div className="msg-list">
      {messages.map((m, i) => m.role === 'user' ? (
        <div key={i} className="msg-user-wrap">
          {editingIdx === i ? (
            <div className="msg-edit">
              <textarea value={editText} onChange={e => setEditText(e.target.value)} rows={3} aria-label="Edit your message" />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn" onClick={() => setEditingIdx(null)}>Cancel</button>
                <button className="btn dark" disabled={!editText.trim()} onClick={() => { const t = editText.trim(); setEditingIdx(null); if (t && t !== m.content) onEditUser && onEditUser(i, t) }}>Send</button>
              </div>
            </div>
          ) : (
            <>
              {m.photoUrl && <img src={m.photoUrl} alt="Attached photo" style={{ maxWidth: 220, borderRadius: 12, marginBottom: 6, alignSelf: 'flex-end' }} />}
              <div className="msg-user">{m.content}</div>
              <div className="msg-user-meta">
                {fmtTime(m.createdAt) && <span className="msg-time">{fmtTime(m.createdAt)}</span>}
                {onEditUser && (
                  <button className="msg-edit-btn" title="Edit message" aria-label="Edit message" onClick={() => { setEditingIdx(i); setEditText(m.content) }}>
                    <I d="M16.5 4.5l3 3L8 19H5v-3L16.5 4.5z" />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div key={i} className="msg-asst">
          {m.imageGenerating ? (
            <div className="img-gen" aria-label="Generating image"><span className="spin" /><span>{m.imageLabel || 'Making the first draft'}</span></div>
          ) : m.streaming && !m.content ? (
            <div className="typing-dots" aria-label="Fulo.AI is typing"><span /><span /><span /></div>
          ) : (
            <div className="body"><Markdown text={stripFollowupsMarker(m.content)} />{m.streaming && <span className="stream-cursor" />}</div>
          )}
          {m.imageUrl && <img src={m.imageUrl} alt="Generated" className="msg-image" />}
          {m.imageUrl && !m.streaming && (
            <div className="img-actions">
              <button className="btn" onClick={() => { const a = document.createElement('a'); a.href = m.imageUrl; a.download = 'fulo-image.png'; a.click() }}>Download</button>
              <button className="btn" onClick={() => { setImgEditFor(imgEditFor === i ? null : i); setImgEditText('') }}>Edit image</button>
              {onImageRetry && <button className="btn" onClick={() => onImageRetry(i)}>Try again</button>}
            </div>
          )}
          {imgEditFor === i && m.imageUrl && (
            <div className="img-edit-box">
              <input value={imgEditText} onChange={e => setImgEditText(e.target.value)} placeholder="Describe the change — e.g. make the sky more orange" aria-label="Edit this image"
                onKeyDown={e => { if (e.key === 'Enter' && imgEditText.trim()) { onImageEdit && onImageEdit(i, imgEditText.trim()); setImgEditFor(null); setImgEditText('') } }} />
              <button className="btn dark" disabled={!imgEditText.trim()} onClick={() => { onImageEdit && onImageEdit(i, imgEditText.trim()); setImgEditFor(null); setImgEditText('') }}>Send</button>
            </div>
          )}
          {m.imageError && <div><p className="note">{m.imageError}</p>{onImageRetry && <button className="btn" style={{ marginTop: 8 }} onClick={() => onImageRetry(i)}>Try again</button>}</div>}
          {!m.streaming && !m.imageGenerating && (
            <MessageActions
              msg={{ ...m, content: stripFollowupsMarker(m.content) }}
              onShare={() => setShareFor(shareFor === i ? null : i)}
              onCanvas={hasCanvasContent(m.content) && onOpenCanvas ? () => onOpenCanvas(m.content) : null}
              onRegenerate={i === lastAsstIdx && onRegenerate && !isTemp ? onRegenerate : null}
              onVote={onVote}
            />
          )}
          {fmtTime(m.createdAt) && !m.streaming && <div className="msg-time">{fmtTime(m.createdAt)}</div>}
          {shareFor === i && (
            <div className="menu-pop" style={{ position: 'static', marginTop: 8, boxShadow: 'none' }}>
              <button onClick={copyConversation}>{copiedChat ? 'Copied!' : 'Copy conversation'}</button>
              <button onClick={async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname) } catch {} ; setShareFor(null) }}>Copy app link</button>
            </div>
          )}
          {m.sources && m.sources.length > 0 && (
            <div className="sources"><b>Sources</b>
              {m.sources.some(s => s.image) && (
                <div className="src-thumbs">{m.sources.filter(s => s.image).map((s, j) => (
                  <a key={j} href={s.url} target="_blank" rel="noreferrer"><img src={s.image} alt={s.title || 'Source image'} loading="lazy" /></a>
                ))}</div>
              )}
              <ul>{m.sources.map((s, j) => (
                <li key={j}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a> : (s.title || s)}</li>
              ))}</ul></div>
          )}
          {i === lastAsstIdx && Array.isArray(m.followups) && m.followups.length > 0 && (
            <div className="followups">
              {m.followups.map((q, j) => (
                <button key={j} className="follow-chip" onClick={() => onFollowup && onFollowup(q)}>{q}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      {searching && <div className="searching">Searching the web…</div>}
    </div>
  )
}
