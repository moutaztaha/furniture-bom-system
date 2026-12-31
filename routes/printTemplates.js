/**
 * Print Templates API Routes
 * Endpoints for BOM PDF generation with customizable templates
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { PRESET_TEMPLATES, getBOMPDFBlob, generateBOMPDF } = require('../services/bomPrintTemplates');

// Get available preset templates
router.get('/presets', (req, res) => {
    const presets = Object.entries(PRESET_TEMPLATES).map(([key, template]) => ({
        id: key,
        name: template.name,
        orientation: template.orientation,
        columns: template.table.columns
    }));
    res.json(presets);
});

// Get specific preset template config
router.get('/presets/:id', (req, res) => {
    const preset = PRESET_TEMPLATES[req.params.id];
    if (!preset) {
        return res.status(404).json({ error: 'Template not found' });
    }
    res.json(preset);
});

// Generate PDF for a BOM
router.post('/generate/:bomId', async (req, res) => {
    try {
        const { bomId } = req.params;
        const templateConfig = req.body.template || {};
        const presetId = req.body.preset;

        // Use preset if specified
        let template = templateConfig;
        if (presetId && PRESET_TEMPLATES[presetId]) {
            template = { ...PRESET_TEMPLATES[presetId], ...templateConfig };
        }

        const db = await getDatabase();

        // Get BOM data
        const bom = await new Promise((resolve, reject) => {
            db.get('SELECT * FROM boms WHERE id = ?', [bomId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        if (!bom) {
            return res.status(404).json({ error: 'BOM not found' });
        }

        // Get BOM items
        const items = await new Promise((resolve, reject) => {
            db.all(`
        SELECT bi.*, m.name as material_name, m.sku, s.name as supplier_name
        FROM bom_items bi
        LEFT JOIN materials m ON bi.material_id = m.id
        LEFT JOIN suppliers s ON m.supplier_id = s.id
        WHERE bi.bom_id = ?
        ORDER BY bi.sequence_order, bi.id
      `, [bomId], (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });

        // Generate PDF
        const doc = generateBOMPDF(bom, items, template);
        const pdfBuffer = doc.output('arraybuffer');

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${bom.name.replace(/[^a-zA-Z0-9]/g, '_')}_BOM.pdf"`);
        res.send(Buffer.from(pdfBuffer));
    } catch (error) {
        console.error('PDF generation error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Save custom template
router.post('/custom', async (req, res) => {
    try {
        const { name, config } = req.body;

        if (!name || !config) {
            return res.status(400).json({ error: 'name and config required' });
        }

        const db = await getDatabase();

        // Ensure table exists
        await new Promise((resolve, reject) => {
            db.run(`
        CREATE TABLE IF NOT EXISTS print_templates (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          config TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `, err => err ? reject(err) : resolve());
        });

        // Insert or update
        await new Promise((resolve, reject) => {
            db.run(
                `INSERT INTO print_templates (name, config, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT (name) DO UPDATE SET config = EXCLUDED.config, updated_at = CURRENT_TIMESTAMP`,
                [name, JSON.stringify(config)],
                function (err) {
                    if (err) reject(err);
                    else resolve({ id: this.lastID });
                }
            );
        });

        res.json({ success: true, name });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get saved custom templates
router.get('/custom', async (req, res) => {
    try {
        const db = await getDatabase();

        // Ensure table exists
        await new Promise((resolve) => {
            db.run(`
        CREATE TABLE IF NOT EXISTS print_templates (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          config TEXT NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `, () => resolve());
        });

        db.all('SELECT * FROM print_templates ORDER BY name', [], (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });

            const templates = (rows || []).map(row => ({
                id: row.id,
                name: row.name,
                config: JSON.parse(row.config),
                createdAt: row.created_at,
                updatedAt: row.updated_at
            }));

            res.json(templates);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete custom template
router.delete('/custom/:id', async (req, res) => {
    try {
        const db = await getDatabase();
        db.run('DELETE FROM print_templates WHERE id = ?', [req.params.id], function (err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ deleted: this.changes > 0 });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;

