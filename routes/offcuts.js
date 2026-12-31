/**
 * Offcuts & Defect Zones Routes
 * API endpoints for managing remnant materials and defect tracking
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');

// ==================== OFFCUTS/REMNANTS ====================

// List all offcuts with optional filters
router.get('/offcuts', async (req, res) => {
    try {
        const db = await getDatabase();
        const { material_id, is_available, min_width, min_height } = req.query;

        let query = `
      SELECT o.*, m.name as material_name 
      FROM offcuts o 
      LEFT JOIN materials m ON o.material_id = m.id 
      WHERE 1=1
    `;
        const params = [];

        if (material_id) {
            query += ' AND o.material_id = ?';
            params.push(material_id);
        }
        if (is_available !== undefined) {
            query += ' AND o.is_available = ?';
            params.push(is_available === 'true' ? 1 : 0);
        }
        if (min_width) {
            query += ' AND o.width_mm >= ?';
            params.push(Number(min_width));
        }
        if (min_height) {
            query += ' AND o.height_mm >= ?';
            params.push(Number(min_height));
        }

        query += ' ORDER BY o.created_at DESC';

        db.all(query, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get available offcuts for a specific material (for nesting)
router.get('/offcuts/available/:materialId', async (req, res) => {
    try {
        const db = await getDatabase();
        const { materialId } = req.params;
        const { min_area } = req.query;

        let query = `
      SELECT * FROM offcuts 
      WHERE material_id = ? AND is_available = 1 AND quality != 'unusable'
    `;
        const params = [materialId];

        if (min_area) {
            query += ' AND (width_mm * height_mm) >= ?';
            params.push(Number(min_area));
        }

        query += ' ORDER BY (width_mm * height_mm) DESC'; // Largest first

        db.all(query, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create an offcut (from nesting result or manual entry)
router.post('/offcuts', async (req, res) => {
    try {
        const db = await getDatabase();
        const {
            material_id,
            width_mm,
            height_mm,
            location,
            source_job_id,
            source_sheet_index,
            quality = 'good',
            notes
        } = req.body;

        if (!material_id || !width_mm || !height_mm) {
            return res.status(400).json({ error: 'material_id, width_mm, and height_mm are required' });
        }

        // Don't save offcuts smaller than minimum usable size
        const MIN_USABLE_AREA = 50 * 50; // 50mm x 50mm minimum
        if (width_mm * height_mm < MIN_USABLE_AREA) {
            return res.json({ message: 'Offcut too small to save', skipped: true });
        }

        db.run(
            `INSERT INTO offcuts (material_id, width_mm, height_mm, location, source_job_id, source_sheet_index, quality, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [material_id, width_mm, height_mm, location, source_job_id, source_sheet_index, quality, notes],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: err.message });
                res.json({ id: this.lastID, message: 'Offcut saved successfully' });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Bulk create offcuts (from nesting job)
router.post('/offcuts/bulk', async (req, res) => {
    try {
        const db = await getDatabase();
        const { offcuts, source_job_id } = req.body;

        if (!offcuts || !Array.isArray(offcuts)) {
            return res.status(400).json({ error: 'offcuts array required' });
        }

        const MIN_USABLE_AREA = 50 * 50;
        const validOffcuts = offcuts.filter(o => o.width_mm * o.height_mm >= MIN_USABLE_AREA);

        if (validOffcuts.length === 0) {
            return res.json({ message: 'No offcuts large enough to save', count: 0 });
        }

        const stmt = db.prepare(
            `INSERT INTO offcuts (material_id, width_mm, height_mm, location, source_job_id, source_sheet_index, quality, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        );

        let insertedCount = 0;
        for (const o of validOffcuts) {
            stmt.run([
                o.material_id,
                o.width_mm,
                o.height_mm,
                o.location || null,
                source_job_id || null,
                o.source_sheet_index || null,
                o.quality || 'good',
                o.notes || null
            ], (err) => {
                if (!err) insertedCount++;
            });
        }

        stmt.finalize(() => {
            db.close();
            res.json({ message: `${insertedCount} offcuts saved`, count: insertedCount });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Mark offcut as used
router.put('/offcuts/:id/use', async (req, res) => {
    try {
        const db = await getDatabase();

        db.run(
            `UPDATE offcuts SET is_available = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [req.params.id],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: err.message });
                if (this.changes === 0) return res.status(404).json({ error: 'Offcut not found' });
                res.json({ message: 'Offcut marked as used' });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete offcut
router.delete('/offcuts/:id', async (req, res) => {
    try {
        const db = await getDatabase();

        db.run('DELETE FROM offcuts WHERE id = ?', [req.params.id], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            if (this.changes === 0) return res.status(404).json({ error: 'Offcut not found' });
            res.json({ message: 'Offcut deleted' });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ==================== DEFECT ZONES ====================

// List all defect zones
router.get('/defects', async (req, res) => {
    try {
        const db = await getDatabase();
        const { material_id, is_active } = req.query;

        let query = `
      SELECT d.*, m.name as material_name 
      FROM defect_zones d 
      LEFT JOIN materials m ON d.material_id = m.id 
      WHERE 1=1
    `;
        const params = [];

        if (material_id) {
            query += ' AND d.material_id = ?';
            params.push(material_id);
        }
        if (is_active !== undefined) {
            query += ' AND d.is_active = ?';
            params.push(is_active === 'true' ? 1 : 0);
        }

        query += ' ORDER BY d.created_at DESC';

        db.all(query, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create defect zone
router.post('/defects', async (req, res) => {
    try {
        const db = await getDatabase();
        const {
            sheet_type,
            material_id,
            x_mm,
            y_mm,
            width_mm,
            height_mm,
            defect_type = 'damage',
            severity = 'minor',
            notes
        } = req.body;

        if (!sheet_type || x_mm === undefined || y_mm === undefined || !width_mm || !height_mm) {
            return res.status(400).json({ error: 'sheet_type, x_mm, y_mm, width_mm, height_mm are required' });
        }

        db.run(
            `INSERT INTO defect_zones (sheet_type, material_id, x_mm, y_mm, width_mm, height_mm, defect_type, severity, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [sheet_type, material_id, x_mm, y_mm, width_mm, height_mm, defect_type, severity, notes],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: err.message });
                res.json({ id: this.lastID, message: 'Defect zone created' });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Deactivate defect zone (instead of delete for history)
router.put('/defects/:id/deactivate', async (req, res) => {
    try {
        const db = await getDatabase();

        db.run(
            `UPDATE defect_zones SET is_active = 0 WHERE id = ?`,
            [req.params.id],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: err.message });
                if (this.changes === 0) return res.status(404).json({ error: 'Defect zone not found' });
                res.json({ message: 'Defect zone deactivated' });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete defect zone
router.delete('/defects/:id', async (req, res) => {
    try {
        const db = await getDatabase();

        db.run('DELETE FROM defect_zones WHERE id = ?', [req.params.id], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            if (this.changes === 0) return res.status(404).json({ error: 'Defect zone not found' });
            res.json({ message: 'Defect zone deleted' });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;

