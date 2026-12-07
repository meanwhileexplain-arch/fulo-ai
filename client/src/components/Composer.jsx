import React, { useEffect, useRef, useState } from 'react'

// Composer, like ChatGPT's: a pill with a + menu on the left, mic and the
// blue voice button on the right. When text is typed the send button
// appears in place of the voice button. Draft persists in localStorage
// across navigation and reload.
const Svg = ({ children }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const PLUS_MENU = [
  { id: 'files', icon: <Svg><path d="M20 11.5L11.5 20a5 5 0 0 1-7-7L13 4.5a3.5 3.5 0 0 1 5 5L9.5 18a2 2 0 0 1-2.8-2.8L15 6.9" /></Svg>, label: 'Add photos & files', desc: 'Upload images or documents' },
  { id: 'image', icon: <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M3 17l5-5 4 4 3-3 6 6" /></Svg>, label: 'Create image', desc: 'Generate an image' },
  { id: 'video', icon: <Svg><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10.5l5-3v9l-5-3" /></Svg>, label: 'Create video', desc: 'Fulo.AI writes a video plan' },
  { id: 'canvas', icon: <Svg><path d="M16.5 4.5l3 3L8 19H5v-3L16.5 4.5z" /></Svg>, label: 'Canvas', desc: 'Open the Canvas editor' },
  { id: 'task', icon: <Svg><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>, label: 'Create task', desc: 'Schedule a task' },
  { id: 'thinking', icon: <Svg><path d="M7 18a4 4 0 1 1 .6-7.97A5.5 5.5 0 0 1 18.3 12 3.5 3.5 0 0 1 17.5 18H7z" /></Svg>, label: 'Thinking', desc: 'Think longer for harder questions' },
  { id: 'research', icon: <Svg><path d="M9 3h6M10 3v5.5L4.5 18a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 8.5V3M7.5 14h9" /></Svg>, label: 'Deep research', desc: 'Multi-step research with cited sources' },
  { id: 'study', icon: <Svg><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5z" /><path d="M4 20.5V5.5M20 18v3H6.5" /></Svg>, label: 'Study', desc: 'Study mode with quizzes and flashcards' },
]

export default function Composer({ draftKey, placeholder = 'Ask Fulo.AI', onSend, onRequireAuth, onPick, disabled, autoFocus }) {
  const [text, setText] = useState(() => localStorage.getItem(draftKey) || '')
  const [menu, setMenu] = useState(false)
  const [listening, setListening] = useState(false)
  const recRef = useRef(null)
  const taRef = useRef(null)
  useEffect(() => { localStorage.setItem(draftKey, text) }, [text, draftKey])
  useEffect(() => { setText(localStorage.getItem(draftKey) || '') }, [draftKey])
  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'
  }, [text])
  const multi = text.includes('\n') || (taRef.current && taRef.current.scrollHeight > 48)

  const submit = () => {
    if (!text.trim() || disabled) return
    if (onRequireAuth && !onRequireAuth()) return
    onSend(text.trim()); setText(''); localStorage.removeItem(draftKey)
  }
  const pick = (item) => {
    setMenu(false)
    if (item.id === 'video') { onPick && onPick(item.id); return }
    if (onRequireAuth && !onRequireAuth()) return
    onPick && onPick(item.id, item)
  }
  const dictation = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) { alert('Dictation is not supported in this browser.'); return }
    if (listening) { recRef.current?.stop(); setListening(false); return }
    const rec = new SR(); rec.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-IN'; rec.interimResults = true
    rec.onresult = (e) => { const t = Array.from(e.results).map(r => r[0].transcript).join(''); setText(t) }
    rec.onend = () => setListening(false); recRef.current = rec; rec.start(); setListening(true)
  }
  return (
    <div className="composer-wrap">
      <div className={`composer ${multi ? 'multi' : ''}`}>
        <div className="composer-row">
          <div className="menu">
            <button className="icon-btn" title="Add files and more" aria-label="Add files and more" onClick={() => setMenu(!menu)}>＋</button>
            {menu && <div className="menu-pop">{PLUS_MENU.map(m => (
              <button key={m.id} onClick={() => pick(m)}><span className="menu-ico">{m.icon}</span><span>{m.label}<small>{m.desc}</small></span></button>
            ))}</div>}
          </div>
          <textarea
            ref={taRef}
            rows={1} value={text} autoFocus={autoFocus}
            placeholder={placeholder}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
            aria-label="Message Fulo.AI"
          />
          <button className="icon-btn" title={listening ? 'Stop dictation' : 'Dictate'} aria-label="Dictate" onClick={dictation} style={listening ? { background: 'var(--bubble)' } : {}}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" /></svg>
          </button>
          {text.trim() ? (
            <button className="send-btn" disabled={disabled} onClick={submit} aria-label="Send">↑</button>
          ) : (
            <button className="voice-btn" title="Voice mode" aria-label="Voice mode" onClick={() => { if (onRequireAuth && !onRequireAuth()) return; onPick && onPick('voice') }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" /></svg>
            </button>
          )}
        </div>
      </div>
      <p style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12, margin: '10px 0 0' }}>Fulo.AI can make mistakes. Check important info.</p>
    </div>
  )
}
export { PLUS_MENU }
