const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { logger } = require('../utils/logger');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { inventoryCache, invalidateCacheMiddleware } = require('../middleware/cache');
const { authenticateToken, checkPermission } = require('./auth');
const { createJournalEntry, getAccountCode } = require('../utils/journalEntryHelper');

// Get all inventory items with current stock levels
router.get('/', inventoryCache, auditMiddleware('inventory', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        // Simplified query
        const query = `
            SELECT i.material_id, i.quantity, i.location, i.current_stock, 
                   i.minimum_stock, i.reorder_point,
                   m.name as material_name, m.consumption_unit as unit
            FROM inventory i
            JOIN materials m ON i.material_id = m.id
            ORDER BY m.name
        `;

        db.all(query, [], (err, rows) => {
            db.close();
            if (err) {
                logger.error('Error fetching inventory:', err.message);
                return res.json([]);
            }
            res.json(rows || []);
        });
    } catch (error) {
        logger.error('Inventory error:', error.message);
        res.json([]);
    }
});

// Get inventory for specific material
router.get('/material/:materialId', auditMiddleware('inventory', 'read'), async (req, res) => {
    const db = await getDatabase();
    const { materialId } = req.params;

    const query = `
        SELECT i.*, m.name as material_name, m.consumption_unit as unit,
               CASE 
                   WHEN i.current_stock <= i.reorder_point THEN 'LOW'
                   WHEN i.current_stock <= i.minimum_stock THEN 'CRITICAL'
                   ELSE 'NORMAL'
               END as stock_status
        FROM inventory i
        JOIN materials m ON i.material_id = m.id
        WHERE i.material_id = ?
    `;

    db.get(query, [materialId], (err, row) => {
        if (err) {
            logger.error('Error fetching material inventory:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to fetch material inventory' });
        }
        if (!row) {
            db.close();
            return res.status(404).json({ error: 'Inventory record not found' });
        }
        res.json(row);
        db.close();
    });
});

// Update inventory levels
router.put('/material/:materialId', authenticateToken, checkPermission('inventory', 'update'), invalidateCacheMiddleware(['inventory']), auditMiddleware('inventory', 'update'), async (req, res) => {
    const db = await getDatabase();
    const { materialId } = req.params;
    const { current_stock, minimum_stock, reorder_point, maximum_stock, location } = req.body;

    const query = `
        UPDATE inventory SET
            current_stock = ?, minimum_stock = ?, reorder_point = ?,
            maximum_stock = ?, location = ?, updated_at = CURRENT_TIMESTAMP
        WHERE material_id = ?
    `;

    db.run(query, [current_stock, minimum_stock, reorder_point, maximum_stock, location, materialId],
        function (err) {
            if (err) {
                logger.error('Error updating inventory:', err);
                return res.status(500).json({ error: 'Failed to update inventory' });
            }

            if (this.changes === 0) {
                return res.status(404).json({ error: 'Inventory record not found' });
            }

            // Check if reorder alert is needed
            if (current_stock <= reorder_point) {
                createReorderAlert(materialId, current_stock, reorder_point);
            }

            res.json({ message: 'Inventory updated successfully' });
        });
});

// Record inventory movement
router.post('/movements', authenticateToken, checkPermission('inventory_movements', 'create'), invalidateCacheMiddleware(['inventory']), auditMiddleware('inventory_movements', 'create'), async (req, res) => {
    const db = await getDatabase();
    const { material_id, movement_type, quantity, reference_id, reference_type, notes } = req.body;

    // Basic required fields check
    if (material_id == null || !movement_type || quantity == null) {
        return res.status(400).json({ error: 'Material ID, movement type, and quantity are required' });
    }

    // Validate movement_type and quantity
    const type = String(movement_type).toUpperCase();
    const qtyNum = Number(quantity);
    if (!['IN', 'OUT'].includes(type)) {
        return res.status(400).json({ error: 'movement_type must be IN or OUT' });
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        return res.status(400).json({ error: 'quantity must be a positive number' });
    }
    const quantityAbs = Math.abs(qtyNum);

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        // Insert movement record
        const movementQuery = `
            INSERT INTO inventory_movements (
                material_id, movement_type, quantity, reference_id, reference_type, notes, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `;

        db.run(movementQuery, [material_id, type, quantityAbs, reference_id, reference_type, notes, (req.user && req.user.id) || null], function (err) {
            if (err) {
                db.run('ROLLBACK');
                logger.error('Error recording inventory movement:', err);
                return res.status(500).json({ error: 'Failed to record inventory movement' });
            }

            const movementId = this.lastID;

            // Update current stock
            const stockUpdateQuery = `
                UPDATE inventory SET 
                    current_stock = current_stock + ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE material_id = ?
            `;

            const stockChange = type === 'IN' ? quantityAbs : -quantityAbs;

            db.run(stockUpdateQuery, [stockChange, material_id], function (err) {
                if (err) {
                    db.run('ROLLBACK');
                    logger.error('Error updating stock levels:', err);
                    return res.status(500).json({ error: 'Failed to update stock levels' });
                }

                // Get updated stock level to check for alerts
                db.get('SELECT current_stock, reorder_point FROM inventory WHERE material_id = ?', [material_id], (err, row) => {
                    if (err) {
                        db.run('ROLLBACK');
                        logger.error('Error checking stock levels:', err);
                        return res.status(500).json({ error: 'Failed to check stock levels' });
                    }

                    db.run('COMMIT');

                    // Auto-generate JE for goods receipt (IN) or stock out
                    if (quantityAbs > 0) {
                        const unitCostEst = row && row.current_stock > 0 ? 1 : 0; // cost handled by movement total
                        (async () => {
                            try {
                                const db2 = await getDatabase();
                                const matRow = await new Promise((r2, j2) => {
                                    db2.get('SELECT current_cost FROM materials WHERE id = ?', [material_id], (e2, mr) => e2 ? j2(e2) : r2(mr));
                                });
                                const matCost = (Number(matRow?.current_cost) || 0) * quantityAbs;
                                if (matCost > 0) {
                                    if (type === 'IN' && (reference_type === 'PURCHASE' || reference_type === 'GRN' || reference_type === 'GOODS_RECEIPT')) {
                                        const invAcct = await getAccountCode(db2, 'INVENTORY_RAW_MATERIALS');
                                        const grirAcct = await getAccountCode(db2, 'GR_IR_CLEARING');
                                        await createJournalEntry(db2, {
                                            reference: `GR-${reference_id || movementId}`,
                                            description: `Goods Receipt - Material ${material_id}${reference_id ? ' Ref: ' + reference_id : ''}`,
                                            lines: [
                                                { account_code: invAcct, debit: matCost, credit: 0, description: `Inventory In - ${reference_id || ''}` },
                                                { account_code: grirAcct, debit: 0, credit: matCost, description: `GR/IR Clearing - ${reference_id || ''}` }
                                            ]
                                        });
                                    }
                                }
                                db2.close();
                            } catch (jeErr) {
                                logger.error('Auto-JE for inventory movement failed:', jeErr);
                            }
                        })();
                    }

                    // Check if reorder alert is needed
                    if (row && row.current_stock <= row.reorder_point) {
                        createReorderAlert(material_id, row.current_stock, row.reorder_point);
                    }

                    res.status(201).json({
                        id: movementId,
                        message: 'Inventory movement recorded successfully',
                        new_stock_level: row ? row.current_stock : null
                    });
                });
            });
        });
    });
});

// Get inventory movements history
router.get('/movements', auditMiddleware('inventory_movements', 'read'), async (req, res) => {
    const db = await getDatabase();
    const { material_id, limit = 100, offset = 0 } = req.query;

    let query = `
        SELECT im.*, m.name as material_name, m.consumption_unit as unit
        FROM inventory_movements im
        JOIN materials m ON im.material_id = m.id
    `;

    const params = [];

    if (material_id) {
        query += ' WHERE im.material_id = ?';
        params.push(material_id);
    }

    query += ' ORDER BY im.movement_date DESC LIMIT ? OFFSET ?';
    params.push(parseInt(limit), parseInt(offset));

    db.all(query, params, (err, rows) => {
        if (err) {
            logger.error('Error fetching inventory movements:', err);
            return res.status(500).json({ error: 'Failed to fetch inventory movements' });
        }
        res.json(rows);
    });
});

// Get reorder alerts
router.get('/alerts', auditMiddleware('reorder_alerts', 'read'), async (req, res) => {
    const db = await getDatabase();
    const { status = 'ACTIVE' } = req.query;

    const query = `
        SELECT ra.*, m.name as material_name, m.consumption_unit as unit, i.current_stock, i.reorder_point
        FROM reorder_alerts ra
        JOIN materials m ON ra.material_id = m.id
        LEFT JOIN inventory i ON ra.material_id = i.material_id
        WHERE ra.status = ?
        ORDER BY ra.created_at DESC
    `;

    db.all(query, [status], (err, rows) => {
        if (err) {
            logger.error('Error fetching reorder alerts:', err);
            return res.status(500).json({ error: 'Failed to fetch reorder alerts' });
        }
        res.json(rows);
    });
});

// Update reorder alert status
router.put('/alerts/:id', auditMiddleware('reorder_alerts', 'update'), async (req, res) => {
    const db = await getDatabase();
    const { id } = req.params;
    const { status, notes } = req.body;

    const query = `
        UPDATE reorder_alerts SET
            status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;

    db.run(query, [status, notes, id], function (err) {
        if (err) {
            logger.error('Error updating reorder alert:', err);
            return res.status(500).json({ error: 'Failed to update reorder alert' });
        }

        if (this.changes === 0) {
            return res.status(404).json({ error: 'Reorder alert not found' });
        }

        res.json({ message: 'Reorder alert updated successfully' });
    });
});

// Get inventory dashboard data
router.get('/dashboard', auditMiddleware('inventory', 'read'), async (req, res) => {
    const db = await getDatabase();
    const queries = {
        // Count only inventory records that have a valid material
        totalMaterials: 'SELECT COUNT(*) as count FROM inventory i JOIN materials m ON i.material_id = m.id',
        lowStockItems: 'SELECT COUNT(*) as count FROM inventory i JOIN materials m ON i.material_id = m.id WHERE i.current_stock <= i.reorder_point',
        criticalStockItems: 'SELECT COUNT(*) as count FROM inventory i JOIN materials m ON i.material_id = m.id WHERE i.current_stock <= i.minimum_stock',
        activeAlerts: 'SELECT COUNT(*) as count FROM reorder_alerts WHERE status = "ACTIVE"',
        totalValue: `
            SELECT SUM(i.current_stock * COALESCE(mph.cost, 0)) as total_value
            FROM inventory i
            JOIN materials m ON i.material_id = m.id
            LEFT JOIN (
                SELECT material_id, cost,
                       ROW_NUMBER() OVER (PARTITION BY material_id ORDER BY effective_date DESC) as rn
                FROM material_price_history
            ) mph ON i.material_id = mph.material_id AND mph.rn = 1
        `,
        recentMovements: `
            SELECT im.*, m.name as material_name
            FROM inventory_movements im
            JOIN materials m ON im.material_id = m.id
            ORDER BY im.movement_date DESC
            LIMIT 10
        `
    };

    const results = {};
    let completed = 0;
    const total = Object.keys(queries).length;

    Object.entries(queries).forEach(([key, query]) => {
        db.all(query, [], (err, rows) => {
            if (err) {
                logger.error(`Error fetching ${key}:`, err);
                results[key] = null;
            } else {
                results[key] = key === 'recentMovements' ? rows : rows[0];
            }

            completed++;
            if (completed === total) {
                res.json(results);
            }
        });
    });
});

// Helper function to create reorder alerts
async function createReorderAlert(materialId, currentStock, reorderPoint) {
    try {
        const db = await getDatabase();
        const alertType = currentStock <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK';

        // Check if there's already an active alert for this material
        db.get('SELECT id FROM reorder_alerts WHERE material_id = ? AND status = "ACTIVE"',
            [materialId], (err, existingAlert) => {
                if (err) {
                    logger.error('Error checking existing alerts:', err);
                    db.close();
                    return;
                }

                if (!existingAlert) {
                    const query = `
                    INSERT INTO reorder_alerts (material_id, alert_type, current_stock, threshold_value)
                    VALUES (?, ?, ?, ?)
                `;

                    db.run(query, [materialId, alertType, currentStock, reorderPoint], (err) => {
                        if (err) {
                            logger.error('Error creating reorder alert:', err);
                        } else {
                            logger.info(`Reorder alert created for material ${materialId}: ${alertType}`);
                        }
                        db.close();
                    });
                } else {
                    db.close();
                }
            });
    } catch (error) {
        logger.error('Error in createReorderAlert:', error);
    }
}

// Create inventory record for a material (if not exists)
router.post('/material/:materialId', authenticateToken, checkPermission('inventory', 'create'), invalidateCacheMiddleware(['inventory']), auditMiddleware('inventory', 'create'), async (req, res) => {
    const db = await getDatabase();
    const { materialId } = req.params;
    const {
        current_stock = 0,
        reserved_stock = 0,
        minimum_stock = 0,
        maximum_stock = null,
        reorder_point = 0,
        reorder_quantity = null,
        location = null,
        bin_location = null,
        unit_cost = null
    } = req.body || {};

    // Check if inventory record already exists
    db.get('SELECT material_id FROM inventory WHERE material_id = ?', [materialId], (err, row) => {
        if (err) {
            logger.error('Error checking existing inventory record:', err);
            return res.status(500).json({ error: 'Failed to check inventory record' });
        }
        if (row) {
            return res.status(409).json({ error: 'Inventory record already exists for this material' });
        }

        const insertQuery = `
            INSERT INTO inventory (
                material_id, current_stock, reserved_stock, minimum_stock, maximum_stock,
                reorder_point, reorder_quantity, location, bin_location, unit_cost,
                last_counted_date, last_movement_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
        `;

        db.run(
            insertQuery,
            [
                materialId,
                current_stock,
                reserved_stock,
                minimum_stock,
                maximum_stock,
                reorder_point,
                reorder_quantity,
                location,
                bin_location,
                unit_cost
            ],
            function (insertErr) {
                if (insertErr) {
                    logger.error('Error creating inventory record:', insertErr);
                    return res.status(500).json({ error: 'Failed to create inventory record' });
                }
                return res.status(201).json({
                    message: 'Inventory record created',
                    material_id: Number(materialId)
                });
            }
        );
    });
});
// Production deduction - auto-deduct BOM materials from inventory
router.post('/production-deduction', authenticateToken, checkPermission('inventory', 'update'), invalidateCacheMiddleware(['inventory']), auditMiddleware('inventory', 'update'), async (req, res) => {
    const { bom_model_id, quantity = 1, work_order_id, notes } = req.body || {};
    if (!bom_model_id) return res.status(400).json({ error: 'bom_model_id required' });
    const qty = Number(quantity) || 1;
    try {
        const db = await getDatabase();
        // Get BOM items with material conversion factors
        const bomItems = await new Promise((resolve, reject) => {
            db.all(
                `SELECT bi.material_id, bi.quantity as bom_qty, bi.unit as bom_unit,
                        m.name as material_name, m.bom_to_stock, m.stock_unit
                 FROM bom_items bi
                 JOIN materials m ON bi.material_id = m.id
                 WHERE bi.bom_model_id = ? AND bi.is_optional = 0`,
                [bom_model_id], (err, rows) => {
                    if (err) reject(err); else resolve(rows || []);
                }
            );
        });
        if (!bomItems.length) { db.close(); return res.status(404).json({ error: 'No BOM items found' }); }

        const deductions = [];
        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN TRANSACTION');
                let hasError = false;
                let remaining = bomItems.length;

                for (const item of bomItems) {
                    const bomToStock = Number(item.bom_to_stock) > 0 ? Number(item.bom_to_stock) : 1;
                    const stockDeduction = item.bom_qty * qty * bomToStock;
                    const refId = work_order_id ? `WO-${work_order_id}` : `PROD-${bom_model_id}`;

                    // Record movement
                    db.run(
                        `INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_id, reference_type, notes)
                         VALUES (?, 'OUT', ?, ?, 'PRODUCTION', ?)`,
                        [item.material_id, stockDeduction, refId, notes || `Production deduction for BOM ${bom_model_id}`],
                        function (err) {
                            if (err) { hasError = true; }
                            // Update stock
                            db.run(
                                `UPDATE inventory SET current_stock = current_stock - ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
                                [stockDeduction, item.material_id],
                                function (err2) {
                                    if (err2) hasError = true;
                                    deductions.push({ material_id: item.material_id, material_name: item.material_name, qty_deducted: stockDeduction });
                                    remaining--;
                                    if (remaining === 0) {
                                        if (hasError) { db.run('ROLLBACK'); reject(new Error('Deduction failed')); }
                                        else { db.run('COMMIT'); resolve(); }
                                    }
                                }
                            );
                        }
                    );
                }
            });
        });

        db.close();
        res.json({ message: 'Production deduction completed', deductions });
    } catch (e) {
        logger.error('Production deduction error:', e);
        res.status(500).json({ error: e.message || 'Production deduction failed' });
    }
});

// I3: Cycle counting
router.get('/cycle-counts', auditMiddleware('inventory', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        const { status } = req.query || {};
        let sql = `SELECT cc.*, m.name as material_name FROM inventory_cycle_counts cc LEFT JOIN materials m ON cc.material_id = m.id`;
        const params = [];
        if (status) { sql += ` WHERE cc.status = ?`; params.push(status); }
        sql += ` ORDER BY cc.counted_at DESC`;
        db.all(sql, params, (err, rows) => { db.close(); if (err) return res.status(500).json({ error: 'DB error' }); res.json(rows || []); });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/cycle-counts', authenticateToken, checkPermission('inventory', 'update'), auditMiddleware('inventory', 'update'), async (req, res) => {
    const { material_id, counted_qty, bin_id, notes } = req.body || {};
    if (!material_id || counted_qty === undefined) return res.status(400).json({ error: 'material_id and counted_qty required' });
    try {
        const db = await getDatabase();
        const inv = await new Promise((resolve, reject) => {
            db.get(`SELECT current_stock FROM inventory WHERE material_id = ?`, [material_id], (err, row) => {
                if (err) reject(err); else resolve(row);
            });
        });
        const systemQty = inv ? Number(inv.current_stock) : 0;
        const variance = Number(counted_qty) - systemQty;
        db.run(
            `INSERT INTO inventory_cycle_counts (material_id, bin_id, system_qty, counted_qty, variance, counted_by, notes, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
            [material_id, bin_id || null, systemQty, counted_qty, variance, (req.user && req.user.id) || null, notes || null],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: 'Failed to record count' });
                res.json({ id: this.lastID, system_qty: systemQty, counted_qty, variance });
            }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// I3: Apply cycle count adjustment
router.post('/cycle-counts/:id/apply', authenticateToken, checkPermission('inventory', 'update'), invalidateCacheMiddleware(['inventory']), auditMiddleware('inventory', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const cc = await new Promise((resolve, reject) => {
            db.get(`SELECT * FROM inventory_cycle_counts WHERE id = ?`, [id], (err, row) => {
                if (err) reject(err); else resolve(row);
            });
        });
        if (!cc) { db.close(); return res.status(404).json({ error: 'Count not found' }); }
        if (cc.adjustment_applied) { db.close(); return res.status(400).json({ error: 'Already applied' }); }
        db.serialize(() => {
            db.run('BEGIN');
            db.run(`UPDATE inventory SET current_stock = ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`, [cc.counted_qty, cc.material_id]);
            db.run(`INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_type, notes) VALUES (?, ?, ?, 'CYCLE_COUNT', 'Cycle count adjustment')`,
                [cc.material_id, cc.variance >= 0 ? 'IN' : 'OUT', Math.abs(cc.variance)]);
            db.run(`UPDATE inventory_cycle_counts SET status = 'APPLIED', adjustment_applied = 1 WHERE id = ?`, [id], function (err) {
                if (err) { db.run('ROLLBACK'); db.close(); return res.status(500).json({ error: 'Failed to apply' }); }
                db.run('COMMIT');

                // Auto-generate JE for cycle count adjustment
                if (cc.variance !== 0) {
                    (async () => {
                        try {
                            const db2 = await getDatabase();
                            const matRow = await new Promise((r2, j2) => {
                                db2.get('SELECT current_cost FROM materials WHERE id = ?', [cc.material_id], (e2, mr) => e2 ? j2(e2) : r2(mr));
                            });
                            const adjCost = Math.abs(cc.variance) * (Number(matRow?.current_cost) || 0);
                            if (adjCost > 0) {
                                const invAcct = await getAccountCode(db2, 'INVENTORY_RAW_MATERIALS');
                                const adjAcct = await getAccountCode(db2, 'INVENTORY_ADJUSTMENT');
                                if (cc.variance > 0) {
                                    // Stock gain: Debit Inventory, Credit Adjustment
                                    await createJournalEntry(db2, {
                                        reference: `CC-ADJ-${id}`,
                                        description: `Cycle Count Adjustment (Gain) - Material ${cc.material_id}`,
                                        lines: [
                                            { account_code: invAcct, debit: adjCost, credit: 0, description: `Inventory Gain - CC#${id}` },
                                            { account_code: adjAcct, debit: 0, credit: adjCost, description: `Adjustment Credit - CC#${id}` }
                                        ]
                                    });
                                } else {
                                    // Stock loss: Debit Adjustment, Credit Inventory
                                    await createJournalEntry(db2, {
                                        reference: `CC-ADJ-${id}`,
                                        description: `Cycle Count Adjustment (Loss) - Material ${cc.material_id}`,
                                        lines: [
                                            { account_code: adjAcct, debit: adjCost, credit: 0, description: `Adjustment Expense - CC#${id}` },
                                            { account_code: invAcct, debit: 0, credit: adjCost, description: `Inventory Loss - CC#${id}` }
                                        ]
                                    });
                                }
                            }
                            db2.close();
                        } catch (jeErr) {
                            logger.error('Auto-JE for cycle count failed:', jeErr);
                        }
                    })();
                }

                db.close();
                res.json({ id, status: 'APPLIED', adjustment: cc.variance });
            });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// I1: Warehouse bins
router.get('/warehouse-bins', auditMiddleware('inventory', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`SELECT * FROM warehouse_bins ORDER BY warehouse, zone, aisle, rack`, [], (err, rows) => {
            db.close(); if (err) return res.status(500).json({ error: 'DB error' }); res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/warehouse-bins', authenticateToken, checkPermission('inventory', 'update'), auditMiddleware('inventory', 'update'), async (req, res) => {
    const { warehouse, zone, aisle, rack, bin_code } = req.body || {};
    if (!warehouse || !bin_code) return res.status(400).json({ error: 'warehouse and bin_code required' });
    try {
        const db = await getDatabase();
        db.run(`INSERT INTO warehouse_bins (warehouse, zone, aisle, rack, bin_code) VALUES (?, ?, ?, ?, ?)`,
            [warehouse, zone || null, aisle || null, rack || null, bin_code],
            function (err) { db.close(); if (err) return res.status(500).json({ error: 'Failed to create bin' }); res.json({ id: this.lastID }); }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// I2: Batch/Lot tracking
router.get('/batches/:materialId', auditMiddleware('inventory', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`SELECT * FROM inventory_batches WHERE material_id = ? ORDER BY received_date DESC`, [req.params.materialId], (err, rows) => {
            db.close(); if (err) return res.status(500).json({ error: 'DB error' }); res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/batches', authenticateToken, checkPermission('inventory', 'update'), auditMiddleware('inventory', 'update'), async (req, res) => {
    const { material_id, batch_number, lot_number, quantity, expiry_date, supplier_id, purchase_order_id, bin_id, notes } = req.body || {};
    if (!material_id || !batch_number) return res.status(400).json({ error: 'material_id and batch_number required' });
    try {
        const db = await getDatabase();
        db.run(
            `INSERT INTO inventory_batches (material_id, batch_number, lot_number, quantity, expiry_date, supplier_id, purchase_order_id, bin_id, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [material_id, batch_number, lot_number || null, Number(quantity) || 0, expiry_date || null, supplier_id || null, purchase_order_id || null, bin_id || null, notes || null],
            function (err) { db.close(); if (err) return res.status(500).json({ error: 'Failed to create batch' }); res.json({ id: this.lastID }); }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// L5: Inventory aging report
router.get('/reports/aging', auditMiddleware('inventory', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`
            SELECT m.id as material_id, m.name as material_name,
                   i.current_stock, i.updated_at as last_movement_date,
                   CAST(julianday('now') - julianday(COALESCE(i.updated_at, i.created_at)) AS INTEGER) as days_since_movement
            FROM inventory i
            JOIN materials m ON i.material_id = m.id
            WHERE i.current_stock > 0
            ORDER BY days_since_movement DESC
        `, [], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'DB error' });
            const buckets = { '0-30': [], '31-60': [], '61-90': [], '90+': [] };
            for (const r of rows || []) {
                const days = r.days_since_movement || 0;
                if (days <= 30) buckets['0-30'].push(r);
                else if (days <= 60) buckets['31-60'].push(r);
                else if (days <= 90) buckets['61-90'].push(r);
                else buckets['90+'].push(r);
            }
            res.json({ buckets, total_items: (rows || []).length });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// L4: Serial number tracking
router.get('/serial-numbers/:materialId', auditMiddleware('inventory', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`SELECT * FROM inventory_serial_numbers WHERE material_id = ? ORDER BY created_at DESC`, [req.params.materialId], (err, rows) => {
            db.close(); if (err) return res.status(500).json({ error: 'DB error' }); res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/serial-numbers', authenticateToken, checkPermission('inventory', 'update'), auditMiddleware('inventory', 'update'), async (req, res) => {
    const { material_id, serial_number, batch_id, purchase_order_id, current_location, notes } = req.body || {};
    if (!material_id || !serial_number) return res.status(400).json({ error: 'material_id and serial_number required' });
    try {
        const db = await getDatabase();
        db.run(
            `INSERT INTO inventory_serial_numbers (material_id, serial_number, batch_id, purchase_order_id, current_location, notes)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [material_id, serial_number, batch_id || null, purchase_order_id || null, current_location || null, notes || null],
            function (err) { db.close(); if (err) return res.status(500).json({ error: err.message.includes('UNIQUE') ? 'Serial number already exists' : 'Failed to create' }); res.json({ id: this.lastID }); }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.put('/serial-numbers/:id', authenticateToken, checkPermission('inventory', 'update'), auditMiddleware('inventory', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { status, current_location, work_order_id, notes } = req.body || {};
    try {
        const db = await getDatabase();
        db.run(`UPDATE inventory_serial_numbers SET status = COALESCE(?, status), current_location = COALESCE(?, current_location), work_order_id = COALESCE(?, work_order_id), notes = COALESCE(?, notes), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [status || null, current_location || null, work_order_id || null, notes || null, id],
            function (err) { db.close(); if (err) return res.status(500).json({ error: 'Failed to update' }); if (this.changes === 0) return res.status(404).json({ error: 'Not found' }); res.json({ id }); }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Production completion — transfers WIP to Finished Goods with auto-JE
// POST /api/inventory/production-complete
router.post('/production-complete', authenticateToken, checkPermission('inventory', 'update'), invalidateCacheMiddleware(['inventory']), auditMiddleware('inventory', 'update'), async (req, res) => {
    const { bom_model_id, quantity, sales_order_id, notes } = req.body || {};
    if (!bom_model_id || !quantity || quantity <= 0) {
        return res.status(400).json({ error: 'bom_model_id and quantity (> 0) required' });
    }

    try {
        const db = await getDatabase();

        // Get BOM name and compute unit cost
        const bom = await new Promise((r, j) => {
            db.get(`SELECT id, name FROM bom_models WHERE id = ?`, [bom_model_id], (e, row) => e ? j(e) : r(row));
        });
        if (!bom) { db.close(); return res.status(404).json({ error: 'BOM model not found' }); }

        // Compute BOM unit cost from materials
        const bomItems = await new Promise((r, j) => {
            db.all(`
                SELECT m.current_cost, m.purchase_to_stock, m.bom_to_stock, bi.quantity AS bom_qty
                FROM bom_items bi JOIN materials m ON bi.material_id = m.id
                WHERE bi.bom_model_id = ?
            `, [bom_model_id], (e, rows) => e ? j(e) : r(rows));
        });

        let unitCost = 0;
        for (const row of bomItems || []) {
            const mc = Number(row.current_cost) || 0;
            const bq = Number(row.bom_qty) || 0;
            const p2s = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
            const b2s = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
            unitCost += bq * (mc * b2s / p2s);
        }

        const totalCost = unitCost * Number(quantity);

        // Record inventory movement
        const refId = `PROD-${bom_model_id}-${Date.now()}`;
        db.run(`INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_id, reference_type, notes, created_by)
                VALUES (?, 'IN', ?, ?, 'PRODUCTION', ?, ?)`,
            [bom_model_id, quantity, refId, notes || `Production complete: ${bom.name} x${quantity}`, (req.user && req.user.id) || null]);

        // Auto-JE: Debit Finished Goods / Credit WIP
        let jeId = null;
        if (totalCost > 0) {
            try {
                const fgAcct = await getAccountCode(db, 'INVENTORY_FINISHED_GOODS');
                const wipAcct = await getAccountCode(db, 'WIP');
                jeId = await createJournalEntry(db, {
                    reference: refId,
                    description: `Production Complete - ${bom.name} x${quantity}${sales_order_id ? ' (Order #' + sales_order_id + ')' : ''}`,
                    lines: [
                        { account_code: fgAcct, debit: totalCost, credit: 0, description: `Finished Goods - ${bom.name}` },
                        { account_code: wipAcct, debit: 0, credit: totalCost, description: `WIP transferred - ${bom.name}` }
                    ]
                });
            } catch (jeErr) {
                logger.error('Auto-JE for production completion failed:', jeErr);
            }
        }

        db.close();
        res.json({
            reference: refId,
            bom_model: bom.name,
            quantity,
            unit_cost: unitCost,
            total_cost: totalCost,
            journal_entry_id: jeId,
            message: `Production completed. JE created: Debit Finished Goods ${totalCost.toFixed(2)} / Credit WIP ${totalCost.toFixed(2)}`
        });
    } catch (e) {
        logger.error('Production completion error:', e);
        res.status(500).json({ error: e.message || 'Internal error' });
    }
});

module.exports = router;

