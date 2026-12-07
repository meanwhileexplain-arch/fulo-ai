import React, { useEffect, useRef, useState } from 'react'

// Composer, like ChatGPT's: a pill with a + menu on the left, mic and the
// blue voice button on the right. When text is typed the send button
// appears in place of the voice button. Draft persists in localStorage
// across navigation and reload.
//
// + menu (ChatGPT parity, from the logged-out research + screenshots):
// Add photos, Web search, Create image, Deep research, Add files — then
// Fulo.AI's own Canvas / Create task / Thinking / Study.
// @ menu: typing @ in the composer opens real shortcuts — Create image,
// Deep research, Web search, New project, Upload photo.
const Svg = ({ children }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const PLUS_MENU = [
  { id: 'photos', icon: <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M3 17l5-5 4 4 3-3 6 6" /></Svg>, label: 'Add photos', desc: 'Upload photos from your library' },
  { id: 'websearch', icon: <Svg><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></Svg>, label: 'Web search', desc: 'Research anything online' },
  { id: 'image', icon: <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M3 17l5-5 4 4 3-3 6 6" /></Svg>, label: 'Create image', desc: 'Generate an image' },
  { id: 'research', icon: <Svg><path d="M9 3h6M10 3v5.5L4.5 18a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 8.5V3M7.5 14h9" /></Svg>, label: 'Deep research', desc: 'Multi-step research with cited sources' },
  { id: 'files', icon: <Svg><path d="M20 11.5L11.5 20a5 5 0 0 1-7-7L13 4.5a3.5 3.5 0 0 1 5 5L9.5 18a2 2 0 0 1-2.8-2.8L15 6.9" /></Svg>, label: 'Add files', desc: 'Upload images or text files' },
  { id: 'canvas', icon: <Svg><path d="M16.5 4.5l3 3L8 19H5v-3L16.5 4.5z" /></Svg>, label: 'Canvas', desc: 'Open the Canvas editor' },
  { id: 'task', icon: <Svg><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>, label: 'Create task', desc: 'Schedule a task' },
  { id: 'thinking', icon: <Svg><path d="M7 18a4 4 0 1 1 .6-7.97A5.5 5.5 0 0 1 18.3 12 3.5 3.5 0 0 1 17.5 18H7z" /></Svg>, label: 'Thinking', desc: 'Think longer for harder questions' },
  { id: 'study', icon: <Svg><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5z" /><path d="M4 20.5V5.5M20 18v3H6.5" /></Svg>, label: 'Study', desc: 'Study mode with quizzes and flashcards' },
]
// @ shortcuts — each one performs a real action when picked.
const AT_MENU = [
  { id: 'image', label: 'Create image', desc: 'Generate an image in this chat' },
  { id: 'research', label: 'Deep research', desc: 'Start a research report' },
  { id: 'websearch', label: 'Web search', desc: 'Search the web for the next answer' },
  { id: 'project', label: 'New project', desc: 'Create a project' },
  { id: 'photos', label: 'Upload photo', desc: 'Attach a photo to edit' },
]
export const ASPECTS = [
  { id: '1:1', label: 'Square' },
  { id: '9:16', label: 'Portrait' },
  { id: '16:9', label: 'Landscape' },
  { id: '3:2', label: 'Wide' },
  { id: '3:4', label: 'Tall' },
]

// Downscale a photo client-side (max 1024px, JPEG) so the data URL sent
// to the image-edit endpoint stays small. Returns a data URL.
function downscalePhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const max = 1024
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      } catch (e) { URL.revokeObjectURL(url); reject(e) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo.')) }
    img.src = url
  })
}

export default function Composer({ draftKey, placeholder = 'Ask Fulo.AI', onSend, onRequireAuth, onPick, disabled, autoFocus, imageMode, aspect, onAspectChange, onImageModeOff }) {
  const [text, setText] = useState(() => localStorage.getItem(draftKey) || '')
  const [menu, setMenu] = useState(false)
  const [atOpen, setAtOpen] = useState(false)
  const [atQuery, setAtQuery] = useState('')
  const [atSel, setAtSel] = useState(0)
  const [listening, setListening] = useState(false)
  // Attachment for the next message: a photo (same-face edit) or a text
  // file (its contents are appended to the message).
  const [attach, setAttach] = useState(null)
  const recRef = useRef(null)
  const taRef = useRef(null)
  const photoRef = useRef(null)
  const fileRef = useRef(null)
  useEffect(() => { localStorage.setItem(draftKey, text) }, [text, draftKey])
  useEffect(() => { setText(localStorage.getItem(draftKey) || '') }, [draftKey])
  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 160) + 'px'
  }, [text])
  const multi = text.includes('\n') || (taRef.current && taRef.current.scrollHeight > 48)

  // @ detection: the last '@' before the cursor, with only word
  // characters after it (no space) — like ChatGPT's mention menu.
  const detectAt = (value, cursor) => {
    const before = value.slice(0, cursor)
    const m = before.match(/@([\w-]*)$/)
    if (!m) { setAtOpen(false); return }
    setAtQuery(m[1].toLowerCase())
    setAtSel(0)
    setAtOpen(true)
  }
  const atItems = AT_MENU.filter(a => a.label.toLowerCase().includes(atQuery))

  const submit = () => {
    if (!text.trim() || disabled) return
    if (onRequireAuth && !onRequireAuth()) return
    onSend(text.trim(), attach ? { attachment: attach } : {})
    setText(''); localStorage.removeItem(draftKey); setAttach(null)
  }
  const pick = (item) => {
    setMenu(false); setAtOpen(false)
    if (item.id === 'photos') { if (onRequireAuth && !onRequireAuth()) return; photoRef.current?.click(); return }
    if (item.id === 'files') { if (onRequireAuth && !onRequireAuth()) return; fileRef.current?.click(); return }
    if (item.id === 'video') { onPick && onPick(item.id); return }
    if (onRequireAuth && !onRequireAuth()) return
    onPick && onPick(item.id, item)
  }
  const pickAt = (item) => {
    // Remove the "@query" typed in the box, then perform the action.
    setText(t => t.replace(/@[\w-]*$/, ''))
    setAtOpen(false)
    pick(item)
  }
  const onPhotoFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try {
      const dataUrl = await downscalePhoto(f)
      setAttach({ kind: 'photo', name: f.name, dataUrl })
      onPick && onPick('photo-attached', { label: 'Photo attached' })
    } catch { onPick && onPick('photo-error', { label: 'Could not read that photo.' }) }
  }
  const onTextFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    if (/^image\//.test(f.type)) {
      try {
        const dataUrl = await downscalePhoto(f)
        setAttach({ kind: 'photo', name: f.name, dataUrl })
        onPick && onPick('photo-attached', { label: 'Photo attached' })
      } catch { onPick && onPick('photo-error', { label: 'Could not read that photo.' }) }
      return
    }
    if (!/\.(txt|md|csv|json)$/i.test(f.name) && f.type !== 'text/plain') {
      onPick && onPick('file-unsupported', { label: 'Only images and text files for now' })
      return
    }
    const content = await f.text()
    setAttach({ kind: 'file', name: f.name, text: content.slice(0, 8000) })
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
      {attach && (
        <div className="attach-row">
          <span className="attach-chip">
            {attach.kind === 'photo' && attach.dataUrl && <img src={attach.dataUrl} alt="" />}
            <span>{attach.kind === 'photo' ? `Photo: ${attach.name}` : `File: ${attach.name}`}</span>
            <button aria-label="Remove attachment" onClick={() => setAttach(null)}>×</button>
          </span>
        </div>
      )}
      {imageMode && (
        <div className="aspect-row" role="group" aria-label="Image size">
          {ASPECTS.map(a => (
            <button key={a.id} className={`aspect-chip ${aspect === a.id ? 'on' : ''}`} onClick={() => onAspectChange && onAspectChange(a.id)}>{a.label} {a.id}</button>
          ))}
          <button className="aspect-chip" onClick={() => onImageModeOff && onImageModeOff()}>✕ Image mode</button>
        </div>
      )}
      <div className={`composer ${multi ? 'multi' : ''}`} style={{ position: 'relative' }}>
        {atOpen && atItems.length > 0 && (
          <div className="at-menu" role="listbox">
            {atItems.map((a, i) => (
              <button key={a.id} role="option" className={i === atSel ? 'sel' : ''} onClick={() => pickAt(a)}>
                <span>{a.label}<small>{a.desc}</small></span>
              </button>
            ))}
          </div>
        )}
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
            placeholder={imageMode ? 'Describe an image' : (attach?.kind === 'photo' ? 'Describe the change to this photo' : placeholder)}
            onChange={e => { setText(e.target.value); detectAt(e.target.value, e.target.selectionStart) }}
            onKeyDown={e => {
              if (atOpen && atItems.length) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setAtSel(s => (s + 1) % atItems.length); return }
                if (e.key === 'ArrowUp') { e.preventDefault(); setAtSel(s => (s - 1 + atItems.length) % atItems.length); return }
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); pickAt(atItems[atSel]); return }
                if (e.key === 'Escape') { setAtOpen(false); return }
              }
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
            }}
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
      <input type="file" accept="image/*" ref={photoRef} onChange={onPhotoFile} style={{ display: 'none' }} aria-hidden="true" />
      <input type="file" accept="image/*,.txt,.md,.csv,.json" ref={fileRef} onChange={onTextFile} style={{ display: 'none' }} aria-hidden="true" />
      <p style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12, margin: '10px 0 0' }}>Fulo.AI can make mistakes. Check important info.</p>
    </div>
  )
}
export { PLUS_MENU, AT_MENU }
