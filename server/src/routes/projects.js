// Projects: simple CRUD, per user.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await getPool().query(
      'SELECT * FROM projects WHERE user_id = $1 ORDER BY updated_at DESC',
      [req.user.id]
    );
    res.json({ projects: rows });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'invalid_name', message: 'Please give the project a name.' });
    const description = String(req.body.description || '').trim();
    const { rows } = await getPool().query(
      'INSERT INTO projects (user_id, name, description) VALUES ($1, $2, $3) RETURNING *',
      [req.user.id, name, description]
    );
    res.status(201).json({ project: rows[0] });
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await getPool().query(
      'SELECT * FROM projects WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found', message: 'Project not found.' });
    res.json({ project: rows[0] });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const name = req.body.name !== undefined ? String(req.body.name).trim() : undefined;
    const description = req.body.description !== undefined ? String(req.body.description).trim() : undefined;
    if (name !== undefined && !name) return res.status(400).json({ error: 'invalid_name', message: 'Please give the project a name.' });
    const { rows } = await getPool().query(
      `UPDATE projects SET
         name = COALESCE($3, name),
         description = COALESCE($4, description),
         updated_at = now()
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [req.params.id, req.user.id, name ?? null, description ?? null]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found', message: 'Project not found.' });
    res.json({ project: rows[0] });
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rowCount } = await getPool().query(
      'DELETE FROM projects WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'not_found', message: 'Project not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
