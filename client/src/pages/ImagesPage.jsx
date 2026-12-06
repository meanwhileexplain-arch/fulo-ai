import React, { useRef, useState } from 'react'
import Composer from '../components/Composer.jsx'
import { api } from '../api.js'

export const IMAGE_STYLES = [
  { id: 'anime', icon: '🎞️', label: 'Anime reaction GIF', prompt: 'An anime-style reaction GIF, expressive face, vibrant colours' },
  { id: 'aerial', icon: '🚁', label: 'Aerial view', prompt: 'A dramatic aerial view, drone photography, top-down perspective' },
  { id: 'tin', icon: '🥫', label: "Collector's tin", prompt: "A vintage collector's tin design, illustrated, nostalgic packaging art" },
  { id: '80s', icon: '📼', label: "'80s flashback", prompt: 'A retro 1980s flashback photo, film grain, neon colours, vintage style' },
  { id: 'caricature', icon: '🎨', label: 'Caricature', prompt: 'A playful caricature portrait, exaggerated features, cartoon style' },
  { id: 'sketch', icon: '✏️', label: 'Sketch', prompt: 'A hand-drawn pencil sketch, fine lines, artistic shading' },
  { id: 'stickers', icon: '⭐', label: 'Stickers', prompt: 'A cute die-cut sticker design, bold outline, white background' },
  { id: 'booth', icon: '📸', label: 'Photo booth', prompt: 'A fun photo booth strip, four frames, candid smiles' },
]
const MORE_STYLES = ['Watercolour', 'Cyberpunk', 'Oil painting', 'Pixel art', 'Origami', 'Claymation']

export default function ImagesPage({ onRequireAuth, onSendImage, toast }) {
  const [prompt, setPrompt] = useState('')
  const [showMore, setShowMore] = useState(false)
  const [refImage, setRefImage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const fileRef = useRef(null)

  const generate = async (text) => {
    const p = (text || prompt).trim(); if (!p) return
    if (!onRequireAuth()) return
    setBusy(true); setResult(null)
    try {
      const data = await api.generateImage(p, null, refImage)
      setResult(data); onSendImage && onSendImage(p, data)
    } catch (e) {
      // Honest demo fallback: no fake image is rendered.
      setResult({ error: 'Image generation is not connected in this demo yet. The backend needs an image API connected before real images can be made.' })
    } finally { setBusy(false) }
  }
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return
    const r = new FileReader(); r.onload = () => setRefImage(r.result); r.readAsDataURL(f)
  }
  return (
    <div className="center">
      <h1 className="page-head">Images</h1>
      <div className="card">
        <b>Create an image</b>
        <p style={{ color: '#6b7280' }}>Pick a style — it fills the composer with a preset prompt. Nothing is generated until you send it.</p>
        <div className="grid-4">
          {IMAGE_STYLES.map(s => (
            <button key={s.id} className="tile" onClick={() => { if (!onRequireAuth()) return; setPrompt(s.prompt); toast(`Style added: ${s.label}. Edit the prompt below, then send.`) }}>
              <div className="thumb">{s.icon}</div><b>{s.label}</b>
            </button>
          ))}
          {showMore && MORE_STYLES.map(s => <button key={s} className="tile blurred"><div className="thumb">🖼️</div><b>{s}</b></button>)}
        </div>
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setShowMore(!showMore)}>{showMore ? 'Show fewer styles' : 'Show more styles'}</button>
      </div>
      <div className="card">
        <b>Photo upload — same-face editing</b>
        <p style={{ color: '#6b7280' }}>Upload a photo and describe the change. Fulo.AI keeps the same face — the person in the photo stays the same person.</p>
        <input type="file" accept="image/*" ref={fileRef} onChange={onFile} style={{ display: 'none' }} />
        <button className="btn" onClick={() => { if (!onRequireAuth()) return; fileRef.current.click() }}>Upload a photo</button>
        {refImage && <div><img src={refImage} alt="Reference" style={{ maxWidth: 220, borderRadius: 12, marginTop: 12 }} /><p style={{ color: '#6b7280', fontSize: 13 }}>Reference photo attached — same face will be kept.</p></div>}
      </div>
      {result?.imageUrl && <img src={result.imageUrl} alt="Generated" style={{ maxWidth: '100%', borderRadius: 12 }} />}
      {result?.error && <p className="note">{result.error}</p>}
      {busy && <p className="searching">Creating your image…</p>}
      <Composer draftKey="fulo_draft_images" placeholder="Describe a new image" onSend={generate} onRequireAuth={onRequireAuth} onPick={(id) => { if (id === 'video') toast('Video generation is not connected yet — Fulo.AI will write a video plan instead.'); }} />
    </div>
  )
}
