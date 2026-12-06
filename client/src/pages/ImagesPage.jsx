import React, { useRef, useState } from 'react'
import Composer from '../components/Composer.jsx'
import GeneratingCanvas from '../components/GeneratingCanvas.jsx'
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
  { id: 'ghibli', label: 'Ghibli', prompt: 'A Studio Ghibli style scene, hand-painted anime, lush green landscapes, soft clouds, warm nostalgic light' },
  { id: '3d-render', label: '3D Render', prompt: 'A polished 3D render, Pixar-style, smooth materials, soft studio lighting, high detail' },
  { id: 'pop-art', label: 'Pop Art', prompt: 'A bold pop art image, bright flat colours, halftone dots, comic-book style, high contrast' },
  { id: 'cinematic', label: 'Cinematic', prompt: 'A cinematic film still, dramatic lighting, shallow depth of field, anamorphic widescreen feel, moody colour grade' },
  { id: 'papercut', label: 'Papercut', prompt: 'A layered papercut art piece, cut paper shapes, soft shadows between layers, craft style' },
  { id: 'polaroid', label: 'Polaroid', prompt: 'A vintage Polaroid photo, instant film look, soft faded colours, white frame border, nostalgic snapshot' },
  { id: 'golden-hour', label: 'Golden Hour', prompt: 'A golden hour photo, warm sunset light, long soft shadows, glowing sky, dreamy atmosphere' },
  { id: 'product-shot', label: 'Product Shot', prompt: 'A premium product photograph, clean studio background, soft shadows, sharp detail, advertising quality' },
  { id: 'comic-cover', label: 'Comic Cover', prompt: 'A comic book cover illustration, bold ink lines, dynamic pose, dramatic colours, vintage comic style' },
  { id: 'blueprint', label: 'Blueprint', prompt: 'A technical blueprint drawing, white lines on deep blue, precise measurements, engineering style' },
  { id: 'neon', label: 'Neon', prompt: 'A glowing neon sign style image, bright neon tubes, dark background, vibrant electric colours' },
]

export default function ImagesPage({ onRequireAuth, onSendImage, toast }) {
  const [prompt, setPrompt] = useState('')
  const [showMore, setShowMore] = useState(false)
  const [refImage, setRefImage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [draftLabel, setDraftLabel] = useState('Making the first draft')
  const [result, setResult] = useState(null)
  const fileRef = useRef(null)
  const draftsRef = useRef(0)

  const generate = async (text) => {
    const p = (text || prompt).trim(); if (!p) return
    if (!onRequireAuth()) return
    // "Making the first draft" for a fresh image, "Making the next draft"
    // when this is a re-try or an edit of a reference photo — like ChatGPT.
    const isNext = draftsRef.current > 0 || !!refImage
    setDraftLabel(isNext ? 'Making the next draft' : 'Making the first draft')
    draftsRef.current += 1
    const startedAt = Date.now()
    setBusy(true); setResult(null)
    let data = null
    let err = null
    try {
      data = await api.generateImage(p, null, refImage)
      onSendImage && onSendImage(p, data)
    } catch (e) {
      // Show the real error — never a fake image and never a placeholder claim.
      err = e
    }
    // The making state stays up for at least ~8 seconds even when the
    // model finishes sooner, so the wait feels real — and the snake game
    // below it is actually playable for that long.
    const elapsed = Date.now() - startedAt
    if (elapsed < 8000) await new Promise((r) => setTimeout(r, 8000 - elapsed))
    if (err) setResult({ error: err.message || 'Image generation failed. Please try again.' })
    else setResult(data)
    setBusy(false)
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
      {result?.image?.dataUrl && <img src={result.image.dataUrl} alt="Generated" style={{ maxWidth: '100%', borderRadius: 12 }} />}
      {result?.error && <p className="note">{result.error}</p>}
      {busy && <GeneratingCanvas label={draftLabel} paused={false} />}
      <Composer draftKey="fulo_draft_images" placeholder="Describe a new image" onSend={generate} onRequireAuth={onRequireAuth} onPick={(id) => { if (id === 'video') toast('Fulo.AI will write a video plan instead.'); }} />
    </div>
  )
}
