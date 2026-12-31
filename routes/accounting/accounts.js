/**
 * Accounting Routes - Accounts Sub-module
 * Handles chart of accounts CRUD operations
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../../database/init');
const { checkPermission, auditMiddleware } = require('../../middleware/auth');
const logger = require('../../utils/logger');
const { validate, accountingSchemas } = require('../../middleware/joiValidation');

// Helpers
const NORMAL_DEBIT_TYPES = new Set(['ASSET', 'EXPENSE']);
const NORMAL_CREDIT_TYPES = new Set(['LIABILITY', 'EQUITY', 'REVENUE']);
const normalSide = (type) => NORMAL_DEBIT_TYPES.has(type) ? 'debit' : 'credit';

// List all accounts
router.get('/', auditMiddleware('accounting', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all('SELECT * FROM accounts ORDER BY code', [], (err, rows) => {
            if (err) {
                logger.error('Accounts list error:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('Accounts list error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get single account
router.get('/:code', auditMiddleware('accounting', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.get('SELECT * FROM accounts WHERE code = ?', [req.params.code], (err, row) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!row) return res.status(404).json({ error: 'Account not found' });
            res.json(row);
        });
    } catch (e) {
        logger.error('Account get error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Create account (with validation)
router.post('/',
    checkPermission('accounting', 'update'),
    validate(accountingSchemas.account),
    auditMiddleware('accounting', 'update'),
    async (req, res) => {
        const { code, name, type } = req.body;
        try {
            const db = await getDatabase();
            db.run(
                'INSERT INTO accounts (code, name, type, is_active) VALUES (?, ?, ?, 1)',
                [code, name, type.toUpperCase()],
                function (err) {
                    if (err) {
                        if (err.message.includes('UNIQUE')) {
                            return res.status(409).json({ error: 'Account code already exists' });
                        }
                        return res.status(500).json({ error: 'Database error' });
                    }
                    res.status(201).json({ id: this.lastID, code, name, type: type.toUpperCase(), is_active: 1 });
                }
            );
        } catch (e) {
            logger.error('Account create error:', e);
            res.status(500).json({ error: 'Internal error' });
        }
    }
);

// Update account
router.put('/:code',
    checkPermission('accounting', 'update'),
    auditMiddleware('accounting', 'update'),
    async (req, res) => {
        const code = req.params.code;
        const { name, type, is_active } = req.body;
        const updates = [];
        const params = [];

        if (name) { updates.push('name = ?'); params.push(name); }
        if (type) { updates.push('type = ?'); params.push(type.toUpperCase()); }
        if (is_active !== undefined) { updates.push('is_active = ?'); params.push(is_active ? 1 : 0); }

        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        params.push(code);

        try {
            const db = await getDatabase();
            db.run(`UPDATE accounts SET ${updates.join(', ')} WHERE code = ?`, params, function (err) {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (this.changes === 0) return res.status(404).json({ error: 'Account not found' });
                res.json({ code, updated: true });
            });
        } catch (e) {
            logger.error('Account update error:', e);
            res.status(500).json({ error: 'Internal error' });
        }
    }
);

// Deactivate account
router.delete('/:code',
    checkPermission('accounting', 'update'),
    auditMiddleware('accounting', 'update'),
    async (req, res) => {
        try {
            const db = await getDatabase();
            db.run('UPDATE accounts SET is_active = 0 WHERE code = ?', [req.params.code], function (err) {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (this.changes === 0) return res.status(404).json({ error: 'Account not found' });
                res.json({ code: req.params.code, deactivated: true });
            });
        } catch (e) {
            logger.error('Account delete error:', e);
            res.status(500).json({ error: 'Internal error' });
        }
    }
);

module.exports = router;

