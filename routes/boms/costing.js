/**
 * BOM Costing Sub-module
 * Handles BOM cost calculations, rollup, and cost analysis
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../../database/init');
const { checkPermission } = require('../../middleware/auth');
const { auditMiddleware } = require('../../middleware/auditMiddleware');
const logger = require('../../utils/logger');

// Calculate BOM cost
router.get('/:bomId/cost', auditMiddleware('boms', 'read'), async (req, res) => {
    const bomId = Number(req.params.bomId);
    const { include_labor = 'false', include_overhead = 'false' } = req.query;

    if (!Number.isFinite(bomId) || bomId <= 0) {
        return res.status(400).json({ error: 'Invalid BOM ID' });
    }

    try {
        const db = await getDatabase();

        // Get BOM items with material prices
        const items = await new Promise((resolve, reject) => {
            db.all(
                `SELECT bi.*, m.name as material_name, m.price as current_price, m.unit as material_unit
         FROM bom_items bi
         JOIN materials m ON bi.material_id = m.id
         WHERE bi.bom_id = ?`,
                [bomId],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });

        // Calculate costs
        let materialCost = 0;
        const itemCosts = items.map(item => {
            const unitCost = item.unit_cost || item.current_price || 0;
            const lineCost = unitCost * (item.quantity || 0);
            materialCost += lineCost;

            return {
                material_id: item.material_id,
                material_name: item.material_name,
                quantity: item.quantity,
                unit: item.unit || item.material_unit,
                unit_cost: unitCost,
                line_cost: lineCost
            };
        });

        // Labor and overhead (optional)
        let laborCost = 0;
        let overheadCost = 0;

        if (include_labor === 'true') {
            // Estimate labor as 30% of material cost (configurable)
            laborCost = materialCost * 0.30;
        }

        if (include_overhead === 'true') {
            // Estimate overhead as 15% of material cost (configurable)
            overheadCost = materialCost * 0.15;
        }

        const totalCost = materialCost + laborCost + overheadCost;

        res.json({
            bom_id: bomId,
            item_count: items.length,
            items: itemCosts,
            costs: {
                material: Math.round(materialCost * 100) / 100,
                labor: Math.round(laborCost * 100) / 100,
                overhead: Math.round(overheadCost * 100) / 100,
                total: Math.round(totalCost * 100) / 100
            }
        });
    } catch (e) {
        logger.error('BOM cost calculation error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Cost rollup for multi-level BOM
router.get('/:bomId/cost-rollup', auditMiddleware('boms', 'read'), async (req, res) => {
    const bomId = Number(req.params.bomId);

    if (!Number.isFinite(bomId) || bomId <= 0) {
        return res.status(400).json({ error: 'Invalid BOM ID' });
    }

    try {
        const db = await getDatabase();

        // Recursive function to calculate cost including sub-BOMs
        async function calculateRollupCost(id, level = 0, visited = new Set()) {
            if (visited.has(id)) {
                return { cost: 0, error: 'Circular reference detected' };
            }
            visited.add(id);

            // Get direct material costs
            const items = await new Promise((resolve, reject) => {
                db.all(
                    `SELECT bi.*, m.price as current_price
           FROM bom_items bi
           JOIN materials m ON bi.material_id = m.id
           WHERE bi.bom_id = ?`,
                    [id],
                    (err, rows) => {
                        if (err) reject(err);
                        else resolve(rows || []);
                    }
                );
            });

            let directCost = 0;
            items.forEach(item => {
                const unitCost = item.unit_cost || item.current_price || 0;
                directCost += unitCost * (item.quantity || 0);
            });

            // Get sub-BOMs (if any items reference other BOMs)
            const subBoms = await new Promise((resolve, reject) => {
                db.all(
                    `SELECT child_bom_id, quantity FROM bom_children WHERE parent_bom_id = ?`,
                    [id],
                    (err, rows) => {
                        if (err) reject(err);
                        else resolve(rows || []);
                    }
                );
            });

            let subBomCost = 0;
            const subBomDetails = [];

            for (const sub of subBoms) {
                const subResult = await calculateRollupCost(sub.child_bom_id, level + 1, visited);
                const subTotal = subResult.total * (sub.quantity || 1);
                subBomCost += subTotal;
                subBomDetails.push({
                    bom_id: sub.child_bom_id,
                    quantity: sub.quantity,
                    unit_cost: subResult.total,
                    line_cost: subTotal,
                    level: level + 1
                });
            }

            return {
                bom_id: id,
                level,
                direct_cost: directCost,
                sub_bom_cost: subBomCost,
                total: directCost + subBomCost,
                sub_boms: subBomDetails
            };
        }

        const rollup = await calculateRollupCost(bomId);

        res.json({
            bom_id: bomId,
            ...rollup,
            summary: {
                direct_materials: Math.round(rollup.direct_cost * 100) / 100,
                sub_assemblies: Math.round(rollup.sub_bom_cost * 100) / 100,
                total_rolled_up: Math.round(rollup.total * 100) / 100
            }
        });
    } catch (e) {
        logger.error('BOM cost rollup error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Update BOM total cost
router.put('/:bomId/cost', checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = Number(req.params.bomId);

    if (!Number.isFinite(bomId) || bomId <= 0) {
        return res.status(400).json({ error: 'Invalid BOM ID' });
    }

    try {
        const db = await getDatabase();

        // Recalculate from items
        const total = await new Promise((resolve, reject) => {
            db.get(
                `SELECT SUM(COALESCE(bi.line_cost, bi.quantity * COALESCE(bi.unit_cost, m.price, 0))) as total
         FROM bom_items bi
         LEFT JOIN materials m ON bi.material_id = m.id
         WHERE bi.bom_id = ?`,
                [bomId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row?.total || 0);
                }
            );
        });

        // Update BOM
        await new Promise((resolve, reject) => {
            db.run(
                'UPDATE boms SET total_cost = ?, updated_at = datetime("now") WHERE id = ?',
                [total, bomId],
                (err) => {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });

        res.json({
            bom_id: bomId,
            total_cost: Math.round(total * 100) / 100,
            updated: true
        });
    } catch (e) {
        logger.error('BOM cost update error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Cost breakdown by category
router.get('/:bomId/cost-breakdown', auditMiddleware('boms', 'read'), async (req, res) => {
    const bomId = Number(req.params.bomId);

    if (!Number.isFinite(bomId) || bomId <= 0) {
        return res.status(400).json({ error: 'Invalid BOM ID' });
    }

    try {
        const db = await getDatabase();

        const breakdown = await new Promise((resolve, reject) => {
            db.all(
                `SELECT 
           c.name as category,
           COUNT(bi.id) as item_count,
           SUM(COALESCE(bi.line_cost, bi.quantity * COALESCE(bi.unit_cost, m.price, 0))) as category_cost
         FROM bom_items bi
         JOIN materials m ON bi.material_id = m.id
         LEFT JOIN categories c ON m.category_id = c.id
         WHERE bi.bom_id = ?
         GROUP BY c.id, c.name
         ORDER BY category_cost DESC`,
                [bomId],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });

        const total = breakdown.reduce((sum, row) => sum + (row.category_cost || 0), 0);

        res.json({
            bom_id: bomId,
            total_cost: Math.round(total * 100) / 100,
            breakdown: breakdown.map(row => ({
                category: row.category || 'Uncategorized',
                item_count: row.item_count,
                cost: Math.round((row.category_cost || 0) * 100) / 100,
                percentage: total > 0 ? Math.round((row.category_cost / total) * 10000) / 100 : 0
            }))
        });
    } catch (e) {
        logger.error('BOM cost breakdown error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;

