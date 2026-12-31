/**
 * Warranty Claims Routes
 * Track customer complaints, returns, and warranty resolutions
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');
const { logger } = require('../utils/logger');

router.get('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const { status, issue_type } = req.query;
        let sql = `SELECT wc.*, o.order_number FROM warranty_claims wc LEFT JOIN orders o ON wc.order_id = o.id WHERE 1=1`;
        const params = [];
        if (status) { sql += ` AND wc.status = ?`; params.push(status); }
        if (issue_type) { sql += ` AND wc.issue_type = ?`; params.push(issue_type); }
        sql += ` ORDER BY wc.created_at DESC`;
        db.all(sql, params, (err, rows) => { db.close(); if (err) return res.status(500).json({ error: err.message }); res.json(rows || []); });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.get('/stats', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const stats = await new Promise((r, j) => {
            db.get(`SELECT COUNT(*) as total,
                SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) as open_claims,
                SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END) as in_progress,
                SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) as resolved,
                SUM(cost) as total_cost,
                ROUND(AVG(CASE WHEN resolved_date IS NOT NULL THEN EXTRACT(EPOCH FROM (resolved_date::timestamp - received_date::timestamp)) / 86400.0 END)::numeric, 1) as avg_resolution_days
            FROM warranty_claims`, [], (e, row) => e ? j(e) : r(row));
        });
        db.close();
        res.json(stats);
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/', authenticateToken, async (req, res) => {
    try {
        const { order_id, customer_name, product_name, issue_type, description, priority, received_date } = req.body;
        const db = await getDatabase();
        const cnt = await new Promise((r, j) => { db.get(`SELECT COUNT(*) as c FROM warranty_claims`, [], (e, row) => e ? j(e) : r(row)); });
        const claimNumber = `WC-${String((cnt?.c || 0) + 1).padStart(5, '0')}`;

        const result = await new Promise((resolve, reject) => {
            db.run(`INSERT INTO warranty_claims (claim_number, order_id, customer_name, product_name, issue_type, description, priority, received_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [claimNumber, order_id || null, customer_name || '', product_name || '', issue_type || '', description || '', priority || 'medium', received_date || null],
                function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
        });
        db.close();
        res.status(201).json({ id: result.id, claim_number: claimNumber, message: 'Warranty claim created' });
    } catch (e) { logger.error('Create warranty error:', e); res.status(500).json({ error: e.message }); }
});

router.put('/:id/resolve', authenticateToken, async (req, res) => {
    try {
        const { resolution, resolution_notes, cost } = req.body;
        const valid = ['REPAIRED', 'REPLACED', 'REFUNDED', 'REJECTED'];
        if (!valid.includes(resolution)) return res.status(400).json({ error: `Must be: ${valid.join(', ')}` });
        const db = await getDatabase();
        await new Promise((r, j) => {
            db.run(`UPDATE warranty_claims SET status = 'RESOLVED', resolution = ?, resolution_notes = ?, cost = ?, resolved_date = CURRENT_DATE, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [resolution, resolution_notes || null, cost || 0, req.params.id], (e) => e ? j(e) : r());
        });
        db.close();
        res.json({ message: `Claim resolved: ${resolution}` });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.put('/:id/status', authenticateToken, async (req, res) => {
    try {
        const { status } = req.body;
        const valid = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
        if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });
        const db = await getDatabase();
        await new Promise((r, j) => { db.run(`UPDATE warranty_claims SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, req.params.id], (e) => e ? j(e) : r()); });
        db.close();
        res.json({ message: `Status: ${status}` });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        await new Promise((r, j) => { db.run(`DELETE FROM warranty_claims WHERE id = ?`, [req.params.id], (e) => e ? j(e) : r()); });
        db.close();
        res.json({ message: 'Deleted' });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

module.exports = router;
