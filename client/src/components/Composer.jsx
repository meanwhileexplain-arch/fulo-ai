import React, { useEffect, useRef, useState } from 'react'

// Composer: placeholder "Ask Fulo.AI", + menu, mic dictation, grey disabled
// send until text is typed, blue voice button, expand button.
// Draft persists in localStorage across navigation and reload.
const AT_MENU = [
  { id: 'image', icon: '🖼️', label: 'Create image', desc: 'Generate an image from a description' },
  { id: 'thinking', icon: '💭', label: 'Thinking', desc: 'Think longer for harder questions' },
  { id: 'research', icon: '🔬', label: 'Deep research', desc: 'Multi-step research with cited sources' },
  { id: 'task', icon: '✓', label: 'Create task', desc: 'Schedule a reminder or recurring task' },
  { id: 'study', icon: '📚', label: 'Study', desc: 'Study mode with quizzes and flashcards' },
  { id: 'template', icon: '📄', label: 'Template Creator', desc: 'Create a reusable template' },
  { id: 'presentation', icon: '📊', label: 'Presentations', desc: 'Build a slide deck' },
  { id: 'pdf', icon: '📕', label: 'PDF', desc: 'Work with a PDF' },
  { id: 'docs', icon: '📝', label: 'Documents', desc: 'Draft a document in Canvas' },
  { id: 'sheets', icon: '📗', label: 'Spreadsheets', desc: 'Build a spreadsheet' },
  { id: 'video', icon: '🎬', label: 'Create video', desc: 'Video generation is not connected yet — Fulo.AI will write a video plan instead' },
  { id: 'platform', icon: '⚙️', label: 'OpenAI Platform', desc: 'Fulo.AI runs on Muse\u2019s built-in AI in the demo / Gemini in the public build — there is no OpenAI Platform account here' },
]
const PLUS_MENU = [
  { id: 'files', icon: '📎', label: 'Add photos & files', desc: 'Upload images or documents' },
  { id: 'image', icon: '🖼️', label: 'Create image', desc: 'Generate an image' },
  { id: 'video', icon: '🎬', label: 'Create video', desc: 'Not connected yet — Fulo.AI writes a video plan instead' },
  { id: 'canvas', icon: '🖊️', label: 'Canvas', desc: 'Open the Canvas editor' },
  { id: 'task', icon: '✓', label: 'Create task', desc: 'Schedule a task' },
]

export default function Composer({ draftKey, placeholder = 'Ask Fulo.AI', onSend, onRequireAuth, onPick, disabled, autoFocus }) {
  const [text, setText] = useState(() => localStorage.getItem(draftKey) || '')
  const [expanded, setExpanded] = useState(false)
  const [menu, setMenu] = useState(null) // 'plus' | 'at' | null
  const [listening, setListening] = useState(false)
  const recRef = useRef(null)
  useEffect(() => { localStorage.setItem(draftKey, text) }, [text, draftKey])
  useEffect(() => { setText(localStorage.getItem(draftKey) || '') }, [draftKey])

  const submit = () => {
    if (!text.trim() || disabled) return
    if (onRequireAuth && !onRequireAuth()) return
    onSend(text.trim()); setText(''); localStorage.removeItem(draftKey)
  }
  const pick = (item) => {
    setMenu(null)
    if (item.id === 'video' || item.id === 'platform') { onPick && onPick(item.id); return }
    if (onRequireAuth && !onRequireAuth()) return
    onPick && onPick(item.id, item)
  }
  const dictation = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) { alert('Dictation is not supported in this browser.'); return }
    if (listening) { recRef.current?.stop(); setListening(false); return }
    const rec = new SR(); rec.lang = 'en-US'; rec.interimResults = true
    rec.onresult = (e) => { const t = Array.from(e.results).map(r => r[0].transcript).join(''); setText(t) }
    rec.onend = () => setListening(false); recRef.current = rec; rec.start(); setListening(true)
  }
  return (
    <div className="composer-wrap">
      <div className={`composer ${expanded ? 'expanded' : ''}`}>
        <textarea
          rows={expanded ? 10 : 2} value={text} autoFocus={autoFocus}
          placeholder={placeholder}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
          aria-label="Message Fulo.AI"
        />
        <div className="composer-row">
          <div className="menu">
            <button className="icon-btn" title="Add files and more" aria-label="Add files and more" onClick={() => setMenu(menu === 'plus' ? null : 'plus')}>＋</button>
            {menu === 'plus' && <div className="menu-pop">{PLUS_MENU.map(m => (
              <button key={m.id} onClick={() => pick(m)}><span>{m.icon}</span><span>{m.label}<small>{m.desc}</small></span></button>
            ))}</div>}
          </div>
          <button className="icon-btn" title="Mention (@)" onClick={() => setMenu(menu === 'at' ? null : 'at')}>@</button>
          {menu === 'at' && <div className="menu-pop">{AT_MENU.map(m => (
            <button key={m.id} onClick={() => pick(m)}><span>{m.icon}</span><span>{m.label}<small>{m.desc}</small></span></button>
          ))}</div>}
          <button className="icon-btn" title={listening ? 'Stop dictation' : 'Dictate'} onClick={dictation} style={listening ? { background: '#fee2e2' } : {}}>🎙️</button>
          <button className="icon-btn" title="Expand composer" onClick={() => setExpanded(!expanded)}>⤢</button>
          <button className="voice-btn" title="Voice mode" onClick={() => { if (onRequireAuth && !onRequireAuth()) return; onPick && onPick('voice') }}>🔊</button>
          <button className="send-btn" disabled={!text.trim() || disabled} onClick={submit} aria-label="Send">↑</button>
        </div>
      </div>
      <p style={{ textAlign: 'center', color: '#9ca3af', fontSize: 12, margin: '10px 0 0' }}>Fulo.AI can make mistakes. Check important info.</p>
    </div>
  )
}
export { AT_MENU, PLUS_MENU }
