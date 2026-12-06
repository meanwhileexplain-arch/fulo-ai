import React, { useRef, useState } from 'react'
import Composer from '../components/Composer.jsx'
import { api } from '../api.js'

// Style tiles use one consistent line-art image icon, like ChatGPT's
// image picker — no emoji.
const TileIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="1.8" />
    <path d="M3 17l5-5 4 4 3-3 6 6" />
  </svg>
)

export const IMAGE_STYLES = [
  { id: 'anime', label: 'Anime reaction GIF', prompt: 'An anime-style reaction GIF, expressive face, vibrant colours' },
  { id: 'aerial', label: 'Aerial view', prompt: 'A dramatic aerial view, drone photography, top-down perspective' },
  { id: 'tin', label: "Collector's tin", prompt: "A vintage collector's tin design, illustrated, nostalgic packaging art" },
  { id: '80s', label: "'80s flashback", prompt: 'A retro 1980s flashback photo, film grain, neon colours, vintage style' },
  { id: 'caricature', label: 'Caricature', prompt: 'A playful caricature portrait, exaggerated features, cartoon style' },
  { id: 'sketch', label: 'Sketch', prompt: 'A hand-drawn pencil sketch, fine lines, artistic shading' },
  { id: 'stickers', label: 'Stickers', prompt: 'A cute die-cut sticker design, bold outline, white background' },
  { id: 'booth', label: 'Photo booth', prompt: 'A fun photo booth strip, four frames, candid smiles' },
]
const MORE_STYLES = [
  { id: 'watercolour', label: 'Watercolour', prompt: 'A soft watercolour painting, gentle washes of colour' },
  { id: 'cyberpunk', label: 'Cyberpunk', prompt: 'A cyberpunk scene, neon lights, futuristic city' },
  { id: 'oil', label: 'Oil painting', prompt: 'A classical oil painting, rich texture, dramatic light' },
  { id: 'pixel', label: 'Pixel art', prompt: 'Retro pixel art, 16-bit style, crisp pixels' },
  { id: 'origami', label: 'Origami', prompt: 'An origami paper sculpture, folded paper art' },
  { id: 'clay', label: 'Claymation', prompt: 'A claymation figure, handmade clay, soft studio light' },
]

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
      // Show the real error — never a fake image and never a placeholder claim.
      setResult({ error: e.message || 'Image generation failed. Please try again.' })
    } finally { setBusy(false) }
  }
  const pickStyle = (s) => { if (!onRequireAuth()) return; setPrompt(s.prompt); toast(`Style added: ${s.label}. Edit the prompt below, then send.`) }
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return
    const r = new FileReader(); r.onload = () => setRefImage(r.result); r.readAsDataURL(f)
  }
  return (
    <div className="center">
      <h1 className="page-head">Images</h1>
      <div className="card">
        <b>Create an image</b>
        <p style={{ color: 'var(--muted)' }}>Pick a style — it fills the composer with a preset prompt. Nothing is generated until you send it.</p>
        <div className="grid-4">
          {IMAGE_STYLES.map(s => (
            <button key={s.id} className="tile" onClick={() => pickStyle(s)}>
              <div className="thumb"><TileIcon /></div><b>{s.label}</b>
            </button>
          ))}
          {showMore && MORE_STYLES.map(s => (
            <button key={s.id} className="tile" onClick={() => pickStyle(s)}>
              <div className="thumb"><TileIcon /></div><b>{s.label}</b>
            </button>
          ))}
        </div>
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setShowMore(!showMore)}>{showMore ? 'Show fewer styles' : 'Show more styles'}</button>
      </div>
      <div className="card">
        <b>Photo upload — same-face editing</b>
        <p style={{ color: 'var(--muted)' }}>Upload a photo and describe the change. Fulo.AI keeps the same face — the person in the photo stays the same person.</p>
        <input type="file" accept="image/*" ref={fileRef} onChange={onFile} style={{ display: 'none' }} />
        <button className="btn" onClick={() => { if (!onRequireAuth()) return; fileRef.current.click() }}>Upload a photo</button>
        {refImage && <div><img src={refImage} alt="Reference" style={{ maxWidth: 220, borderRadius: 12, marginTop: 12 }} /><p style={{ color: 'var(--muted)', fontSize: 13 }}>Reference photo attached — same face will be kept.</p></div>}
      </div>
      {result?.imageUrl && <img src={result.imageUrl} alt="Generated" style={{ maxWidth: '100%', borderRadius: 12 }} />}
      {result?.error && <p className="note">{result.error}</p>}
      {busy && <p className="searching">Creating your image…</p>}
      <Composer draftKey="fulo_draft_images" placeholder="Describe a new image" onSend={generate} onRequireAuth={onRequireAuth} onPick={(id) => { if (id === 'video') toast('Fulo.AI will write a video plan instead.'); }} />
    </div>
  )
}
