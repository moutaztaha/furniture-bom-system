/**
 * Maintenance Management Routes
 * Preventive/corrective maintenance orders for machines
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');
const { logger } = require('../utils/logger');

router.get('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const { status, machine_id, type } = req.query;
        let sql = `SELECT mo.*, m.name as machine_name, m.code as machine_code FROM maintenance_orders mo LEFT JOIN machines m ON mo.machine_id = m.id WHERE 1=1`;
        const params = [];
        if (status) { sql += ` AND mo.status = ?`; params.push(status); }
        if (machine_id) { sql += ` AND mo.machine_id = ?`; params.push(machine_id); }
        if (type) { sql += ` AND mo.maintenance_type = ?`; params.push(type); }
        sql += ` ORDER BY mo.created_at DESC`;
        db.all(sql, params, (err, rows) => { db.close(); if (err) return res.status(500).json({ error: err.message }); res.json(rows || []); });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.get('/stats', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const stats = await new Promise((r, j) => {
            db.get(`SELECT COUNT(*) as total,
                SUM(CASE WHEN status = 'PLANNED' THEN 1 ELSE 0 END) as planned,
                SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) as in_progress,
                SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) as completed,
                SUM(CASE WHEN maintenance_type = 'BREAKDOWN' THEN 1 ELSE 0 END) as breakdowns,
                SUM(downtime_minutes) as total_downtime,
                SUM(cost) as total_cost
            FROM maintenance_orders`, [], (e, row) => e ? j(e) : r(row));
        });
        db.close();
        res.json(stats);
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/', authenticateToken, async (req, res) => {
    try {
        const { machine_id, maintenance_type, priority, description, assigned_to, scheduled_date, notes } = req.body;
        const db = await getDatabase();
        const cnt = await new Promise((r, j) => { db.get(`SELECT COUNT(*) as c FROM maintenance_orders`, [], (e, row) => e ? j(e) : r(row)); });
        const moNumber = `MO-${String((cnt?.c || 0) + 1).padStart(5, '0')}`;

        const result = await new Promise((resolve, reject) => {
            db.run(`INSERT INTO maintenance_orders (mo_number, machine_id, maintenance_type, priority, description, assigned_to, scheduled_date, notes, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [moNumber, machine_id || null, maintenance_type || 'PREVENTIVE', priority || 'medium', description || '', assigned_to || null, scheduled_date || null, notes || null, req.user?.id || null],
                function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
        });
        db.close();
        res.status(201).json({ id: result.id, mo_number: moNumber, message: 'Maintenance order created' });
    } catch (e) { logger.error('Create MO error:', e); res.status(500).json({ error: e.message }); }
});

router.put('/:id/status', authenticateToken, async (req, res) => {
    try {
        const { status, downtime_minutes, cost } = req.body;
        const valid = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
        if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });
        const db = await getDatabase();
        let sql = `UPDATE maintenance_orders SET status = ?, updated_at = CURRENT_TIMESTAMP`;
        const params = [status];
        if (status === 'COMPLETED') { sql += `, completed_date = CURRENT_DATE`; }
        if (downtime_minutes != null) { sql += `, downtime_minutes = ?`; params.push(downtime_minutes); }
        if (cost != null) { sql += `, cost = ?`; params.push(cost); }
        sql += ` WHERE id = ?`;
        params.push(req.params.id);
        await new Promise((r, j) => { db.run(sql, params, (e) => e ? j(e) : r()); });
        db.close();
        res.json({ message: `Status: ${status}` });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        await new Promise((r, j) => { db.run(`DELETE FROM maintenance_orders WHERE id = ?`, [req.params.id], (e) => e ? j(e) : r()); });
        db.close();
        res.json({ message: 'Deleted' });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

module.exports = router;
