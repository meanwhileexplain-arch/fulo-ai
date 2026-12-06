// Explore: custom GPTs and Skills directory (static catalogue, like
// ChatGPT's Explore page). Entries are discoverable presets — picking one
// starts a chat with that GPT's/skill's system prompt (the client passes
// mode + a preset id to /api/chat; see README).
const express = require('express');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const CUSTOM_GPTS = [
  { id: 'fulo-tutor', name: 'Fulo.AI Tutor', description: 'Patient study tutor — asks questions, never gives the answer away.', mode: 'study', tagline: 'Learn anything, step by step' },
  { id: 'fulo-thinker', name: 'Fulo.AI Thinker', description: 'Slow, careful reasoning for hard problems and big decisions.', mode: 'think', tagline: 'Think it through properly' },
  { id: 'fulo-writer', name: 'Fulo.AI Writer', description: 'Drafts, letters, captions and stories in clean, professional English.', mode: 'chat', tagline: 'Words that work' },
  { id: 'fulo-news', name: 'Fulo.AI News', description: 'Today\'s trending news and what happened, with sources.', mode: 'chat', tagline: 'What happened today' },
  { id: 'fulo-coder', name: 'Fulo.AI Coder', description: 'Explains and writes code in plain, simple language.', mode: 'chat', tagline: 'Code, explained simply' },
  { id: 'fulo-chef', name: 'Fulo.AI Chef', description: 'Recipes and cooking help from whatever is in your kitchen.', mode: 'chat', tagline: 'What\'s for dinner?' },
];

const SKILLS = [
  { id: 'image-styles', name: 'Image Styles', description: 'Eight one-tap image styles: Anime, Aerial view, Collector\'s tin, \'80s flashback, Caricature, Sketch, Stickers, Photo booth.' },
  { id: 'same-face-edit', name: 'Same-Face Photo Edit', description: 'Upload a photo and change only what you ask — the same face, pose and background stay.' },
  { id: 'deep-research', name: 'Deep Research', description: 'Multi-step web research with cited sources.' },
  { id: 'rust-restoration', name: 'Rust Restoration Video', description: 'Plan a Reborn Relics-style rust-restoration dipping video.' },
  { id: 'web-search', name: 'Web Search', description: 'Live web answers with sources for news and trends.' },
];

// GET /api/explore
router.get('/', (req, res) => {
  res.json({ customGpts: CUSTOM_GPTS, skills: SKILLS });
});

module.exports = router;
