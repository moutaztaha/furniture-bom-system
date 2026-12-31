/**
 * Work Orders & Production Tracking Routes
 * Full CRUD for work orders + stage-level tracking
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { logger } = require('../utils/logger');

// Default production stages for cabinet manufacturing
const DEFAULT_STAGES = [
    { name: 'Cutting', order: 1 },
    { name: 'Edge Banding', order: 2 },
    { name: 'Drilling', order: 3 },
    { name: 'Assembly', order: 4 },
    { name: 'Quality Check', order: 5 },
    { name: 'Packing', order: 6 }
];

/**
 * GET /api/work-orders
 * List all work orders with filters
 */
router.get('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const { status, priority, order_id, from, to, search } = req.query;
        let sql = `
            SELECT wo.*,
                   o.order_number, o.customer_name,
                   bm.name as bom_name,
                   u.full_name as assigned_to_name,
                   (SELECT COUNT(*) FROM work_order_stages wos WHERE wos.work_order_id = wo.id) as total_stages,
                   (SELECT COUNT(*) FROM work_order_stages wos WHERE wos.work_order_id = wo.id AND wos.status = 'COMPLETED') as completed_stages
            FROM work_orders wo
            LEFT JOIN orders o ON wo.order_id = o.id
            LEFT JOIN bom_models bm ON wo.bom_model_id = bm.id
            LEFT JOIN users u ON wo.assigned_to = u.id
            WHERE 1=1
        `;
        const params = [];

        if (status) { sql += ` AND wo.status = ?`; params.push(status); }
        if (priority) { sql += ` AND wo.priority = ?`; params.push(priority); }
        if (order_id) { sql += ` AND wo.order_id = ?`; params.push(order_id); }
        if (from) { sql += ` AND wo.created_at >= ?`; params.push(from); }
        if (to) { sql += ` AND wo.created_at <= ?`; params.push(to); }
        if (search) {
            sql += ` AND (wo.wo_number LIKE ? OR o.customer_name LIKE ? OR bm.name LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }

        sql += ` ORDER BY
            CASE wo.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 END,
            wo.created_at DESC`;

        db.all(sql, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('List work orders error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * GET /api/work-orders/stats
 * Dashboard statistics
 */
router.get('/stats', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const stats = await new Promise((resolve, reject) => {
            db.get(`
                SELECT
                    COUNT(*) as total,
                    SUM(CASE WHEN status = 'PLANNED' THEN 1 ELSE 0 END) as planned,
                    SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) as in_progress,
                    SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completed,
                    SUM(CASE WHEN status = 'ON_HOLD' THEN 1 ELSE 0 END) as on_hold,
                    SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) as cancelled,
                    SUM(CASE WHEN priority = 'urgent' THEN 1 ELSE 0 END) as urgent,
                    SUM(quantity) as total_units
                FROM work_orders
            `, [], (err, row) => err ? reject(err) : resolve(row));
        });
        db.close();
        res.json(stats);
    } catch (e) {
        logger.error('Work order stats error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * GET /api/work-orders/:id
 * Get single work order with stages
 */
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const wo = await new Promise((resolve, reject) => {
            db.get(`
                SELECT wo.*,
                       o.order_number, o.customer_name, o.status as order_status,
                       bm.name as bom_name,
                       u.full_name as assigned_to_name
                FROM work_orders wo
                LEFT JOIN orders o ON wo.order_id = o.id
                LEFT JOIN bom_models bm ON wo.bom_model_id = bm.id
                LEFT JOIN users u ON wo.assigned_to = u.id
                WHERE wo.id = ?
            `, [req.params.id], (err, row) => err ? reject(err) : resolve(row));
        });

        if (!wo) { db.close(); return res.status(404).json({ error: 'Work order not found' }); }

        const stages = await new Promise((resolve, reject) => {
            db.all(`
                SELECT wos.*, u.full_name as assigned_to_name, m.name as machine_name
                FROM work_order_stages wos
                LEFT JOIN users u ON wos.assigned_to = u.id
                LEFT JOIN machines m ON wos.machine_id = m.id
                WHERE wos.work_order_id = ?
                ORDER BY wos.stage_order ASC
            `, [req.params.id], (err, rows) => err ? reject(err) : resolve(rows || []));
        });

        db.close();
        res.json({ ...wo, stages });
    } catch (e) {
        logger.error('Get work order error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * POST /api/work-orders
 * Create a new work order (optionally from a sales order)
 */
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { order_id, bom_model_id, quantity, priority, assigned_to, scheduled_start, scheduled_end, notes, custom_stages } = req.body;
        const db = await getDatabase();

        // Generate WO number
        const countRow = await new Promise((r, j) => {
            db.get(`SELECT COUNT(*) as cnt FROM work_orders`, [], (e, row) => e ? j(e) : r(row));
        });
        const woNumber = `WO-${String((countRow?.cnt || 0) + 1).padStart(5, '0')}`;

        // Insert work order
        const result = await new Promise((resolve, reject) => {
            db.run(`
                INSERT INTO work_orders (wo_number, order_id, bom_model_id, quantity, priority, status, assigned_to, scheduled_start, scheduled_end, notes)
                VALUES (?, ?, ?, ?, ?, 'PLANNED', ?, ?, ?, ?)
            `, [woNumber, order_id || null, bom_model_id || null, quantity || 1, priority || 'medium', assigned_to || null, scheduled_start || null, scheduled_end || null, notes || null],
                function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
        });

        // Create default stages
        const stages = custom_stages && custom_stages.length > 0 ? custom_stages : DEFAULT_STAGES;
        for (const stage of stages) {
            await new Promise((resolve, reject) => {
                db.run(`
                    INSERT INTO work_order_stages (work_order_id, stage_name, stage_order, status)
                    VALUES (?, ?, ?, 'PENDING')
                `, [result.id, stage.name, stage.order], (err) => err ? reject(err) : resolve());
            });
        }

        db.close();
        res.status(201).json({ id: result.id, wo_number: woNumber, message: 'Work order created', stages_created: stages.length });
    } catch (e) {
        logger.error('Create work order error:', e);
        res.status(500).json({ error: e.message || 'Internal error' });
    }
});

/**
 * POST /api/work-orders/from-order/:orderId
 * Auto-create work orders from a sales order (one per order item with BOM)
 */
router.post('/from-order/:orderId', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const items = await new Promise((resolve, reject) => {
            db.all(`
                SELECT oi.*, bm.name as bom_name
                FROM order_items oi
                LEFT JOIN bom_models bm ON oi.bom_model_id = bm.id
                WHERE oi.order_id = ? AND oi.bom_model_id IS NOT NULL
            `, [req.params.orderId], (err, rows) => err ? reject(err) : resolve(rows || []));
        });

        if (items.length === 0) {
            db.close();
            return res.status(400).json({ error: 'No BOM-linked items found in this order' });
        }

        const created = [];
        for (const item of items) {
            const countRow = await new Promise((r, j) => {
                db.get(`SELECT COUNT(*) as cnt FROM work_orders`, [], (e, row) => e ? j(e) : r(row));
            });
            const woNumber = `WO-${String((countRow?.cnt || 0) + 1).padStart(5, '0')}`;

            const result = await new Promise((resolve, reject) => {
                db.run(`
                    INSERT INTO work_orders (wo_number, order_id, bom_model_id, quantity, priority, status, notes)
                    VALUES (?, ?, ?, ?, 'medium', 'PLANNED', ?)
                `, [woNumber, req.params.orderId, item.bom_model_id, item.quantity || 1, `Auto-created from order item: ${item.bom_name || ''}`],
                    function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
            });

            for (const stage of DEFAULT_STAGES) {
                await new Promise((r, j) => {
                    db.run(`INSERT INTO work_order_stages (work_order_id, stage_name, stage_order, status) VALUES (?, ?, ?, 'PENDING')`,
                        [result.id, stage.name, stage.order], (e) => e ? j(e) : r());
                });
            }

            created.push({ id: result.id, wo_number: woNumber, bom_name: item.bom_name, quantity: item.quantity });
        }

        db.close();
        res.status(201).json({ message: `Created ${created.length} work orders`, work_orders: created });
    } catch (e) {
        logger.error('Create WO from order error:', e);
        res.status(500).json({ error: e.message || 'Internal error' });
    }
});

/**
 * PUT /api/work-orders/:id
 * Update work order fields
 */
router.put('/:id', authenticateToken, async (req, res) => {
    try {
        const { priority, assigned_to, scheduled_start, scheduled_end, notes, quantity } = req.body;
        const db = await getDatabase();

        await new Promise((resolve, reject) => {
            db.run(`
                UPDATE work_orders
                SET priority = COALESCE(?, priority),
                    assigned_to = COALESCE(?, assigned_to),
                    scheduled_start = COALESCE(?, scheduled_start),
                    scheduled_end = COALESCE(?, scheduled_end),
                    notes = COALESCE(?, notes),
                    quantity = COALESCE(?, quantity),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [priority, assigned_to, scheduled_start, scheduled_end, notes, quantity, req.params.id],
                (err) => err ? reject(err) : resolve());
        });

        db.close();
        res.json({ message: 'Work order updated' });
    } catch (e) {
        logger.error('Update work order error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * PUT /api/work-orders/:id/status
 * Change work order status (PLANNED, IN_PROGRESS, COMPLETED, ON_HOLD, CANCELLED)
 */
router.put('/:id/status', authenticateToken, async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD', 'CANCELLED'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
        }

        const db = await getDatabase();
        const updates = { status };

        if (status === 'IN_PROGRESS') updates.actual_start = new Date().toISOString();
        if (status === 'COMPLETED') updates.actual_end = new Date().toISOString();

        await new Promise((resolve, reject) => {
            let sql = `UPDATE work_orders SET status = ?, updated_at = CURRENT_TIMESTAMP`;
            const params = [status];
            if (updates.actual_start) { sql += `, actual_start = ?`; params.push(updates.actual_start); }
            if (updates.actual_end) { sql += `, actual_end = ?`; params.push(updates.actual_end); }
            sql += ` WHERE id = ?`;
            params.push(req.params.id);
            db.run(sql, params, (err) => err ? reject(err) : resolve());
        });

        db.close();
        res.json({ message: `Work order status changed to ${status}` });
    } catch (e) {
        logger.error('Update WO status error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * PUT /api/work-orders/stages/:stageId/start
 * Start a production stage
 */
router.put('/stages/:stageId/start', authenticateToken, async (req, res) => {
    try {
        const { assigned_to, machine_id } = req.body;
        const db = await getDatabase();

        await new Promise((resolve, reject) => {
            db.run(`
                UPDATE work_order_stages
                SET status = 'IN_PROGRESS', started_at = CURRENT_TIMESTAMP,
                    assigned_to = COALESCE(?, assigned_to),
                    machine_id = COALESCE(?, machine_id),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [assigned_to || null, machine_id || null, req.params.stageId],
                (err) => err ? reject(err) : resolve());
        });

        // Auto-update parent WO to IN_PROGRESS
        const stage = await new Promise((r, j) => {
            db.get(`SELECT work_order_id FROM work_order_stages WHERE id = ?`, [req.params.stageId], (e, row) => e ? j(e) : r(row));
        });
        if (stage) {
            await new Promise((r, j) => {
                db.run(`UPDATE work_orders SET status = 'IN_PROGRESS', actual_start = COALESCE(actual_start, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'PLANNED'`,
                    [stage.work_order_id], (e) => e ? j(e) : r());
            });
        }

        db.close();
        res.json({ message: 'Stage started' });
    } catch (e) {
        logger.error('Start stage error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * PUT /api/work-orders/stages/:stageId/complete
 * Complete a production stage
 */
router.put('/stages/:stageId/complete', authenticateToken, async (req, res) => {
    try {
        const { notes } = req.body;
        const db = await getDatabase();

        // Calculate actual duration
        const stage = await new Promise((r, j) => {
            db.get(`SELECT * FROM work_order_stages WHERE id = ?`, [req.params.stageId], (e, row) => e ? j(e) : r(row));
        });
        if (!stage) { db.close(); return res.status(404).json({ error: 'Stage not found' }); }

        let actualMin = 0;
        if (stage.started_at) {
            actualMin = Math.round((Date.now() - new Date(stage.started_at).getTime()) / 60000);
        }

        await new Promise((resolve, reject) => {
            db.run(`
                UPDATE work_order_stages
                SET status = 'COMPLETED', completed_at = CURRENT_TIMESTAMP,
                    actual_duration_min = ?, notes = COALESCE(?, notes),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [actualMin, notes || null, req.params.stageId],
                (err) => err ? reject(err) : resolve());
        });

        // Check if all stages completed → auto-complete WO
        const allDone = await new Promise((r, j) => {
            db.get(`
                SELECT COUNT(*) as total, SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as done
                FROM work_order_stages WHERE work_order_id = ?
            `, [stage.work_order_id], (e, row) => e ? j(e) : r(row));
        });

        if (allDone && allDone.total === allDone.done) {
            await new Promise((r, j) => {
                db.run(`UPDATE work_orders SET status = 'COMPLETED', actual_end = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [stage.work_order_id], (e) => e ? j(e) : r());
            });
        }

        db.close();
        res.json({ message: 'Stage completed', actual_duration_min: actualMin, all_stages_done: allDone?.total === allDone?.done });
    } catch (e) {
        logger.error('Complete stage error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * DELETE /api/work-orders/:id
 * Delete a work order and its stages
 */
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        await new Promise((r, j) => {
            db.run(`DELETE FROM work_order_stages WHERE work_order_id = ?`, [req.params.id], (e) => e ? j(e) : r());
        });
        await new Promise((r, j) => {
            db.run(`DELETE FROM work_orders WHERE id = ?`, [req.params.id], (e) => e ? j(e) : r());
        });
        db.close();
        res.json({ message: 'Work order deleted' });
    } catch (e) {
        logger.error('Delete work order error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Keep legacy production_jobs endpoints for backward compatibility
router.get('/jobs', async (req, res) => {
    try {
        const db = await getDatabase();
        db.all('SELECT * FROM production_jobs ORDER BY created_at DESC', [], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/jobs/by-instance/:instanceId', async (req, res) => {
    try {
        const db = await getDatabase();
        db.all('SELECT * FROM production_jobs WHERE cabinet_instance_id = ? ORDER BY created_at DESC', [req.params.instanceId], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows || []);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/jobs', async (req, res) => {
    try {
        const { cabinet_instance_id, scheduled_start, scheduled_end, status, notes } = req.body;
        if (!cabinet_instance_id) return res.status(400).json({ error: 'cabinet_instance_id is required' });
        const db = await getDatabase();
        db.run(
            `INSERT INTO production_jobs (cabinet_instance_id, scheduled_start, scheduled_end, status, notes) VALUES (?,?,?,?,?)`,
            [cabinet_instance_id, scheduled_start || null, scheduled_end || null, status || 'scheduled', notes || null],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: err.message });
                res.json({ id: this.lastID, message: 'Job scheduled successfully' });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/jobs/:id/status', async (req, res) => {
    try {
        const { status } = req.body;
        if (!status) return res.status(400).json({ error: 'status is required' });
        const db = await getDatabase();
        db.run(
            `UPDATE production_jobs SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [status, req.params.id],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: err.message });
                if (!this.changes) return res.status(404).json({ error: 'Job not found' });
                res.json({ message: 'Status updated' });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
