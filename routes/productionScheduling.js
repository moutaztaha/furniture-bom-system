const express = require('express');
const { getDatabase } = require('../database/init');

const router = express.Router();

// List all jobs
router.get('/jobs', async (req, res) => {
  try {
    const db = await getDatabase();
    const rows = await db.all('SELECT * FROM production_jobs ORDER BY created_at DESC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// List jobs by instance
router.get('/jobs/by-instance/:instanceId', async (req, res) => {
  try {
    const db = await getDatabase();
    const rows = await db.all('SELECT * FROM production_jobs WHERE cabinet_instance_id = ? ORDER BY created_at DESC', [req.params.instanceId]);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create a job
router.post('/jobs', async (req, res) => {
  try {
    const { cabinet_instance_id, scheduled_start, scheduled_end, status, notes } = req.body;
    if (!cabinet_instance_id) {
      return res.status(400).json({ error: 'cabinet_instance_id is required' });
    }
    const db = await getDatabase();
    const stmt = await db.run(
      `INSERT INTO production_jobs (cabinet_instance_id, scheduled_start, scheduled_end, status, notes)
       VALUES (?,?,?,?,?)`,
      [cabinet_instance_id, scheduled_start || null, scheduled_end || null, status || 'scheduled', notes || null]
    );
    res.json({ id: stmt.lastID, message: 'Job scheduled successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update job status
router.put('/jobs/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) return res.status(400).json({ error: 'status is required' });
    const db = await getDatabase();
    const stmt = await db.run(
      `UPDATE production_jobs SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [status, req.params.id]
    );
    if (!stmt.changes) return res.status(404).json({ error: 'Job not found' });
    res.json({ message: 'Status updated' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
