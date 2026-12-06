// Plugins: a static catalogue with categories, plus per-user installs.
// Plugins here are catalogue entries the client can show and "install"
// (recorded per user). They do not yet execute code or call third-party APIs —
// a real plugin runtime is future work, and the catalogue is honest about it.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const PLUGINS = [
  { id: 'web-search', name: 'Web Search', category: 'Popular', description: 'Search the live web from inside a chat and get cited answers.' },
  { id: 'code-interpreter', name: 'Code Interpreter', category: 'Developer Tools', description: 'Run code, analyse data and make charts in the chat.' },
  { id: 'image-studio', name: 'Image Studio', category: 'Creativity', description: 'Generate and edit images with style presets, including same-face edits.' },
  { id: 'deep-research', name: 'Deep Research', category: 'Productivity', description: 'Multi-step web research that returns a cited report.' },
  { id: 'doc-writer', name: 'Doc Writer', category: 'Productivity', description: 'Draft, polish and format documents, letters and emails.' },
  { id: 'study-tutor', name: 'Study Tutor', category: 'Productivity', description: 'Learn step by step — the tutor asks questions instead of giving answers away.' },
  { id: 'story-maker', name: 'Story Maker', category: 'Creativity', description: 'Turn an idea into a short story, script or poem.' },
  { id: 'trip-planner', name: 'Trip Planner', category: 'Travel', description: 'Plan trips with places, stays and day-by-day ideas.' },
  { id: 'flight-tracker', name: 'Flight Tracker', category: 'Travel', description: 'Check live flight status and schedules.' },
  { id: 'code-helper', name: 'Code Helper', category: 'Developer Tools', description: 'Explain, debug and write code in plain language.' },
  { id: 'data-analyst', name: 'Data Analyst', category: 'Developer Tools', description: 'Upload data and get summaries, trends and charts.' },
  { id: 'music-finder', name: 'Music Finder', category: 'Popular', description: 'Find songs, artists and playlists for any mood.' },
];

const CATEGORIES = ['Popular', 'Productivity', 'Creativity', 'Developer Tools', 'Travel'];

// GET /api/plugins — list with categories; installed flags for this user.
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await getPool().query(
      'SELECT plugin_id FROM plugin_installs WHERE user_id = $1',
      [req.user.id]
    );
    const installed = new Set(rows.map((r) => r.plugin_id));
    res.json({
      categories: CATEGORIES,
      plugins: PLUGINS.map((p) => ({ ...p, installed: installed.has(p.id) })),
    });
  } catch (err) { next(err); }
});

// POST /api/plugins/:id/install
router.post('/:id/install', async (req, res, next) => {
  try {
    const plugin = PLUGINS.find((p) => p.id === req.params.id);
    if (!plugin) return res.status(404).json({ error: 'plugin_not_found', message: 'That plugin does not exist.' });
    await getPool().query(
      'INSERT INTO plugin_installs (user_id, plugin_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, plugin.id]
    );
    res.json({ ok: true, plugin: { ...plugin, installed: true } });
  } catch (err) { next(err); }
});

// POST /api/plugins/:id/uninstall
router.post('/:id/uninstall', async (req, res, next) => {
  try {
    await getPool().query(
      'DELETE FROM plugin_installs WHERE user_id = $1 AND plugin_id = $2',
      [req.user.id, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
