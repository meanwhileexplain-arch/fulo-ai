// Images: style presets, prompt expansion, generation and same-face editing.
// Generation/editing call the Gemini image model (gemini-2.5-flash-image).
// If it is not configured, the routes return an honest 503 — never a fake or
// stock image. Free and UNLIMITED — no daily image cap (confirmed 2026-12-06).
const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { generateImage, editImage } = require('../lib/gemini');

const router = express.Router();
router.use(requireAuth);

// 8 style tiles. GET returns each preset's prompt text; the client inserts the
// prompt into the box — tiles do NOT generate directly.
const STYLES = [
  { id: 'anime', name: 'Anime reaction GIF', prompt: 'Anime-style reaction image, expressive face, vibrant colours, clean cel shading, dynamic pose, high detail' },
  { id: 'aerial', name: 'Aerial view', prompt: 'Breathtaking aerial drone view from directly above, sweeping landscape, dramatic scale, crisp detail, cinematic light' },
  { id: 'collector-tin', name: "Collector's tin", prompt: 'Collectible tin packaging design, premium embossed metal tin, detailed illustrated artwork on the lid, product photography style' },
  { id: '80s-flashback', name: "'80s flashback", prompt: '1980s retro flashback photo, vintage film grain, neon colours, classic 80s fashion and hairstyles, nostalgic VHS feel' },
  { id: 'caricature', name: 'Caricature', prompt: 'Playful caricature portrait, exaggerated but friendly features, bold outlines, colourful cartoon style, instantly recognisable likeness' },
  { id: 'sketch', name: 'Sketch', prompt: 'Hand-drawn pencil sketch, fine graphite lines, cross-hatching, on textured paper, artistic portrait style' },
  { id: 'stickers', name: 'Stickers', prompt: 'Cute die-cut sticker design, thick white border, glossy vinyl sticker look, bold flat colours, fun and shareable' },
  { id: 'photo-booth', name: 'Photo booth', prompt: 'Classic photo booth strip, four candid frames, black and white with soft flash lighting, playful poses, vintage booth charm' },
];

// GET /api/images/styles
router.get('/styles', (req, res) => {
  res.json({ styles: STYLES });
});

// Expand a short user prompt into a detailed image brief server-side.
function expandPrompt(prompt, styleId) {
  const style = STYLES.find((s) => s.id === styleId);
  const base = prompt.trim();
  const styleText = style ? ` Style: ${style.prompt}.` : '';
  return `Create a high-quality, detailed image of: ${base}.${styleText} Sharp focus, balanced composition, natural lighting, photorealistic detail unless the style says otherwise.`;
}

// POST /api/images/generate { prompt, style? }
// Returns { image: { mimeType, dataUrl } } — the client displays the data URL.
router.post('/generate', async (req, res, next) => {
  try {
    const prompt = String(req.body.prompt || '').trim();
    if (!prompt) return res.status(400).json({ error: 'empty_prompt', message: 'Please describe the image you want.' });
    if (prompt.length > 2000) return res.status(400).json({ error: 'prompt_too_long', message: 'Prompt is too long (max 2,000 characters).' });

    const brief = expandPrompt(prompt, req.body.style);
    const img = await generateImage({ prompt: brief });
    res.json({
      image: { mimeType: img.mimeType, dataUrl: `data:${img.mimeType};base64,${img.base64}` },
      expandedPrompt: brief,
    });
  } catch (err) {
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'image_not_configured',
        message: 'Image generation is not connected yet — the Gemini API key has not been set on this server. Please ask the administrator to add GEMINI_API_KEY (see server/README.md).',
      });
    }
    next(err);
  }
});

// POST /api/images/edit — multipart: photo (file) + instruction (text).
// Keeps the SAME person/face/pose/background, applies only the requested change.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPG, PNG, WebP or GIF photos are accepted.'));
  },
});

router.post('/edit', upload.single('photo'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'no_photo', message: 'Please upload a reference photo to edit.' });
    }
    const instruction = String(req.body.instruction || req.body.prompt || '').trim();
    if (!instruction) {
      return res.status(400).json({ error: 'empty_instruction', message: 'Please describe what to change in the photo.' });
    }
    const img = await editImage({
      imageBuffer: req.file.buffer,
      mimeType: req.file.mimetype,
      instruction,
    });
    res.json({
      image: { mimeType: img.mimeType, dataUrl: `data:${img.mimeType};base64,${img.base64}` },
      note: 'Same face, pose and background kept — only the requested change was applied.',
    });
  } catch (err) {
    if (err.code === 'GEMINI_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'image_not_configured',
        message: 'Image editing is not connected yet — the Gemini API key has not been set on this server.',
      });
    }
    next(err);
  }
});

module.exports = router;
