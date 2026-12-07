import React, { useEffect, useRef, useState } from 'react'
import { api, setToken } from '../api.js'
import { applyUserPrefs } from '../prefs.js'
import { getVoicePrefs, saveVoicePrefs, speechSupported } from '../speech.js'

// Settings, ordered like ChatGPT's mobile Settings (Jeri's screenshots):
// Profile, General (Appearance, Accent color, Nickname, App language,
// Reference photos, Visual answers, Homepage suggestions), Voice,
// Notifications (honestly "Coming soon"), History & data (export/delete).
// No usage-limits screen, no plans, no upgrade rows — Fulo.AI is free and
// unlimited, and those screens do not exist.
const APPEARANCES = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]
const ACCENTS = [
  { id: 'blue', label: 'Blue', color: '#2f80ed' },
  { id: 'green', label: 'Green', color: '#16a34a' },
  { id: 'purple', label: 'Purple', color: '#7c3aed' },
  { id: 'orange', label: 'Orange', color: '#ea580c' },
  { id: 'pink', label: 'Pink', color: '#db2777' },
  { id: 'teal', label: 'Teal', color: '#0d9488' },
]
const LANGUAGES = [
  { id: 'system', label: 'System default' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'Hindi' },
  { id: 'hinglish', label: 'Hinglish' },
]

function downscalePhoto(file, max = 512) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)
        resolve(canvas.toDataURL('image/jpeg', 0.8))
      } catch (e) { URL.revokeObjectURL(url); reject(e) }
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo.')) }
    img.src = url
  })
}

export default function SettingsPage({ user, setUser, toast, onLogout }) {
  const [appearance, setAppearance] = useState(user?.appearance || 'system')
  const [accent, setAccent] = useState(user?.accentColor || 'blue')
  const [nickname, setNickname] = useState(user?.nickname || '')
  const [language, setLanguage] = useState(user?.appLanguage || 'system')
  const [refPhotos, setRefPhotos] = useState(Array.isArray(user?.referencePhotos) ? user.referencePhotos : [])
  const [visualAnswers, setVisualAnswers] = useState(user?.visualAnswers !== false)
  const [homeSuggestions, setHomeSuggestions] = useState(user?.homepageSuggestions !== false)
  const [memory, setMemory] = useState(user?.memoryEnabled !== false)
  const [voiceName, setVoiceName] = useState(getVoicePrefs().voiceName)
  const [voiceRate, setVoiceRate] = useState(getVoicePrefs().rate)
  const [voices, setVoices] = useState([])
  const fileRef = useRef(null)
  const age = user?.birthday ? Math.floor((Date.now() - new Date(user.birthday)) / (365.25 * 24 * 3600 * 1000)) : null
  const initials = (user?.name || user?.email || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()

  useEffect(() => {
    if (!speechSupported()) return
    const load = () => setVoices(window.speechSynthesis.getVoices())
    load()
    window.speechSynthesis.addEventListener?.('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', load)
  }, [])

  const savePatch = async (patch, silent) => {
    const next = { ...user, ...patch }
    try {
      const d = await api.updateProfile(patch)
      const merged = { ...next, ...(d.user || {}) }
      setUser(merged); applyUserPrefs(merged)
      if (!silent) toast('Saved.')
      return merged
    } catch {
      setUser(next); applyUserPrefs(next)
      if (!silent) toast('Saved on this device for now.')
      return next
    }
  }
  const cycle = (list, current, key) => {
    const i = list.findIndex(x => x.id === current)
    const next = list[(i + 1) % list.length]
    return next
  }
  const pickAppearance = async () => {
    const next = cycle(APPEARANCES, appearance)
    setAppearance(next.id)
    await savePatch({ appearance: next.id }, true)
    toast(`Appearance: ${next.label}.`)
  }
  const pickAccent = async () => {
    const next = cycle(ACCENTS, accent)
    setAccent(next.id)
    await savePatch({ accentColor: next.id }, true)
    toast(`Accent color: ${next.label}.`)
  }
  const pickLanguage = async () => {
    const next = cycle(LANGUAGES, language)
    setLanguage(next.id)
    await savePatch({ appLanguage: next.id }, true)
    toast(`App language: ${next.label}.`)
  }
  const saveNickname = async () => { await savePatch({ nickname: nickname.trim() }) }
  const toggleVisual = async () => {
    const next = !visualAnswers; setVisualAnswers(next)
    await savePatch({ visualAnswers: next }, true)
    toast(next ? 'Visual answers on — web answers will include images where available.' : 'Visual answers off.')
  }
  const toggleHome = async () => {
    const next = !homeSuggestions; setHomeSuggestions(next)
    await savePatch({ homepageSuggestions: next }, true)
    toast(next ? 'Homepage suggestions on.' : 'Homepage suggestions off.')
  }
  const toggleMemory = async () => {
    const next = !memory; setMemory(next)
    await savePatch({ memoryEnabled: next }, true)
    toast(next ? 'Memory on — Fulo.AI will remember what you tell it.' : 'Memory off — Fulo.AI will not use saved memories.')
  }
  const onRefFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    if (refPhotos.length >= 4) { toast('You can save up to 4 reference photos.'); return }
    try {
      const dataUrl = await downscalePhoto(f)
      const next = [...refPhotos, dataUrl]
      setRefPhotos(next)
      await savePatch({ referencePhotos: next })
    } catch { toast('Could not read that photo.') }
  }
  const removeRefPhoto = async (i) => {
    const next = refPhotos.filter((_, j) => j !== i)
    setRefPhotos(next)
    await savePatch({ referencePhotos: next }, true)
    toast('Reference photo removed.')
  }
  const saveVoice = () => { saveVoicePrefs({ voiceName, rate: voiceRate }); toast('Voice settings saved.') }
  const exportData = async () => {
    try { const d = await api.exportData(); const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'fulo-data.json'; a.click(); toast('Your data export has downloaded.') }
    catch { toast('Export failed. Please try again.') }
  }
  const forgetEverything = async () => {
    if (!window.confirm('Forget everything Fulo.AI remembers about you? This deletes all saved memories.')) return
    try { await api.clearMemories(); toast('All memories forgotten.') } catch { toast('Could not clear memories. Please try again.') }
  }
  const deleteAccount = async () => {
    if (!window.confirm('Delete your Fulo.AI account and all your chats? This cannot be undone.')) return
    try { await api.deleteAccount() } catch {}
    setToken(''); localStorage.removeItem('fulo_user'); onLogout()
  }
  const labelOf = (list, id) => (list.find(x => x.id === id) || list[0]).label

  return (
    <div className="center">
      <h1 className="page-head">Settings</h1>
      <div className="set-list">
        {/* Profile — like ChatGPT's profile screen (avatar, name, email). */}
        <div className="set-group">
          <div className="set-row">
            <span style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <span className="avatar-circle">{initials}</span>
              <span><b style={{ display: 'block' }}>{user?.name || '—'}</b><span className="sub">{user?.email || ''}</span></span>
            </span>
          </div>
          <div className="set-row"><span>Age</span><span className="val">{age ?? '—'}</span></div>
          <div className="set-row"><span>Subscription</span><span className="val">Free — everything is free for now</span></div>
          <button className="set-row" onClick={onLogout}><span style={{ color: '#dc2626' }}>Log out</span></button>
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>General</h2>
        <div className="set-group">
          <button className="set-row" onClick={pickAppearance}><span>Appearance</span><span className="val">{labelOf(APPEARANCES, appearance)} ›</span></button>
          <button className="set-row" onClick={pickAccent}><span>Accent color</span><span className="val"><span className="accent-dot" style={{ background: (ACCENTS.find(a => a.id === accent) || ACCENTS[0]).color }} />{labelOf(ACCENTS, accent)} ›</span></button>
          <div className="set-row">
            <span>Nickname<span className="sub">What should Fulo.AI call you?</span></span>
            <span style={{ display: 'flex', gap: 6 }}>
              <input className="field" style={{ width: 150, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--input)', color: 'var(--text)' }} value={nickname} onChange={e => setNickname(e.target.value)} placeholder="Choose nickname" aria-label="Nickname" />
              <button className="btn" onClick={saveNickname}>Save</button>
            </span>
          </div>
          <button className="set-row" onClick={pickLanguage}><span>App language</span><span className="val">{labelOf(LANGUAGES, language)} ›</span></button>
          <div className="set-row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 8 }}>
            <span>Reference photos<span className="sub">These photos help Fulo.AI create images that look more like you.</span></span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="file" accept="image/*" ref={fileRef} onChange={onRefFile} style={{ display: 'none' }} />
              <button className="btn" onClick={() => fileRef.current?.click()}>Add photo</button>
              <span style={{ color: 'var(--muted)', fontSize: 13 }}>{refPhotos.length}/4 saved</span>
            </span>
            {refPhotos.length > 0 && (
              <span className="ref-photos">
                {refPhotos.map((src, i) => (
                  <span key={i} className="ref"><img src={src} alt={`Reference ${i + 1}`} /><button aria-label="Remove reference photo" onClick={() => removeRefPhoto(i)}>×</button></span>
                ))}
              </span>
            )}
          </div>
          <div className="set-row"><span>Visual answers<span className="sub">Include images with web-search answers</span></span><button className={`toggle ${visualAnswers ? 'on' : ''}`} aria-label="Toggle visual answers" onClick={toggleVisual} /></div>
          <div className="set-row"><span>Homepage suggestions</span><button className={`toggle ${homeSuggestions ? 'on' : ''}`} aria-label="Toggle homepage suggestions" onClick={toggleHome} /></div>
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Voice</h2>
        <div className="set-group">
          <div className="set-row">
            <span>Voice</span>
            <select className="field" style={{ padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--input)', color: 'var(--text)', maxWidth: 200 }} value={voiceName} onChange={e => setVoiceName(e.target.value)} aria-label="Voice">
              <option value="">Default</option>
              {voices.map(v => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
            </select>
          </div>
          <div className="set-row">
            <span>Speed<span className="sub">{voiceRate.toFixed(2)}×</span></span>
            <input type="range" min="0.5" max="1.5" step="0.05" value={voiceRate} onChange={e => setVoiceRate(parseFloat(e.target.value))} aria-label="Voice speed" style={{ width: 160 }} />
          </div>
          <button className="set-row" onClick={saveVoice}><span>Save voice settings</span><span className="val">›</span></button>
        </div>
        <p className="set-note">Voice and read-aloud use your device&apos;s voices — no voice is downloaded or uploaded.</p>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>Notifications</h2>
        <div className="set-group">
          <div className="set-row"><span>Notifications<span className="sub">Coming soon — Fulo.AI does not send notifications yet.</span></span><span className="val">Coming soon</span></div>
        </div>

        <h2 style={{ fontSize: 17, margin: '8px 0 0' }}>History &amp; data</h2>
        <div className="set-group">
          <div className="set-row"><span>Memory<span className="sub">Fulo.AI remembers what you tell it across chats</span></span><button className={`toggle ${memory ? 'on' : ''}`} aria-label="Toggle memory" onClick={toggleMemory} /></div>
          <button className="set-row" onClick={forgetEverything}><span>Forget everything</span><span className="val">›</span></button>
          <div className="set-row"><span>Your data is private to your account. It is never public, and it is never sold.</span></div>
          <button className="set-row" onClick={exportData}><span>Export Data</span><span className="val">›</span></button>
          <button className="set-row" onClick={deleteAccount}><span style={{ color: '#dc2626' }}>Delete Account</span><span className="val">›</span></button>
        </div>
        <p className="set-note">Manage saved memories, personality and connected accounts from the Customize screen in the sidebar.</p>
      </div>
    </div>
  )
}
