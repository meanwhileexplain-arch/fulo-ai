// Tasks: CRUD, per user, optionally linked to a project.
// `schedule` is a free-form field (e.g. "daily 09:00", "every Monday", or a
// cron string) — the server stores it; a future scheduler can act on it.
// This backend does NOT run background jobs yet: a task's schedule is data,
// not an executed reminder. That is an honest limitation, not a hidden one.
const express = require('express');
const { getPool } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { projectId, done } = req.query;
    const conds = ['user_id = $1'];
    const values = [req.user.id];
    if (projectId) { values.push(projectId); conds.push(`project_id = $${values.length}`); }
    if (done === 'true' || done === 'false') { values.push(done === 'true'); conds.push(`done = $${values.length}`); }
    const { rows } = await getPool().query(
      `SELECT * FROM tasks WHERE ${conds.join(' AND ')} ORDER BY created_at DESC`,
      values
    );
    res.json({ tasks: rows });
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const title = String(req.body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'invalid_title', message: 'Please give the task a title.' });
    const description = String(req.body.description || '').trim();
    const schedule = String(req.body.schedule || '').trim().slice(0, 200);
    const projectId = req.body.projectId || null;
    const dueAt = req.body.dueAt || null;

    const db = getPool();
    if (projectId) {
      const p = await db.query('SELECT id FROM projects WHERE id = $1 AND user_id = $2', [projectId, req.user.id]);
      if (!p.rows.length) return res.status(400).json({ error: 'project_not_found', message: 'That project does not exist.' });
    }
    const { rows } = await db.query(
      'INSERT INTO tasks (user_id, project_id, title, description, schedule, due_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [req.user.id, projectId, title, description, schedule, dueAt]
    );
    res.status(201).json({ task: rows[0] });
  } catch (err) { next(err); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await getPool().query(
      'SELECT * FROM tasks WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found', message: 'Task not found.' });
    res.json({ task: rows[0] });
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const b = req.body;
    const { rows } = await getPool().query(
      `UPDATE tasks SET
         title = COALESCE($3, title),
         description = COALESCE($4, description),
         schedule = COALESCE($5, schedule),
         project_id = COALESCE($6, project_id),
         done = COALESCE($7, done),
         due_at = COALESCE($8, due_at),
         updated_at = now()
       WHERE id = $1 AND user_id = $2 RETURNING *`,
      [
        req.params.id, req.user.id,
        b.title !== undefined ? String(b.title).trim() : null,
        b.description !== undefined ? String(b.description).trim() : null,
        b.schedule !== undefined ? String(b.schedule).trim().slice(0, 200) : null,
        b.projectId !== undefined ? b.projectId : null,
        typeof b.done === 'boolean' ? b.done : null,
        b.dueAt !== undefined ? b.dueAt : null,
      ]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found', message: 'Task not found.' });
    res.json({ task: rows[0] });
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rowCount } = await getPool().query(
      'DELETE FROM tasks WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'not_found', message: 'Task not found.' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
