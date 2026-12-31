/**
 * BOM Versioning Sub-module
 * Handles BOM version control, comparison, and history
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../../database/init');
const { checkPermission } = require('../../middleware/auth');
const { auditMiddleware } = require('../../middleware/auditMiddleware');
const logger = require('../../utils/logger');

// Get all versions of a BOM
router.get('/:bomId/versions', auditMiddleware('boms', 'read'), async (req, res) => {
    const bomId = Number(req.params.bomId);
    if (!Number.isFinite(bomId) || bomId <= 0) {
        return res.status(400).json({ error: 'Invalid BOM ID' });
    }

    try {
        const db = await getDatabase();
        db.all(
            `SELECT bv.*, u.username as created_by_name
       FROM bom_versions bv
       LEFT JOIN users u ON bv.created_by = u.id
       WHERE bv.bom_id = ?
       ORDER BY bv.version DESC`,
            [bomId],
            (err, rows) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                res.json(rows || []);
            }
        );
    } catch (e) {
        logger.error('BOM versions list error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get specific version
router.get('/:bomId/versions/:version', auditMiddleware('boms', 'read'), async (req, res) => {
    const bomId = Number(req.params.bomId);
    const version = Number(req.params.version);

    if (!Number.isFinite(bomId) || !Number.isFinite(version)) {
        return res.status(400).json({ error: 'Invalid parameters' });
    }

    try {
        const db = await getDatabase();
        db.get(
            `SELECT bv.*, u.username as created_by_name
       FROM bom_versions bv
       LEFT JOIN users u ON bv.created_by = u.id
       WHERE bv.bom_id = ? AND bv.version = ?`,
            [bomId, version],
            (err, row) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (!row) return res.status(404).json({ error: 'Version not found' });

                // Parse items if stored as JSON
                if (row.items_snapshot) {
                    try {
                        row.items = JSON.parse(row.items_snapshot);
                    } catch (_) {
                        row.items = [];
                    }
                }

                res.json(row);
            }
        );
    } catch (e) {
        logger.error('BOM version get error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Create new version (snapshot current BOM)
router.post('/:bomId/versions', checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = Number(req.params.bomId);
    const { notes, created_by } = req.body || {};

    if (!Number.isFinite(bomId) || bomId <= 0) {
        return res.status(400).json({ error: 'Invalid BOM ID' });
    }

    try {
        const db = await getDatabase();

        // Get current BOM with items
        const bom = await new Promise((resolve, reject) => {
            db.get('SELECT * FROM boms WHERE id = ?', [bomId], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        if (!bom) {
            return res.status(404).json({ error: 'BOM not found' });
        }

        // Get current items
        const items = await new Promise((resolve, reject) => {
            db.all('SELECT * FROM bom_items WHERE bom_id = ?', [bomId], (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });

        // Get next version number
        const lastVersion = await new Promise((resolve, reject) => {
            db.get('SELECT MAX(version) as max_version FROM bom_versions WHERE bom_id = ?', [bomId], (err, row) => {
                if (err) reject(err);
                else resolve(row?.max_version || 0);
            });
        });

        const newVersion = lastVersion + 1;

        // Create version snapshot
        db.run(
            `INSERT INTO bom_versions (bom_id, version, items_snapshot, total_cost, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
            [bomId, newVersion, JSON.stringify(items), bom.total_cost || 0, notes || '', created_by || null],
            function (err) {
                if (err) return res.status(500).json({ error: 'Failed to create version' });
                res.json({
                    id: this.lastID,
                    bom_id: bomId,
                    version: newVersion,
                    items_count: items.length
                });
            }
        );
    } catch (e) {
        logger.error('BOM version create error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Compare two versions
router.get('/:bomId/compare', auditMiddleware('boms', 'read'), async (req, res) => {
    const bomId = Number(req.params.bomId);
    const v1 = Number(req.query.v1);
    const v2 = Number(req.query.v2);

    if (!Number.isFinite(bomId) || !Number.isFinite(v1) || !Number.isFinite(v2)) {
        return res.status(400).json({ error: 'Invalid parameters. Provide bomId, v1, v2' });
    }

    try {
        const db = await getDatabase();

        const [version1, version2] = await Promise.all([
            new Promise((resolve, reject) => {
                db.get('SELECT * FROM bom_versions WHERE bom_id = ? AND version = ?', [bomId, v1], (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                });
            }),
            new Promise((resolve, reject) => {
                db.get('SELECT * FROM bom_versions WHERE bom_id = ? AND version = ?', [bomId, v2], (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                });
            })
        ]);

        if (!version1 || !version2) {
            return res.status(404).json({ error: 'One or both versions not found' });
        }

        // Parse items
        const items1 = JSON.parse(version1.items_snapshot || '[]');
        const items2 = JSON.parse(version2.items_snapshot || '[]');

        // Create maps for comparison
        const map1 = new Map(items1.map(i => [i.material_id, i]));
        const map2 = new Map(items2.map(i => [i.material_id, i]));

        const changes = {
            added: [],
            removed: [],
            modified: [],
            unchanged: []
        };

        // Find additions and modifications
        items2.forEach(item => {
            const oldItem = map1.get(item.material_id);
            if (!oldItem) {
                changes.added.push(item);
            } else if (oldItem.quantity !== item.quantity) {
                changes.modified.push({
                    material_id: item.material_id,
                    old_quantity: oldItem.quantity,
                    new_quantity: item.quantity,
                    difference: item.quantity - oldItem.quantity
                });
            } else {
                changes.unchanged.push(item);
            }
        });

        // Find removals
        items1.forEach(item => {
            if (!map2.has(item.material_id)) {
                changes.removed.push(item);
            }
        });

        res.json({
            bom_id: bomId,
            version1: v1,
            version2: v2,
            cost_change: (version2.total_cost || 0) - (version1.total_cost || 0),
            changes,
            summary: {
                added: changes.added.length,
                removed: changes.removed.length,
                modified: changes.modified.length,
                unchanged: changes.unchanged.length
            }
        });
    } catch (e) {
        logger.error('BOM compare error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Restore a version
router.post('/:bomId/versions/:version/restore', checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = Number(req.params.bomId);
    const version = Number(req.params.version);

    if (!Number.isFinite(bomId) || !Number.isFinite(version)) {
        return res.status(400).json({ error: 'Invalid parameters' });
    }

    try {
        const db = await getDatabase();

        // Get version to restore
        const versionData = await new Promise((resolve, reject) => {
            db.get('SELECT * FROM bom_versions WHERE bom_id = ? AND version = ?', [bomId, version], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });

        if (!versionData) {
            return res.status(404).json({ error: 'Version not found' });
        }

        const items = JSON.parse(versionData.items_snapshot || '[]');

        // Delete current items
        await new Promise((resolve, reject) => {
            db.run('DELETE FROM bom_items WHERE bom_id = ?', [bomId], (err) => {
                if (err) reject(err);
                else resolve();
            });
        });

        // Insert restored items
        const stmt = db.prepare(`
      INSERT INTO bom_items (bom_id, material_id, quantity, unit, unit_cost, line_cost, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

        for (const item of items) {
            stmt.run([
                bomId,
                item.material_id,
                item.quantity,
                item.unit || 'pcs',
                item.unit_cost || 0,
                item.line_cost || 0,
                item.notes || ''
            ]);
        }

        stmt.finalize();

        res.json({
            success: true,
            bom_id: bomId,
            restored_version: version,
            items_restored: items.length
        });
    } catch (e) {
        logger.error('BOM restore error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;

