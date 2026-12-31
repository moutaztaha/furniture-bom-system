/**
 * Quotations & Costing Routes
 * Create quotes, auto-cost from BOM, convert to orders
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');
const { logger } = require('../utils/logger');

/**
 * GET /api/quotations
 */
router.get('/', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const { status, search } = req.query;
        let sql = `SELECT q.*, c.name as customer_display_name FROM quotations q LEFT JOIN customers c ON q.customer_id = c.id WHERE 1=1`;
        const params = [];
        if (status) { sql += ` AND q.status = ?`; params.push(status); }
        if (search) { sql += ` AND (q.quote_number LIKE ? OR q.customer_name LIKE ?)`; params.push(`%${search}%`, `%${search}%`); }
        sql += ` ORDER BY q.created_at DESC`;

        db.all(sql, params, (err, rows) => { db.close(); if (err) return res.status(500).json({ error: err.message }); res.json(rows || []); });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

/**
 * GET /api/quotations/stats
 */
router.get('/stats', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const stats = await new Promise((r, j) => {
            db.get(`
                SELECT COUNT(*) as total,
                    SUM(CASE WHEN status = 'DRAFT' THEN 1 ELSE 0 END) as drafts,
                    SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) as sent,
                    SUM(CASE WHEN status = 'ACCEPTED' THEN 1 ELSE 0 END) as accepted,
                    SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) as rejected,
                    SUM(CASE WHEN status = 'CONVERTED' THEN 1 ELSE 0 END) as converted,
                    ROUND(AVG(margin_pct), 1) as avg_margin,
                    SUM(total_amount) as total_value
                FROM quotations
            `, [], (e, row) => e ? j(e) : r(row));
        });
        db.close();
        res.json(stats);
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

/**
 * GET /api/quotations/:id
 */
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const quote = await new Promise((r, j) => {
            db.get(`SELECT * FROM quotations WHERE id = ?`, [req.params.id], (e, row) => e ? j(e) : r(row));
        });
        if (!quote) { db.close(); return res.status(404).json({ error: 'Not found' }); }

        const items = await new Promise((r, j) => {
            db.all(`SELECT qi.*, bm.name as bom_name FROM quotation_items qi LEFT JOIN bom_models bm ON qi.bom_model_id = bm.id WHERE qi.quotation_id = ?`, [req.params.id], (e, rows) => e ? j(e) : r(rows || []));
        });
        db.close();
        res.json({ ...quote, items });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

/**
 * POST /api/quotations
 */
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { customer_id, customer_name, valid_until, tax_rate, discount_pct, notes, items } = req.body;
        const db = await getDatabase();

        // Generate quote number
        const cnt = await new Promise((r, j) => { db.get(`SELECT COUNT(*) as c FROM quotations`, [], (e, row) => e ? j(e) : r(row)); });
        const quoteNumber = `QT-${String((cnt?.c || 0) + 1).padStart(5, '0')}`;

        // Calculate totals
        let subtotal = 0, totalCost = 0;
        const parsedItems = (items || []).map(item => {
            const qty = parseFloat(item.quantity) || 1;
            const price = parseFloat(item.selling_price) || 0;
            const cost = parseFloat(item.unit_cost) || 0;
            const lineTotal = qty * price;
            const lineCost = qty * cost;
            subtotal += lineTotal;
            totalCost += lineCost;
            return { ...item, quantity: qty, selling_price: price, unit_cost: cost, line_total: lineTotal, line_cost: lineCost };
        });

        const discPct = parseFloat(discount_pct) || 0;
        const discountAmount = subtotal * discPct / 100;
        const afterDiscount = subtotal - discountAmount;
        const taxRt = parseFloat(tax_rate) || 0;
        const taxAmount = afterDiscount * taxRt / 100;
        const totalAmount = afterDiscount + taxAmount;
        const marginPct = totalAmount > 0 ? ((totalAmount - totalCost) / totalAmount * 100) : 0;

        const result = await new Promise((resolve, reject) => {
            db.run(`
                INSERT INTO quotations (quote_number, customer_id, customer_name, valid_until, subtotal, tax_rate, tax_amount, discount_pct, discount_amount, total_amount, total_cost, margin_pct, notes, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [quoteNumber, customer_id || null, customer_name || '', valid_until || null, subtotal, taxRt, taxAmount, discPct, discountAmount, totalAmount, totalCost, Math.round(marginPct * 100) / 100, notes || null, req.user?.id || null],
                function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
        });

        // Insert items
        for (const item of parsedItems) {
            await new Promise((r, j) => {
                db.run(`INSERT INTO quotation_items (quotation_id, bom_model_id, description, quantity, unit_cost, selling_price, line_total, line_cost, notes)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [result.id, item.bom_model_id || null, item.description || '', item.quantity, item.unit_cost, item.selling_price, item.line_total, item.line_cost, item.notes || null],
                    (e) => e ? j(e) : r());
            });
        }

        db.close();
        res.status(201).json({ id: result.id, quote_number: quoteNumber, message: 'Quotation created' });
    } catch (e) {
        logger.error('Create quotation error:', e);
        res.status(500).json({ error: e.message || 'Internal error' });
    }
});

/**
 * PUT /api/quotations/:id/status
 */
router.put('/:id/status', authenticateToken, async (req, res) => {
    try {
        const { status } = req.body;
        const valid = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED'];
        if (!valid.includes(status)) return res.status(400).json({ error: `Invalid status` });

        const db = await getDatabase();
        await new Promise((r, j) => {
            db.run(`UPDATE quotations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, req.params.id], (e) => e ? j(e) : r());
        });
        db.close();
        res.json({ message: `Status changed to ${status}` });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

/**
 * POST /api/quotations/:id/convert-to-order
 * Convert an accepted quotation to a sales order
 */
router.post('/:id/convert-to-order', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const quote = await new Promise((r, j) => {
            db.get(`SELECT * FROM quotations WHERE id = ?`, [req.params.id], (e, row) => e ? j(e) : r(row));
        });
        if (!quote) { db.close(); return res.status(404).json({ error: 'Quotation not found' }); }
        if (quote.status === 'CONVERTED') { db.close(); return res.status(400).json({ error: 'Already converted' }); }

        const items = await new Promise((r, j) => {
            db.all(`SELECT * FROM quotation_items WHERE quotation_id = ?`, [req.params.id], (e, rows) => e ? j(e) : r(rows || []));
        });

        // Create order
        const orderCnt = await new Promise((r, j) => { db.get(`SELECT COUNT(*) as c FROM orders`, [], (e, row) => e ? j(e) : r(row)); });
        const orderNumber = `ORD-${String((orderCnt?.c || 0) + 1).padStart(5, '0')}`;

        const orderResult = await new Promise((resolve, reject) => {
            db.run(`INSERT INTO orders (order_number, customer_name, customer_id, status, total_amount, notes)
                VALUES (?, ?, ?, 'CONFIRMED', ?, ?)`,
                [orderNumber, quote.customer_name, quote.customer_id, quote.total_amount, `Converted from ${quote.quote_number}`],
                function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
        });

        // Create order items
        for (const item of items) {
            await new Promise((r, j) => {
                db.run(`INSERT INTO order_items (order_id, bom_model_id, description, quantity, selling_price)
                    VALUES (?, ?, ?, ?, ?)`,
                    [orderResult.id, item.bom_model_id, item.description, item.quantity, item.selling_price],
                    (e) => e ? j(e) : r());
            });
        }

        // Mark quotation as converted
        await new Promise((r, j) => {
            db.run(`UPDATE quotations SET status = 'CONVERTED', converted_order_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [orderResult.id, req.params.id], (e) => e ? j(e) : r());
        });

        db.close();
        res.json({ message: 'Converted to order', order_id: orderResult.id, order_number: orderNumber });
    } catch (e) {
        logger.error('Convert to order error:', e);
        res.status(500).json({ error: e.message || 'Internal error' });
    }
});

/**
 * GET /api/quotations/bom-cost/:bomId
 * Get auto-calculated cost for a BOM
 */
router.get('/bom-cost/:bomId', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        const materialCost = await new Promise((r, j) => {
            db.get(`SELECT COALESCE(SUM(bi.quantity * m.current_cost), 0) as total
                FROM bom_items bi JOIN materials m ON bi.material_id = m.id
                WHERE bi.bom_model_id = ?`, [req.params.bomId], (e, row) => e ? j(e) : r(row));
        });
        const operationCost = await new Promise((r, j) => {
            db.get(`SELECT COALESCE(SUM(cost_per_unit + (time_minutes / 60.0 * rate_per_hour)), 0) as total
                FROM bom_operations WHERE bom_model_id = ?`, [req.params.bomId], (e, row) => e ? j(e) : r(row));
        });
        db.close();
        const total = (materialCost?.total || 0) + (operationCost?.total || 0);
        res.json({ material_cost: materialCost?.total || 0, operation_cost: operationCost?.total || 0, total_cost: total });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

/**
 * DELETE /api/quotations/:id
 */
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const db = await getDatabase();
        await new Promise((r, j) => { db.run(`DELETE FROM quotation_items WHERE quotation_id = ?`, [req.params.id], (e) => e ? j(e) : r()); });
        await new Promise((r, j) => { db.run(`DELETE FROM quotations WHERE id = ?`, [req.params.id], (e) => e ? j(e) : r()); });
        db.close();
        res.json({ message: 'Quotation deleted' });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

module.exports = router;
