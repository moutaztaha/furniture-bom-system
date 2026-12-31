/**
 * Cabinet Hardware API Routes
 * Handles CRUD operations for cabinet hardware catalog
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');

/**
 * GET /api/cabinet-hardware
 * Retrieve all hardware items with optional filtering
 */
router.get('/', async (req, res) => {
  try {
    const { type } = req.query;
    const db = await getDatabase();

    let query = 'SELECT * FROM cabinet_hardware';
    let params = [];

    if (type) {
      query += ' WHERE type = ?';
      params.push(type);
    }

    query += ' ORDER BY type, name';

    db.all(query, params, (err, rows) => {
      if (err) {
        console.error('Hardware query error:', err);
        return res.status(500).json({ error: err.message });
      }
      res.json(rows || []);
    });
  } catch (error) {
    console.error('Hardware route error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/cabinet-hardware
 * Create new hardware item
 */
router.post('/', async (req, res) => {
  try {
    const { name, type, unit_price, image_url, sku, description } = req.body;

    if (!name || !type || unit_price === undefined) {
      return res.status(400).json({ error: 'Missing required fields: name, type, unit_price' });
    }

    const db = await getDatabase();
    db.run(
      'INSERT INTO cabinet_hardware (name, type, unit_price, image_url, sku, description) VALUES (?, ?, ?, ?, ?, ?)',
      [name, type, unit_price, image_url || null, sku || null, description || null],
      function (err) {
        if (err) {
          if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ error: 'Hardware with this SKU already exists' });
          }
          return res.status(500).json({ error: err.message });
        }
        res.json({ id: this.lastID, message: 'Hardware item created successfully' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/cabinet-hardware/:id
 * Update hardware item
 */
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, type, unit_price, image_url, sku, description } = req.body;

    const db = await getDatabase();
    db.run(
      'UPDATE cabinet_hardware SET name = ?, type = ?, unit_price = ?, image_url = ?, sku = ?, description = ? WHERE id = ?',
      [name, type, unit_price, image_url || null, sku || null, description || null, id],
      function (err) {
        if (err) {
          if (err.message.includes('UNIQUE')) {
            return res.status(409).json({ error: 'Hardware with this SKU already exists' });
          }
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Hardware item not found' });
        }
        res.json({ message: 'Hardware item updated successfully' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/cabinet-hardware/:id
 * Delete hardware item
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();

    // Check if hardware is used in any instances
    db.get('SELECT COUNT(*) as count FROM cabinet_hardware_items WHERE hardware_id = ?', [id], (err, row) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      if (row && row.count > 0) {
        return res.status(409).json({
          error: 'Cannot delete hardware item that is used in cabinet instances',
          usage_count: row.count
        });
      }

      db.run('DELETE FROM cabinet_hardware WHERE id = ?', [id], function (err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Hardware item not found' });
        }
        res.json({ message: 'Hardware item deleted successfully' });
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
