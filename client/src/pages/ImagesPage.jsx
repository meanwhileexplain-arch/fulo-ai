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
  { id: 'collector-tin', label: "Collector's tin", prompt: "A vintage collector's tin design, illustrated, nostalgic packaging art" },
  { id: '80s-flashback', label: "'80s flashback", prompt: 'A retro 1980s flashback photo, film grain, neon colours, vintage style' },
  { id: 'caricature', label: 'Caricature', prompt: 'A playful caricature portrait, exaggerated features, cartoon style' },
  { id: 'sketch', label: 'Sketch', prompt: 'A hand-drawn pencil sketch, fine lines, artistic shading' },
  { id: 'stickers', label: 'Stickers', prompt: 'A cute die-cut sticker design, bold outline, white background' },
  { id: 'photo-booth', label: 'Photo booth', prompt: 'A fun photo booth strip, four frames, candid smiles' },
]
const MORE_STYLES = [
  { id: 'watercolour', label: 'Watercolour', prompt: 'A soft watercolour painting, gentle washes of colour' },
  { id: 'cyberpunk', label: 'Cyberpunk', prompt: 'A cyberpunk scene, neon lights, futuristic city' },
  { id: 'oil-painting', label: 'Oil painting', prompt: 'A classical oil painting, rich texture, dramatic light' },
  { id: 'pixel-art', label: 'Pixel art', prompt: 'Retro pixel art, 16-bit style, crisp pixels' },
  { id: 'origami', label: 'Origami', prompt: 'An origami paper sculpture, folded paper art' },
  { id: 'claymation', label: 'Claymation', prompt: 'A claymation figure, handmade clay, soft studio light' },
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

// Aspect ratios, like ChatGPT's size picker — sent to the server, which
// passes them to the image model as imageConfig.aspectRatio.
const ASPECTS = [
  { id: '1:1', label: 'Square' },
  { id: '9:16', label: 'Portrait' },
  { id: '16:9', label: 'Landscape' },
  { id: '3:2', label: 'Wide' },
  { id: '3:4', label: 'Tall' },
]

// Trending templates — the tiles from ChatGPT's Images page (Jeri's
// screenshots). Tapping one fills the composer with a ready-made prompt;
// nothing generates until the user sends it. `style` links to one of the
// 25 styles above when the template matches one.
export const TRENDING_TEMPLATES = [
  { id: 'tr-anime-gif', label: 'Anime reaction GIF', prompt: 'An anime-style reaction GIF of a happy character with big expressive eyes, hearts and sparkles, vibrant colours', style: 'anime' },
  { id: 'tr-80s', label: "'80s flashback", prompt: "A retro 1980s flashback portrait, film grain, neon colours, classic 80s fashion, nostalgic VHS feel", style: '80s-flashback' },
  { id: 'tr-childhood', label: 'Childhood Portrait', prompt: 'A warm childhood portrait of two happy kids playing together at home in soft window light, nostalgic family photo, photorealistic' },
  { id: 'tr-movie-poster', label: 'Movie Poster', prompt: 'A cinematic movie poster of a man standing beside a car on a scenic road, big colourful title text, dramatic sky, film poster style' },
  { id: 'tr-rickshaw', label: 'Rickshaw Selfie', prompt: 'A joyful selfie of two friends laughing inside a colourful decorated auto rickshaw at night, warm lights, candid photo' },
  { id: 'tr-comic-hero', label: 'Comic Hero', prompt: 'A vintage comic book cover of a young hero rescuing a kite, bold title text, bright colours, classic comic art style' },
  { id: 'tr-poster', label: 'Poster', prompt: 'A bold typographic poster of a single red poppy flower with the word BLOOM in large red letters, vintage print style' },
  { id: 'tr-interior', label: 'Interior design', prompt: 'A cosy 3D isometric living room diorama, sofa, plants and warm light, pastel colours, miniature model style' },
  { id: 'tr-logo', label: 'Logo', prompt: 'A clean round logo of a fish, white line art on deep blue, minimal, professional brand mark' },
  { id: 'tr-illustration', label: 'Illustration', prompt: 'A soft storybook illustration of a girl hugging her cat, warm colours, gentle watercolour style' },
  { id: 'tr-headshot', label: 'Headshot', prompt: 'A natural headshot portrait of a young woman with curly hair and sunglasses, soft daylight, photorealistic' },
  { id: 'tr-icon', label: 'Icon', prompt: 'A set of simple white app icons — a peace hand and a shooting star — on a dark teal background, flat minimal design' },
]

export default function ImagesPage({ onRequireAuth, toast, user }) {
  const [prompt, setPrompt] = useState('')
  const [tab, setTab] = useState('trending') // trending|templates — like ChatGPT's Images page
  const [showMore, setShowMore] = useState(false)
  const [refImage, setRefImage] = useState(null)
  const [aspect, setAspect] = useState('1:1')
  const [styleId, setStyleId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [draftLabel, setDraftLabel] = useState('Making the first draft')
  const [result, setResult] = useState(null)
  const [lastPrompt, setLastPrompt] = useState('')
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
    setBusy(true); setResult(null); setLastPrompt(p)
    let data = null
    let err = null
    try {
      // A reference photo means a real same-face EDIT (multipart
      // /images/edit) — it must never go through /images/generate, which
      // has no photo input and would silently ignore the photo.
      data = refImage
        ? await api.editImage(p, refImage, aspect)
        : await api.generateImage(p, styleId, aspect)
    } catch (e) {
      // Show the real error — never a fake image and never a placeholder claim.
      err = e
    }
    if (err) {
      // Errors show AT ONCE: making the user wait the 8s minimum to learn
      // the image quota is out (or the prompt was blocked) is a fake wait.
      setResult({ error: err.message || 'Image generation failed. Please try again.' })
      setBusy(false)
      return
    }
    // The making state stays up for at least ~8 seconds even when the
    // model finishes sooner, so the wait feels real — and the snake game
    // below it is actually playable for that long.
    const elapsed = Date.now() - startedAt
    if (elapsed < 8000) await new Promise((r) => setTimeout(r, 8000 - elapsed))
    setResult(data)
    setBusy(false)
  }
  const pickStyle = (s) => { if (!onRequireAuth()) return; setPrompt(s.prompt); setStyleId(s.id); toast(`Style added: ${s.label}. Edit the prompt below, then send.`) }
  const pickTemplate = (t) => { if (!onRequireAuth()) return; setPrompt(t.prompt); setStyleId(t.style || null); toast(`Template added: ${t.label}. Edit the prompt below, then send.`) }
  const download = () => {
    const url = result?.image?.dataUrl; if (!url) return
    const a = document.createElement('a'); a.href = url; a.download = 'fulo-image.png'; a.click()
  }
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return
    const r = new FileReader(); r.onload = () => setRefImage(r.result); r.readAsDataURL(f)
  }
  return (
    <div className="center">
      <h1 className="page-head">Images</h1>
      <div className="img-tabs" role="tablist">
        <button className={`img-tab ${tab === 'trending' ? 'on' : ''}`} role="tab" onClick={() => setTab('trending')}>Trending</button>
        <button className={`img-tab ${tab === 'templates' ? 'on' : ''}`} role="tab" onClick={() => setTab('templates')}>Templates</button>
      </div>
      {tab === 'trending' && (
        <div className="card">
          <b>Trending</b>
          <p style={{ color: 'var(--muted)' }}>Tap a template — it fills the composer with a ready-made prompt. Nothing is generated until you send it.</p>
          <div className="grid-4">
            {TRENDING_TEMPLATES.map(t => (
              <button key={t.id} className="tile" onClick={() => pickTemplate(t)}>
                <div className="thumb"><TileIcon /></div><b>{t.label}</b>
              </button>
            ))}
          </div>
        </div>
      )}
      {tab === 'templates' && (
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
      )}
      <div className="card">
        <b>Size</b>
        <p style={{ color: 'var(--muted)' }}>Pick the shape of your image — square for posts, portrait for phone wallpapers and Reels, landscape for wide shots.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {ASPECTS.map(a => (
            <button key={a.id} className="btn" style={aspect === a.id ? { background: 'var(--btn-bg)', color: 'var(--btn-ink)' } : {}} onClick={() => setAspect(a.id)}>{a.label} {a.id}</button>
          ))}
        </div>
      </div>
      {Array.isArray(user?.referencePhotos) && user.referencePhotos.length > 0 && (
        <div className="card">
          <b>Your reference photos</b>
          <p style={{ color: 'var(--muted)' }}>Saved in Settings → General → Reference photos. Tap one to use it as the reference — Fulo.AI keeps the same face.</p>
          <div className="ref-photos">
            {user.referencePhotos.map((src, i) => (
              <button key={i} className="ref" onClick={() => { if (!onRequireAuth()) return; setRefImage(src); toast('Reference photo attached — same face will be kept.') }} title="Use as reference">
                <img src={src} alt={`Reference ${i + 1}`} />
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="card">
        <b>Photo upload — same-face editing</b>
        <p style={{ color: 'var(--muted)' }}>Upload a photo and describe the change. Fulo.AI keeps the same face — the person in the photo stays the same person.</p>
        <input type="file" accept="image/*" ref={fileRef} onChange={onFile} style={{ display: 'none' }} />
        <button className="btn" onClick={() => { if (!onRequireAuth()) return; fileRef.current.click() }}>Upload a photo</button>
        {refImage && <div><img src={refImage} alt="Reference" style={{ maxWidth: 220, borderRadius: 12, marginTop: 12 }} /><p style={{ color: 'var(--muted)', fontSize: 13 }}>Reference photo attached — same face will be kept.</p><button className="btn" style={{ marginTop: 6 }} onClick={() => setRefImage(null)}>Remove photo</button></div>}
      </div>
      {result?.image?.dataUrl && <div>
        <img src={result.image.dataUrl} alt="Generated" style={{ maxWidth: '100%', borderRadius: 12 }} />
        {result?.note && <p className="note" style={{ marginTop: 10 }}>{result.note}</p>}
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button className="btn dark" onClick={download}>Download image</button>
          <button className="btn" onClick={() => generate(lastPrompt)}>Try again</button>
        </div>
      </div>}
      {result?.error && <div><p className="note">{result.error}</p><button className="btn" style={{ marginTop: 8 }} onClick={() => generate(lastPrompt)}>Try again</button></div>}
      {busy && <GeneratingCanvas label={draftLabel} paused={false} />}
      <Composer draftKey="fulo_draft_images" placeholder="Describe an image" onSend={generate} onRequireAuth={onRequireAuth} onPick={(id) => { if (id === 'video') toast('Fulo.AI will write a video plan instead.'); }} />
    </div>
  )
}
