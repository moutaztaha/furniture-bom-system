/**
 * Production Scheduling Routes
 * Schedule work orders to machines, capacity planning, timeline view
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');
const { logger } = require('../utils/logger');

/**
 * GET /api/scheduling/timeline
 * Get all scheduled work orders with stage assignments for timeline/Gantt view
 */
router.get('/timeline', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const { from, to, machine_id } = req.query;
        let sql = `
            SELECT wo.id, wo.wo_number, wo.status, wo.priority, wo.quantity,
                   wo.scheduled_start, wo.scheduled_end, wo.actual_start, wo.actual_end,
                   o.order_number, o.customer_name,
                   bm.name as bom_name,
                   u.full_name as assigned_to_name
            FROM work_orders wo
            LEFT JOIN orders o ON wo.order_id = o.id
            LEFT JOIN bom_models bm ON wo.bom_model_id = bm.id
            LEFT JOIN users u ON wo.assigned_to = u.id
            WHERE wo.status NOT IN ('CANCELLED')
        `;
        const params = [];
        if (from) { sql += ` AND (wo.scheduled_end >= ? OR wo.scheduled_end IS NULL)`; params.push(from); }
        if (to) { sql += ` AND (wo.scheduled_start <= ? OR wo.scheduled_start IS NULL)`; params.push(to); }
        sql += ` ORDER BY wo.scheduled_start ASC, wo.priority ASC`;

        const workOrders = await new Promise((resolve, reject) => {
            db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows || []));
        });

        // Get stages for each work order
        const woIds = workOrders.map(wo => wo.id);
        let stages = [];
        if (woIds.length > 0) {
            const placeholders = woIds.map(() => '?').join(',');
            stages = await new Promise((resolve, reject) => {
                db.all(`
                    SELECT wos.*, m.name as machine_name, m.code as machine_code, u.full_name as assigned_name
                    FROM work_order_stages wos
                    LEFT JOIN machines m ON wos.machine_id = m.id
                    LEFT JOIN users u ON wos.assigned_to = u.id
                    WHERE wos.work_order_id IN (${placeholders})
                    ORDER BY wos.stage_order ASC
                `, woIds, (err, rows) => err ? reject(err) : resolve(rows || []));
            });
        }

        // Group stages by work order
        const stageMap = {};
        stages.forEach(s => {
            if (!stageMap[s.work_order_id]) stageMap[s.work_order_id] = [];
            stageMap[s.work_order_id].push(s);
        });

        const result = workOrders.map(wo => ({
            ...wo,
            stages: stageMap[wo.id] || []
        }));

        db.close();
        res.json(result);
    } catch (e) {
        logger.error('Timeline error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * GET /api/scheduling/capacity
 * Machine capacity overview
 */
router.get('/capacity', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const machines = await new Promise((resolve, reject) => {
            db.all(`
                SELECT m.id, m.code, m.name, m.machine_type, m.hourly_rate, m.status,
                       cc.name as cost_center_name,
                       (SELECT COUNT(*) FROM work_order_stages wos WHERE wos.machine_id = m.id AND wos.status = 'IN_PROGRESS') as active_jobs,
                       (SELECT COUNT(*) FROM work_order_stages wos WHERE wos.machine_id = m.id AND wos.status = 'PENDING') as pending_jobs,
                       (SELECT SUM(wos.planned_duration_min) FROM work_order_stages wos WHERE wos.machine_id = m.id AND wos.status IN ('PENDING', 'IN_PROGRESS')) as pending_minutes
                FROM machines m
                LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id
                WHERE m.status = 'ACTIVE'
                ORDER BY cc.name, m.name
            `, [], (err, rows) => err ? reject(err) : resolve(rows || []));
        });

        db.close();
        // Available hours per day = 8h = 480 min
        const result = machines.map(m => ({
            ...m,
            pending_hours: Math.round((m.pending_minutes || 0) / 60 * 10) / 10,
            load_pct: Math.min(100, Math.round(((m.pending_minutes || 0) / 480) * 100))
        }));

        res.json(result);
    } catch (e) {
        logger.error('Capacity error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * PUT /api/scheduling/assign-machine
 * Assign a machine and planned duration to a work order stage
 */
router.put('/assign-machine', authenticateToken, async (req, res) => {
    try {
        const { stage_id, machine_id, planned_duration_min, assigned_to } = req.body;
        if (!stage_id) return res.status(400).json({ error: 'stage_id is required' });

        const db = await getDatabase();
        await new Promise((resolve, reject) => {
            db.run(`
                UPDATE work_order_stages
                SET machine_id = COALESCE(?, machine_id),
                    planned_duration_min = COALESCE(?, planned_duration_min),
                    assigned_to = COALESCE(?, assigned_to),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [machine_id || null, planned_duration_min || null, assigned_to || null, stage_id],
                (err) => err ? reject(err) : resolve());
        });

        db.close();
        res.json({ message: 'Machine assigned to stage' });
    } catch (e) {
        logger.error('Assign machine error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * PUT /api/scheduling/schedule-wo
 * Schedule a work order (set start/end dates)
 */
router.put('/schedule-wo', authenticateToken, async (req, res) => {
    try {
        const { work_order_id, scheduled_start, scheduled_end } = req.body;
        if (!work_order_id) return res.status(400).json({ error: 'work_order_id is required' });

        const db = await getDatabase();
        await new Promise((resolve, reject) => {
            db.run(`
                UPDATE work_orders
                SET scheduled_start = COALESCE(?, scheduled_start),
                    scheduled_end = COALESCE(?, scheduled_end),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [scheduled_start || null, scheduled_end || null, work_order_id],
                (err) => err ? reject(err) : resolve());
        });

        db.close();
        res.json({ message: 'Work order scheduled' });
    } catch (e) {
        logger.error('Schedule WO error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

/**
 * GET /api/scheduling/summary
 * Quick scheduling stats
 */
router.get('/summary', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const stats = await new Promise((resolve, reject) => {
            db.get(`
                SELECT
                    COUNT(*) as total_wo,
                    SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) as active_wo,
                    SUM(CASE WHEN scheduled_start IS NULL AND status = 'PLANNED' THEN 1 ELSE 0 END) as unscheduled,
                    SUM(CASE WHEN status = 'PLANNED' AND scheduled_start IS NOT NULL THEN 1 ELSE 0 END) as scheduled_planned,
                    SUM(CASE WHEN priority = 'urgent' AND status NOT IN ('COMPLETED','CANCELLED') THEN 1 ELSE 0 END) as urgent_pending
                FROM work_orders
            `, [], (err, row) => err ? reject(err) : resolve(row));
        });

        const machineStats = await new Promise((resolve, reject) => {
            db.get(`
                SELECT
                    COUNT(DISTINCT m.id) as total_machines,
                    (SELECT COUNT(DISTINCT wos.machine_id) FROM work_order_stages wos WHERE wos.status = 'IN_PROGRESS') as busy_machines
                FROM machines m WHERE m.status = 'ACTIVE'
            `, [], (err, row) => err ? reject(err) : resolve(row));
        });

        db.close();
        res.json({ ...stats, ...machineStats });
    } catch (e) {
        logger.error('Summary error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;
