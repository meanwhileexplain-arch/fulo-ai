// Images: style presets, prompt expansion, generation and same-face editing.
// Generation/editing call the Gemini image model chain in lib/gemini
// (gemini-3-pro-image → gemini-3.1-flash-image → gemini-2.5-flash-image).
// If it is not configured, the routes return an honest 503 — never a fake or
// stock image. Free and UNLIMITED — no daily image cap (confirmed 2026-12-06).
const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { generateImage, editImage, IMAGE_ASPECT_RATIOS } = require('../lib/gemini');

const router = express.Router();
router.use(requireAuth);

// 25 style tiles (8 main + 17 more). GET returns each preset's prompt
// text; the client inserts the prompt into the box — tiles do NOT
// generate directly.
const STYLES = [
  { id: 'anime', name: 'Anime reaction GIF', prompt: 'Anime-style reaction image, expressive face, vibrant colours, clean cel shading, dynamic pose, high detail' },
  { id: 'aerial', name: 'Aerial view', prompt: 'Breathtaking aerial drone view from directly above, sweeping landscape, dramatic scale, crisp detail, cinematic light' },
  { id: 'collector-tin', name: "Collector's tin", prompt: 'Collectible tin packaging design, premium embossed metal tin, detailed illustrated artwork on the lid, product photography style' },
  { id: '80s-flashback', name: "'80s flashback", prompt: '1980s retro flashback photo, vintage film grain, neon colours, classic 80s fashion and hairstyles, nostalgic VHS feel' },
  { id: 'caricature', name: 'Caricature', prompt: 'Playful caricature portrait, exaggerated but friendly features, bold outlines, colourful cartoon style, instantly recognisable likeness' },
  { id: 'sketch', name: 'Sketch', prompt: 'Hand-drawn pencil sketch, fine graphite lines, cross-hatching, on textured paper, artistic portrait style' },
  { id: 'stickers', name: 'Stickers', prompt: 'Cute die-cut sticker design, thick white border, glossy vinyl sticker look, bold flat colours, fun and shareable' },
  { id: 'photo-booth', name: 'Photo booth', prompt: 'Classic photo booth strip, four candid frames, black and white with soft flash lighting, playful poses, vintage booth charm' },
  { id: 'watercolour', name: 'Watercolour', prompt: 'Soft watercolour painting, gentle washes of colour, visible paper texture, delicate brushwork' },
  { id: 'cyberpunk', name: 'Cyberpunk', prompt: 'Cyberpunk scene, neon lights, rain-slicked futuristic city streets, high contrast, cinematic glow' },
  { id: 'oil-painting', name: 'Oil painting', prompt: 'Classical oil painting, rich texture, visible brushstrokes, dramatic chiaroscuro light, museum quality' },
  { id: 'pixel-art', name: 'Pixel art', prompt: 'Retro 16-bit pixel art, crisp pixels, limited colour palette, nostalgic video game style' },
  { id: 'origami', name: 'Origami', prompt: 'Origami paper sculpture, folded paper art, crisp folds, soft studio lighting, craft aesthetic' },
  { id: 'claymation', name: 'Claymation', prompt: 'Claymation figure, handmade modelling clay, fingerprints in the clay, soft studio light, stop-motion feel' },
  { id: 'ghibli', name: 'Ghibli', prompt: 'Studio Ghibli style scene, hand-painted anime, lush green landscapes, soft clouds, warm nostalgic light, gentle wonder' },
  { id: '3d-render', name: '3D Render', prompt: 'Polished 3D render, Pixar-style, smooth materials, soft studio lighting, high detail, clean composition' },
  { id: 'pop-art', name: 'Pop Art', prompt: 'Bold pop art image, bright flat colours, halftone dots, comic-book style, high contrast, Andy Warhol feel' },
  { id: 'cinematic', name: 'Cinematic', prompt: 'Cinematic film still, dramatic lighting, shallow depth of field, anamorphic widescreen feel, moody colour grade' },
  { id: 'papercut', name: 'Papercut', prompt: 'Layered papercut art piece, cut paper shapes, soft shadows between layers, handmade craft style' },
  { id: 'polaroid', name: 'Polaroid', prompt: 'Vintage Polaroid photo, instant film look, soft faded colours, white frame border, nostalgic snapshot' },
  { id: 'golden-hour', name: 'Golden Hour', prompt: 'Golden hour photograph, warm sunset light, long soft shadows, glowing sky, dreamy atmosphere' },
  { id: 'product-shot', name: 'Product Shot', prompt: 'Premium product photograph, clean studio background, soft shadows, sharp detail, advertising quality' },
  { id: 'comic-cover', name: 'Comic Cover', prompt: 'Comic book cover illustration, bold ink lines, dynamic pose, dramatic colours, vintage comic style' },
  { id: 'blueprint', name: 'Blueprint', prompt: 'Technical blueprint drawing, white lines on deep blue, precise measurements, engineering style' },
  { id: 'neon', name: 'Neon', prompt: 'Glowing neon sign style image, bright neon tubes, dark background, vibrant electric colours' },
];

// GET /api/images/styles
router.get('/styles', (req, res) => {
  res.json({ styles: STYLES });
});

// Expand a short user prompt into a detailed image brief server-side —
// like ChatGPT/Muse, a few words become a full brief so the picture
// actually matches what the user imagined. Framing follows the chosen
// aspect ratio so a portrait prompt is not composed like a landscape.
function expandPrompt(prompt, styleId, aspectRatio) {
  const style = STYLES.find((s) => s.id === styleId);
  const base = prompt.trim();
  const styleText = style ? ` Style: ${style.prompt}.` : '';
  const framing =
    aspectRatio === '9:16'
      ? ' Vertical portrait composition, subject centred with headroom, framed for a 9:16 phone screen.'
      : aspectRatio === '16:9'
        ? ' Wide cinematic 16:9 composition, subject placed with space around it for a widescreen frame.'
        : aspectRatio === '1:1'
          ? ' Balanced square 1:1 composition, subject centred.'
          : aspectRatio === '3:2'
            ? ' Wide 3:2 composition, subject placed with space around it.'
            : aspectRatio === '3:4'
              ? ' Tall 3:4 portrait composition, subject centred with headroom.'
              : '';
  return `Create a high-quality, richly detailed image of: ${base}.${styleText}${framing} Sharp focus, balanced composition, natural lighting, fine detail, vivid but true-to-life colours, professional quality — like a photo or artwork made by a skilled artist, photorealistic detail unless the style says otherwise.`;
}

// Map image-model failures to honest, user-facing answers. Quota (429) is
// its own case: every image model is out of quota, so retrying the same
// prompt cannot help right now — the user must wait a little while.
function imageError(err, res, next) {
  if (err.code === 'GEMINI_NOT_CONFIGURED') {
    return res.status(503).json({
      error: 'image_not_configured',
      message: 'Image generation is not connected yet — the Gemini API key has not been set on this server. Please ask the administrator to add GEMINI_API_KEY (see server/README.md).',
    });
  }
  if (err.code === 'IMAGE_QUOTA') {
    return res.status(429).json({
      error: 'image_quota',
      message: 'Image generation is busy right now — the image quota is used up. Please try again in a little while.',
    });
  }
  if (err.code === 'IMAGE_BLOCKED' || err.code === 'IMAGE_NOT_RETURNED') {
    return res.status(422).json({
      error: 'image_not_made',
      message: 'That image could not be made — please try a different prompt.',
    });
  }
  next(err);
}

// POST /api/images/generate { prompt, style?, aspectRatio? }
// Returns { image: { mimeType, dataUrl } } — the client displays the data URL.
router.post('/generate', async (req, res, next) => {
  try {
    const prompt = String(req.body.prompt || '').trim();
    if (!prompt) return res.status(400).json({ error: 'empty_prompt', message: 'Please describe the image you want.' });
    if (prompt.length > 2000) return res.status(400).json({ error: 'prompt_too_long', message: 'Prompt is too long (max 2,000 characters).' });
    const aspectRatio = IMAGE_ASPECT_RATIOS.includes(req.body.aspectRatio) ? req.body.aspectRatio : undefined;

    const brief = expandPrompt(prompt, req.body.style, aspectRatio);
    const img = await generateImage({ prompt: brief, aspectRatio });
    res.json({
      image: { mimeType: img.mimeType, dataUrl: `data:${img.mimeType};base64,${img.base64}` },
      expandedPrompt: brief,
    });
  } catch (err) {
    imageError(err, res, next);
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
      aspectRatio: IMAGE_ASPECT_RATIOS.includes(req.body.aspectRatio) ? req.body.aspectRatio : undefined,
    });
    res.json({
      image: { mimeType: img.mimeType, dataUrl: `data:${img.mimeType};base64,${img.base64}` },
      note: 'Same face, pose and background kept — only the requested change was applied.',
    });
  } catch (err) {
    imageError(err, res, next);
  }
});

module.exports = router;
module.exports.expandPrompt = expandPrompt;
