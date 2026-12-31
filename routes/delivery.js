/**
 * Delivery Notes Routes
 * Create delivery notes from orders, track shipment status
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');
const { logger } = require('../utils/logger');

router.get('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const { status } = req.query;
        let sql = `SELECT dn.*, o.order_number FROM delivery_notes dn LEFT JOIN orders o ON dn.order_id = o.id WHERE 1=1`;
        const params = [];
        if (status) { sql += ` AND dn.status = ?`; params.push(status); }
        sql += ` ORDER BY dn.created_at DESC`;
        db.all(sql, params, (err, rows) => { db.close(); if (err) return res.status(500).json({ error: err.message }); res.json(rows || []); });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.get('/stats', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const stats = await new Promise((r, j) => {
            db.get(`SELECT COUNT(*) as total,
                SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending,
                SUM(CASE WHEN status = 'PACKED' THEN 1 ELSE 0 END) as packed,
                SUM(CASE WHEN status = 'IN_TRANSIT' THEN 1 ELSE 0 END) as in_transit,
                SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END) as delivered
            FROM delivery_notes`, [], (e, row) => e ? j(e) : r(row));
        });
        db.close();
        res.json(stats);
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/', authenticateToken, async (req, res) => {
    try {
        const { order_id, customer_name, delivery_date, driver_name, vehicle_info, delivery_address, contact_phone, total_items, notes } = req.body;
        const db = await getDatabase();
        const cnt = await new Promise((r, j) => { db.get(`SELECT COUNT(*) as c FROM delivery_notes`, [], (e, row) => e ? j(e) : r(row)); });
        const delNumber = `DN-${String((cnt?.c || 0) + 1).padStart(5, '0')}`;

        const result = await new Promise((resolve, reject) => {
            db.run(`INSERT INTO delivery_notes (delivery_number, order_id, customer_name, delivery_date, driver_name, vehicle_info, delivery_address, contact_phone, total_items, notes, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [delNumber, order_id || null, customer_name || '', delivery_date || null, driver_name || null, vehicle_info || null, delivery_address || null, contact_phone || null, total_items || 0, notes || null, req.user?.id || null],
                function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
        });
        db.close();
        res.status(201).json({ id: result.id, delivery_number: delNumber, message: 'Delivery note created' });
    } catch (e) { logger.error('Create delivery error:', e); res.status(500).json({ error: e.message }); }
});

router.put('/:id/status', authenticateToken, async (req, res) => {
    try {
        const { status } = req.body;
        const valid = ['PENDING', 'PACKED', 'LOADED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'];
        if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });
        const db = await getDatabase();
        let extra = '';
        if (status === 'DELIVERED') extra = `, delivered_at = CURRENT_TIMESTAMP`;
        await new Promise((r, j) => {
            db.run(`UPDATE delivery_notes SET status = ?${extra}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, req.params.id], (e) => e ? j(e) : r());
        });
        db.close();
        res.json({ message: `Status: ${status}` });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        await new Promise((r, j) => { db.run(`DELETE FROM delivery_notes WHERE id = ?`, [req.params.id], (e) => e ? j(e) : r()); });
        db.close();
        res.json({ message: 'Deleted' });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

module.exports = router;
