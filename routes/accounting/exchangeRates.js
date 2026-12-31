/**
 * Accounting Routes - Exchange Rates Sub-module
 * Handles currency exchange rate management
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../../database/init');
const { checkPermission } = require('../auth');
const { auditMiddleware } = require('../../middleware/auditMiddleware');
const logger = require('../../utils/logger');
const { validate, accountingSchemas } = require('../../middleware/joiValidation');

// Helper for safe date strings
const safeDateStr = (v, fallback) => {
    if (!v) return fallback;
    const d = new Date(v);
    return isNaN(d.getTime()) ? fallback : d.toISOString().split('T')[0];
};

// List exchange rates
router.get('/', auditMiddleware('accounting', 'read'), async (req, res) => {
    const fromCur = req.query.from ? String(req.query.from).toUpperCase() : null;
    const toCur = req.query.to ? String(req.query.to).toUpperCase() : null;
    const dateFrom = safeDateStr(req.query.date_from, null);
    const dateTo = safeDateStr(req.query.date_to, null);

    let sql = 'SELECT * FROM exchange_rates WHERE 1=1';
    const params = [];

    if (fromCur) { sql += ' AND from_currency = ?'; params.push(fromCur); }
    if (toCur) { sql += ' AND to_currency = ?'; params.push(toCur); }
    if (dateFrom) { sql += ' AND rate_date >= ?'; params.push(dateFrom); }
    if (dateTo) { sql += ' AND rate_date <= ?'; params.push(dateTo); }

    sql += ' ORDER BY rate_date DESC LIMIT 1000';

    try {
        const db = await getDatabase();
        db.all(sql, params, (err, rows) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('Exchange rates list error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get latest rate for a currency pair
router.get('/latest', auditMiddleware('accounting', 'read'), async (req, res) => {
    const fromCur = String(req.query.from || '').toUpperCase();
    const toCur = String(req.query.to || '').toUpperCase();

    if (!fromCur || !toCur) {
        return res.status(400).json({ error: 'from and to currency required' });
    }

    try {
        const db = await getDatabase();
        db.get(
            'SELECT * FROM exchange_rates WHERE from_currency = ? AND to_currency = ? ORDER BY rate_date DESC LIMIT 1',
            [fromCur, toCur],
            (err, row) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                if (!row) return res.status(404).json({ error: 'Rate not found' });
                res.json(row);
            }
        );
    } catch (e) {
        logger.error('Exchange rates latest error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Create/update exchange rate (with validation)
router.post('/',
    checkPermission('accounting', 'update'),
    validate(accountingSchemas.exchangeRate),
    auditMiddleware('accounting', 'update'),
    async (req, res) => {
        const { from_currency, to_currency, rate, rate_date, source } = req.body;

        try {
            const db = await getDatabase();
            db.run(
                `INSERT INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT (from_currency, to_currency, rate_date) DO UPDATE SET rate = EXCLUDED.rate, source = EXCLUDED.source`,
                [from_currency.toUpperCase(), to_currency.toUpperCase(), rate, rate_date, source || null],
                function (err) {
                    if (err) return res.status(500).json({ error: 'Database error' });
                    res.status(201).json({
                        id: this.lastID,
                        from_currency: from_currency.toUpperCase(),
                        to_currency: to_currency.toUpperCase(),
                        rate,
                        rate_date
                    });
                }
            );
        } catch (e) {
            logger.error('Exchange rate upsert error:', e);
            res.status(500).json({ error: 'Internal error' });
        }
    }
);

// Delete exchange rate
router.delete('/',
    checkPermission('accounting', 'update'),
    auditMiddleware('accounting', 'update'),
    async (req, res) => {
        const id = Number(req.query.id || req.body?.id);
        const fromCur = req.query.from || req.body?.from_currency;
        const toCur = req.query.to || req.body?.to_currency;
        const date = req.query.rate_date || req.body?.rate_date;

        if (!Number.isFinite(id) && (!fromCur || !toCur || !date)) {
            return res.status(400).json({ error: 'Provide id OR from, to, and rate_date' });
        }

        try {
            const db = await getDatabase();

            if (Number.isFinite(id)) {
                db.run('DELETE FROM exchange_rates WHERE id = ?', [id], function (err) {
                    if (err) return res.status(500).json({ error: 'Database error' });
                    res.json({ deleted: this.changes > 0 });
                });
            } else {
                db.run(
                    'DELETE FROM exchange_rates WHERE from_currency = ? AND to_currency = ? AND rate_date = ?',
                    [fromCur.toUpperCase(), toCur.toUpperCase(), date],
                    function (err) {
                        if (err) return res.status(500).json({ error: 'Database error' });
                        res.json({ deleted: this.changes > 0 });
                    }
                );
            }
        } catch (e) {
            logger.error('Exchange rate delete error:', e);
            res.status(500).json({ error: 'Internal error' });
        }
    }
);

module.exports = router;

