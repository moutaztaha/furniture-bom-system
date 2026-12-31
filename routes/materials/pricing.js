/**
 * Materials Pricing Sub-module
 * Handles price history, supplier pricing, and price updates
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../../database/init');
const { checkPermission } = require('../../middleware/auth');
const { auditMiddleware } = require('../../middleware/auditMiddleware');
const logger = require('../../utils/logger');

// Get price history for a material
router.get('/:materialId/price-history', auditMiddleware('materials', 'read'), async (req, res) => {
    const materialId = Number(req.params.materialId);
    const { limit = 50, from, to } = req.query;

    if (!Number.isFinite(materialId) || materialId <= 0) {
        return res.status(400).json({ error: 'Invalid material ID' });
    }

    try {
        const db = await getDatabase();

        let sql = `SELECT * FROM material_price_history WHERE material_id = ?`;
        const params = [materialId];

        if (from) {
            sql += ` AND effective_date >= ?`;
            params.push(from);
        }
        if (to) {
            sql += ` AND effective_date <= ?`;
            params.push(to);
        }

        sql += ` ORDER BY effective_date DESC LIMIT ?`;
        params.push(Math.min(200, Number(limit)));

        db.all(sql, params, (err, rows) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('Price history error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Add price history entry
router.post('/:materialId/price-history', checkPermission('materials', 'update'), auditMiddleware('materials', 'update'), async (req, res) => {
    const materialId = Number(req.params.materialId);
    const { price, effective_date, notes } = req.body || {};

    if (!Number.isFinite(materialId) || materialId <= 0) {
        return res.status(400).json({ error: 'Invalid material ID' });
    }

    if (!price || !Number.isFinite(Number(price)) || Number(price) < 0) {
        return res.status(400).json({ error: 'Valid price required' });
    }

    try {
        const db = await getDatabase();

        // Get current price for comparison
        const current = await new Promise((resolve, reject) => {
            db.get('SELECT price FROM materials WHERE id = ?', [materialId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        if (!current) {
            return res.status(404).json({ error: 'Material not found' });
        }

        const priceChange = Number(price) - (current.price || 0);
        const changePercent = current.price > 0 ? (priceChange / current.price) * 100 : 0;

        // Insert history record
        db.run(
            `INSERT INTO material_price_history (material_id, old_price, new_price, price_change, change_percent, effective_date, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
            [materialId, current.price || 0, Number(price), priceChange, changePercent, effective_date || new Date().toISOString().split('T')[0], notes || ''],
            function (err) {
                if (err) return res.status(500).json({ error: 'Failed to record price history' });

                // Update material price
                db.run(
                    'UPDATE materials SET price = ?, updated_at = datetime("now") WHERE id = ?',
                    [Number(price), materialId],
                    (updateErr) => {
                        if (updateErr) return res.status(500).json({ error: 'Failed to update material price' });

                        res.json({
                            id: this.lastID,
                            material_id: materialId,
                            old_price: current.price,
                            new_price: Number(price),
                            change: priceChange,
                            change_percent: Math.round(changePercent * 100) / 100
                        });
                    }
                );
            }
        );
    } catch (e) {
        logger.error('Price update error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get supplier prices for a material
router.get('/:materialId/supplier-prices', auditMiddleware('materials', 'read'), async (req, res) => {
    const materialId = Number(req.params.materialId);

    if (!Number.isFinite(materialId) || materialId <= 0) {
        return res.status(400).json({ error: 'Invalid material ID' });
    }

    try {
        const db = await getDatabase();

        db.all(
            `SELECT sp.*, s.name as supplier_name, s.lead_time_days
       FROM supplier_prices sp
       JOIN suppliers s ON sp.supplier_id = s.id
       WHERE sp.material_id = ?
       ORDER BY sp.price ASC`,
            [materialId],
            (err, rows) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                res.json(rows || []);
            }
        );
    } catch (e) {
        logger.error('Supplier prices error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Add/update supplier price
router.post('/:materialId/supplier-prices', checkPermission('materials', 'update'), auditMiddleware('materials', 'update'), async (req, res) => {
    const materialId = Number(req.params.materialId);
    const { supplier_id, price, min_quantity = 1, lead_time_days, notes } = req.body || {};

    if (!Number.isFinite(materialId) || materialId <= 0) {
        return res.status(400).json({ error: 'Invalid material ID' });
    }

    if (!supplier_id || !Number.isFinite(Number(supplier_id))) {
        return res.status(400).json({ error: 'Valid supplier_id required' });
    }

    if (!price || !Number.isFinite(Number(price)) || Number(price) < 0) {
        return res.status(400).json({ error: 'Valid price required' });
    }

    try {
        const db = await getDatabase();

        // Upsert supplier price
        db.run(
            `INSERT INTO supplier_prices (material_id, supplier_id, price, min_quantity, lead_time_days, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(material_id, supplier_id) DO UPDATE SET
         price = excluded.price,
         min_quantity = excluded.min_quantity,
         lead_time_days = excluded.lead_time_days,
         notes = excluded.notes,
         updated_at = CURRENT_TIMESTAMP`,
            [materialId, Number(supplier_id), Number(price), min_quantity, lead_time_days || null, notes || ''],
            function (err) {
                if (err) return res.status(500).json({ error: 'Failed to save supplier price' });
                res.json({
                    id: this.lastID,
                    material_id: materialId,
                    supplier_id: Number(supplier_id),
                    price: Number(price)
                });
            }
        );
    } catch (e) {
        logger.error('Supplier price save error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get best price across suppliers
router.get('/:materialId/best-price', auditMiddleware('materials', 'read'), async (req, res) => {
    const materialId = Number(req.params.materialId);
    const { quantity = 1 } = req.query;

    if (!Number.isFinite(materialId) || materialId <= 0) {
        return res.status(400).json({ error: 'Invalid material ID' });
    }

    try {
        const db = await getDatabase();

        db.get(
            `SELECT sp.*, s.name as supplier_name, s.lead_time_days as supplier_lead_time
       FROM supplier_prices sp
       JOIN suppliers s ON sp.supplier_id = s.id
       WHERE sp.material_id = ? AND sp.min_quantity <= ?
       ORDER BY sp.price ASC
       LIMIT 1`,
            [materialId, Number(quantity)],
            (err, row) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (!row) return res.status(404).json({ error: 'No supplier pricing found' });
                res.json({
                    material_id: materialId,
                    requested_quantity: Number(quantity),
                    best_supplier: row.supplier_name,
                    best_price: row.price,
                    min_quantity: row.min_quantity,
                    lead_time_days: row.lead_time_days || row.supplier_lead_time
                });
            }
        );
    } catch (e) {
        logger.error('Best price error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Bulk price update
router.post('/bulk-price-update', checkPermission('materials', 'update'), auditMiddleware('materials', 'update'), async (req, res) => {
    const { updates } = req.body || {};

    if (!updates || !Array.isArray(updates) || updates.length === 0) {
        return res.status(400).json({ error: 'updates array required' });
    }

    try {
        const db = await getDatabase();
        const results = { updated: 0, failed: 0, errors: [] };

        for (const update of updates) {
            if (!update.material_id || !update.price) {
                results.failed++;
                results.errors.push({ material_id: update.material_id, error: 'Missing material_id or price' });
                continue;
            }

            try {
                await new Promise((resolve, reject) => {
                    db.run(
                        'UPDATE materials SET price = ?, updated_at = datetime("now") WHERE id = ?',
                        [Number(update.price), Number(update.material_id)],
                        function (err) {
                            if (err) reject(err);
                            else if (this.changes === 0) reject(new Error('Material not found'));
                            else resolve();
                        }
                    );
                });
                results.updated++;
            } catch (e) {
                results.failed++;
                results.errors.push({ material_id: update.material_id, error: e.message });
            }
        }

        res.json(results);
    } catch (e) {
        logger.error('Bulk price update error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;

