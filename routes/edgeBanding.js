/**
 * Edge Banding Materials API Routes
 * Handles CRUD operations for edge banding materials used in cabinet manufacturing
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');

/**
 * GET /api/edge-banding
 * Retrieve all edge banding materials
 */
router.get('/', async (req, res) => {
  try {
    const db = await getDatabase();
    db.all('SELECT * FROM edge_banding_materials ORDER BY name', (err, rows) => {
      if (err) {
        console.error('Edge banding query error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.json(rows || []);
    });
  } catch (error) {
    console.error('Edge banding route error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/edge-banding
 * Create new edge banding material
 */
router.post('/', async (req, res) => {
  try {
    const { name, thickness_mm, width_mm, color, cost_per_meter } = req.body;

    if (!name || !thickness_mm || !width_mm || cost_per_meter === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const db = await getDatabase();
    db.run(
      'INSERT INTO edge_banding_materials (name, thickness_mm, width_mm, color, cost_per_meter) VALUES (?, ?, ?, ?, ?)',
      [name, thickness_mm, width_mm, color || null, cost_per_meter],
      function (err) {
        if (err) {
          if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ error: 'Edge banding material with this name already exists' });
          }
          return res.status(500).json({ error: err.message });
        }
        res.json({ id: this.lastID, message: 'Edge banding material created successfully' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/edge-banding/:id
 * Update edge banding material
 */
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, thickness_mm, width_mm, color, cost_per_meter } = req.body;

    const db = await getDatabase();
    db.run(
      'UPDATE edge_banding_materials SET name = ?, thickness_mm = ?, width_mm = ?, color = ?, cost_per_meter = ? WHERE id = ?',
      [name, thickness_mm, width_mm, color || null, cost_per_meter, id],
      function (err) {
        if (err) {
          if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ error: 'Edge banding material with this name already exists' });
          }
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Edge banding material not found' });
        }
        res.json({ message: 'Edge banding material updated successfully' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/edge-banding/:id
 * Delete edge banding material
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();

    db.run('DELETE FROM edge_banding_materials WHERE id = ?', [id], function (err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Edge banding material not found' });
      }
      res.json({ message: 'Edge banding material deleted successfully' });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
