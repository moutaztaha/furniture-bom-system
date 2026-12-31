/**
 * Customers API Routes
 * CRUD operations for customer management
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const logger = require('../utils/logger');

// List all customers
router.get('/', auditMiddleware('orders', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        const { search, is_active } = req.query || {};
        let sql = `SELECT * FROM customers WHERE 1=1`;
        const params = [];
        if (search) {
            sql += ` AND (name ILIKE ? OR email ILIKE ? OR phone ILIKE ?)`;
            const s = `%${search}%`;
            params.push(s, s, s);
        }
        if (is_active !== undefined) {
            sql += ` AND is_active = ?`;
            params.push(Number(is_active));
        }
        sql += ` ORDER BY name ASC`;
        db.all(sql, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list customers' });
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('Customer list error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get single customer
router.get('/:id', auditMiddleware('orders', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
    try {
        const db = await getDatabase();
        db.get(`SELECT * FROM customers WHERE id = ?`, [id], (err, row) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to get customer' });
            if (!row) return res.status(404).json({ error: 'Customer not found' });
            res.json(row);
        });
    } catch (e) {
        logger.error('Customer get error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Create customer
router.post('/', authenticateToken, checkPermission('orders', 'create'), auditMiddleware('orders', 'create'), async (req, res) => {
    const { name, contact_person, email, phone, address, tax_id, payment_terms, credit_limit, currency, notes } = req.body || {};
    if (!name) return res.status(400).json({ error: 'Customer name is required' });
    try {
        const db = await getDatabase();
        db.run(
            `INSERT INTO customers (name, contact_person, email, phone, address, tax_id, payment_terms, credit_limit, currency, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, contact_person || null, email || null, phone || null, address || null, tax_id || null,
                payment_terms || 'Net 30', Number(credit_limit) || 0, currency || 'EGP', notes || null],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: 'Failed to create customer' });
                res.status(201).json({ id: this.lastID });
            }
        );
    } catch (e) {
        logger.error('Customer create error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Update customer
router.put('/:id', authenticateToken, checkPermission('orders', 'update'), auditMiddleware('orders', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
    const { name, contact_person, email, phone, address, tax_id, payment_terms, credit_limit, currency, notes, is_active } = req.body || {};
    try {
        const db = await getDatabase();
        db.run(
            `UPDATE customers SET 
        name = COALESCE(?, name), contact_person = COALESCE(?, contact_person), email = COALESCE(?, email),
        phone = COALESCE(?, phone), address = COALESCE(?, address), tax_id = COALESCE(?, tax_id),
        payment_terms = COALESCE(?, payment_terms), credit_limit = COALESCE(?, credit_limit),
        currency = COALESCE(?, currency), notes = COALESCE(?, notes),
        is_active = COALESCE(?, is_active), updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
            [name || null, contact_person || null, email || null, phone || null, address || null, tax_id || null,
            payment_terms || null, credit_limit !== undefined ? Number(credit_limit) : null,
            currency || null, notes || null, is_active !== undefined ? (is_active ? 1 : 0) : null, id],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: 'Failed to update customer' });
                if (this.changes === 0) return res.status(404).json({ error: 'Customer not found' });
                res.json({ id });
            }
        );
    } catch (e) {
        logger.error('Customer update error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Delete customer (soft delete)
router.delete('/:id', authenticateToken, checkPermission('orders', 'delete'), auditMiddleware('orders', 'delete'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
    try {
        const db = await getDatabase();
        db.run(`UPDATE customers SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to delete customer' });
            if (this.changes === 0) return res.status(404).json({ error: 'Customer not found' });
            res.json({ id });
        });
    } catch (e) {
        logger.error('Customer delete error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get customer order history
router.get('/:id/orders', auditMiddleware('orders', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        db.all(`SELECT * FROM orders WHERE customer_id = ? ORDER BY order_date DESC`, [id], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to fetch orders' });
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('Customer orders error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;
