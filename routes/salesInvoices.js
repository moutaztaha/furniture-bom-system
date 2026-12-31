/**
 * Sales Invoices Route
 * Handles the full COGS workflow:
 * - Auto-generate sales invoice from order delivery
 * - CRUD for sales invoices and line items
 * - Auto-post Revenue + COGS journal entries
 * - Edit prices/qty/discounts on draft invoices
 * - Void/reverse posted invoices (reverses JEs)
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { logger } = require('../utils/logger');

function generateSalesInvoiceNo() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const rand = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `SI-${y}${m}${d}-${hh}${mm}${ss}-${rand}`;
}

/**
 * Helper: compute BOM unit cost (mirrors orders.js logic)
 * Includes BOTH material costs AND operations (labor/machine/overhead)
 */
async function computeBomUnitCost(db, bomModelId) {
    return new Promise((resolve, reject) => {
        db.all(`
            SELECT m.current_cost AS material_cost, m.purchase_to_stock, m.bom_to_stock, bi.quantity AS bom_qty
            FROM bom_items bi JOIN materials m ON bi.material_id = m.id
            WHERE bi.bom_model_id = ?
        `, [bomModelId], (err, rows) => {
            if (err) return reject(err);
            let materialSum = 0;
            for (const row of rows || []) {
                const materialCost = Number(row.material_cost) || 0;
                const bomQty = Number(row.bom_qty) || 0;
                const p2s = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
                const b2s = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
                materialSum += bomQty * (materialCost * b2s / p2s);
            }

            // Add operations cost (labor, machine, overhead)
            db.all(`SELECT cost_per_unit, time_minutes, rate_per_hour FROM bom_operations WHERE bom_model_id = ?`, [bomModelId], (opErr, ops) => {
                let opsSum = 0;
                for (const op of ops || []) {
                    const flat = Number(op.cost_per_unit) || 0;
                    if (flat > 0) { opsSum += flat; continue; }
                    const mins = Number(op.time_minutes) || 0;
                    const rate = Number(op.rate_per_hour) || 0;
                    if (mins > 0 && rate > 0) opsSum += (mins / 60) * rate;
                }
                resolve(materialSum + opsSum);
            });
        });
    });
}

// ==========================================
// LIST all sales invoices
// ==========================================
router.get('/', auditMiddleware('sales_invoices', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        const { status, from, to, customer_id, order_id } = req.query || {};
        let sql = `SELECT * FROM sales_invoices WHERE 1=1`;
        const params = [];
        if (status) { sql += ` AND status = ?`; params.push(status.toUpperCase()); }
        if (from) { sql += ` AND invoice_date >= ?`; params.push(from); }
        if (to) { sql += ` AND invoice_date <= ?`; params.push(to); }
        if (customer_id) { sql += ` AND customer_id = ?`; params.push(Number(customer_id)); }
        if (order_id) { sql += ` AND order_id = ?`; params.push(Number(order_id)); }
        sql += ` ORDER BY created_at DESC`;
        db.all(sql, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list sales invoices' });
            res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// GET single sales invoice with items
// ==========================================
router.get('/:id', auditMiddleware('sales_invoices', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT * FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        const items = await new Promise((r, j) => {
            db.all(`SELECT sii.*, bm.name as bom_name FROM sales_invoice_items sii LEFT JOIN bom_models bm ON sii.bom_model_id = bm.id WHERE sii.sales_invoice_id = ? ORDER BY sii.id`, [id], (e, rows) => e ? j(e) : r(rows));
        });
        db.close();
        res.json({ ...invoice, items: items || [] });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// AUTO-GENERATE sales invoice from order
// Called when order status changes to delivered/shipped
// POST /api/sales-invoices/from-order
// ==========================================
router.post('/from-order', authenticateToken, checkPermission('sales_invoices', 'create'), auditMiddleware('sales_invoices', 'create'), async (req, res) => {
    const { order_id, tax_rate = 0, notes } = req.body || {};
    if (!order_id) return res.status(400).json({ error: 'order_id is required' });

    try {
        const db = await getDatabase();

        // Get order
        const order = await new Promise((r, j) => {
            db.get(`SELECT * FROM orders WHERE id = ?`, [order_id], (e, row) => e ? j(e) : r(row));
        });
        if (!order) { db.close(); return res.status(404).json({ error: 'Order not found' }); }

        // Check no existing invoice for this order
        const existing = await new Promise((r, j) => {
            db.get(`SELECT id FROM sales_invoices WHERE order_id = ? AND status != 'VOID'`, [order_id], (e, row) => e ? j(e) : r(row));
        });
        if (existing) { db.close(); return res.status(400).json({ error: 'Sales invoice already exists for this order', existing_invoice_id: existing.id }); }

        // Get order items with BOM details
        const orderItems = await new Promise((r, j) => {
            db.all(`SELECT oi.*, bm.name as bom_name FROM order_items oi LEFT JOIN bom_models bm ON oi.bom_model_id = bm.id WHERE oi.order_id = ?`, [order_id], (e, rows) => e ? j(e) : r(rows));
        });

        if (!orderItems || orderItems.length === 0) { db.close(); return res.status(400).json({ error: 'Order has no items' }); }

        // Compute costs and build invoice lines
        let totalCost = 0, subtotal = 0;
        const lines = [];

        for (const item of orderItems) {
            const qty = Number(item.quantity) || 0;
            let unitCost = 0;

            if (item.bom_model_id) {
                unitCost = await computeBomUnitCost(db, item.bom_model_id);
            } else {
                unitCost = Number(item.unit_cost) || 0;
            }

            const sellingPrice = Number(item.selling_price) || 0;
            const discountPct = Number(item.discount_pct) || 0;
            const discountedPrice = sellingPrice * (1 - discountPct / 100);
            const lineTotal = discountedPrice * qty;
            const lineCost = unitCost * qty;

            totalCost += lineCost;
            subtotal += lineTotal;

            lines.push({
                order_item_id: item.id,
                bom_model_id: item.bom_model_id,
                description: item.bom_name || `Item #${item.id}`,
                quantity: qty,
                unit_cost: unitCost,
                selling_price: sellingPrice,
                discount_pct: discountPct,
                line_total: lineTotal,
                line_cost: lineCost
            });
        }

        const taxAmt = subtotal * (Number(tax_rate) / 100);
        const totalAmount = subtotal + taxAmt;
        const grossProfit = subtotal - totalCost;
        const invoiceNo = generateSalesInvoiceNo();

        // Create invoice + items in transaction
        const invoiceId = await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                db.run(
                    `INSERT INTO sales_invoices (invoice_no, order_id, customer_id, customer_name, invoice_date, currency, subtotal, tax_rate, tax_amount, total_amount, total_cost, gross_profit, status, notes, created_by)
                     VALUES (?, ?, ?, ?, CURRENT_DATE, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
                    [invoiceNo, order_id, order.customer_id || null, order.customer_name, order.currency || 'EGP',
                        subtotal, tax_rate, taxAmt, totalAmount, totalCost, grossProfit,
                        notes || null, (req.user && req.user.id) || null],
                    function (err) {
                        if (err) { db.run('ROLLBACK'); return reject(err); }
                        const invId = this.lastID;
                        const stmt = db.prepare(
                            `INSERT INTO sales_invoice_items (sales_invoice_id, order_item_id, bom_model_id, description, quantity, unit_cost, selling_price, discount_pct, line_total, line_cost)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
                        );
                        for (const line of lines) {
                            stmt.run([invId, line.order_item_id, line.bom_model_id, line.description, line.quantity,
                                line.unit_cost, line.selling_price, line.discount_pct, line.line_total, line.line_cost]);
                        }
                        stmt.finalize((fErr) => {
                            if (fErr) { db.run('ROLLBACK'); return reject(fErr); }
                            db.run('COMMIT');
                            resolve(invId);
                        });
                    }
                );
            });
        });

        db.close();
        res.status(201).json({
            id: invoiceId,
            invoice_no: invoiceNo,
            order_id,
            status: 'DRAFT',
            subtotal, tax_amount: taxAmt, total_amount: totalAmount,
            total_cost: totalCost, gross_profit: grossProfit,
            items_count: lines.length,
            message: 'Sales invoice created as DRAFT. Review and POST to generate journal entries.'
        });
    } catch (e) {
        logger.error('Sales invoice from order error:', e);
        res.status(500).json({ error: e.message || 'Failed to generate sales invoice' });
    }
});

// ==========================================
// EDIT sales invoice (DRAFT only — or any status for admin)
// PUT /api/sales-invoices/:id
// ==========================================
router.put('/:id', authenticateToken, checkPermission('sales_invoices', 'update'), auditMiddleware('sales_invoices', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { tax_rate, discount_amount, notes, due_date, items } = req.body || {};

    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT * FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (invoice.status === 'VOID') { db.close(); return res.status(400).json({ error: 'Cannot edit voided invoice' }); }

        // If posted, warn that JEs need reversal
        const wasPosted = invoice.status === 'POSTED';

        // If editing items, recalculate totals
        if (Array.isArray(items)) {
            let newSubtotal = 0, newCost = 0;

            await new Promise((resolve, reject) => {
                db.serialize(() => {
                    db.run('BEGIN');
                    // Delete old items
                    db.run(`DELETE FROM sales_invoice_items WHERE sales_invoice_id = ?`, [id]);

                    const stmt = db.prepare(
                        `INSERT INTO sales_invoice_items (sales_invoice_id, order_item_id, bom_model_id, description, quantity, unit_cost, selling_price, discount_pct, line_total, line_cost)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
                    );

                    for (const item of items) {
                        const qty = Number(item.quantity) || 0;
                        const sp = Number(item.selling_price) || 0;
                        const uc = Number(item.unit_cost) || 0;
                        const dp = Number(item.discount_pct) || 0;
                        const lineTotal = sp * (1 - dp / 100) * qty;
                        const lineCost = uc * qty;
                        newSubtotal += lineTotal;
                        newCost += lineCost;

                        stmt.run([id, item.order_item_id || null, item.bom_model_id || null,
                            item.description || '', qty, uc, sp, dp, lineTotal, lineCost]);
                    }

                    stmt.finalize((fErr) => {
                        if (fErr) { db.run('ROLLBACK'); return reject(fErr); }

                        const tr = tax_rate !== undefined ? Number(tax_rate) : Number(invoice.tax_rate) || 0;
                        const da = discount_amount !== undefined ? Number(discount_amount) : Number(invoice.discount_amount) || 0;
                        const taxAmt = newSubtotal * (tr / 100);
                        const totalAmt = newSubtotal + taxAmt - da;
                        const gp = newSubtotal - newCost;

                        // If was posted, reverse old JEs and set back to DRAFT
                        const newStatus = wasPosted ? 'DRAFT' : invoice.status;

                        db.run(`UPDATE sales_invoices SET subtotal = ?, tax_rate = ?, tax_amount = ?, discount_amount = ?,
                                total_amount = ?, total_cost = ?, gross_profit = ?, notes = COALESCE(?, notes),
                                due_date = COALESCE(?, due_date), status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                            [newSubtotal, tr, taxAmt, da, totalAmt, newCost, gp,
                                notes || null, due_date || null, newStatus, id],
                            function (err) {
                                if (err) { db.run('ROLLBACK'); return reject(err); }

                                // If was posted, void old JEs
                                if (wasPosted) {
                                    const voidJE = (jeId, cb) => {
                                        if (!jeId) return cb();
                                        db.run(`UPDATE accounting_journal_entries SET status = 'VOID', voided_at = CURRENT_TIMESTAMP WHERE id = ?`, [jeId], cb);
                                    };
                                    voidJE(invoice.revenue_je_id, () => {
                                        voidJE(invoice.cogs_je_id, () => {
                                            db.run(`UPDATE sales_invoices SET revenue_je_id = NULL, cogs_je_id = NULL WHERE id = ?`, [id]);
                                            db.run('COMMIT');
                                            resolve();
                                        });
                                    });
                                } else {
                                    db.run('COMMIT');
                                    resolve();
                                }
                            }
                        );
                    });
                });
            });

            db.close();
            return res.json({
                id, status: wasPosted ? 'DRAFT' : invoice.status,
                message: wasPosted
                    ? 'Invoice updated. Previous journal entries voided. Re-post to generate new JEs.'
                    : 'Invoice updated successfully.'
            });
        }

        // Header-only update (no items change)
        const updates = [];
        const params = [];
        if (tax_rate !== undefined) { updates.push('tax_rate = ?'); params.push(Number(tax_rate)); }
        if (discount_amount !== undefined) { updates.push('discount_amount = ?'); params.push(Number(discount_amount)); }
        if (notes !== undefined) { updates.push('notes = ?'); params.push(notes); }
        if (due_date) { updates.push('due_date = ?'); params.push(due_date); }

        if (updates.length) {
            // Recalculate totals if tax/discount changed
            if (tax_rate !== undefined || discount_amount !== undefined) {
                const tr = tax_rate !== undefined ? Number(tax_rate) : Number(invoice.tax_rate);
                const da = discount_amount !== undefined ? Number(discount_amount) : Number(invoice.discount_amount);
                const sub = Number(invoice.subtotal);
                const taxAmt = sub * (tr / 100);
                updates.push('tax_amount = ?', 'total_amount = ?');
                params.push(taxAmt, sub + taxAmt - da);
            }
            updates.push('updated_at = CURRENT_TIMESTAMP');
            params.push(id);
            db.run(`UPDATE sales_invoices SET ${updates.join(', ')} WHERE id = ?`, params, function (err) {
                db.close();
                if (err) return res.status(500).json({ error: 'Failed to update' });
                res.json({ id, updated: true });
            });
        } else {
            db.close();
            res.status(400).json({ error: 'No fields to update' });
        }
    } catch (e) {
        logger.error('Sales invoice update error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// ==========================================
// POST (finalize) sales invoice → auto-generate JEs
// POST /api/sales-invoices/:id/post
// Creates two journal entries:
// 1. Revenue JE: Debit AR, Credit Revenue
// 2. COGS JE:    Debit COGS, Credit Inventory
// ==========================================
router.post('/:id/post', authenticateToken, checkPermission('sales_invoices', 'update'), auditMiddleware('sales_invoices', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const {
        ar_account = '1200',       // Accounts Receivable
        revenue_account = '4001',  // Revenue/Sales
        cogs_account = '5001',     // Cost of Goods Sold
        inventory_account = '1300' // Inventory asset
    } = req.body || {};

    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT * FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (invoice.status === 'POSTED') { db.close(); return res.status(400).json({ error: 'Already posted' }); }
        if (invoice.status === 'VOID') { db.close(); return res.status(400).json({ error: 'Cannot post voided invoice' }); }

        const totalAmount = Number(invoice.total_amount) || 0;
        const totalCost = Number(invoice.total_cost) || 0;
        const ref = invoice.invoice_no;
        const entryDate = invoice.invoice_date || new Date().toISOString();
        const currency = invoice.currency || 'EGP';

        const result = await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');

                // 1. Revenue JE: Debit AR, Credit Revenue
                db.run(
                    `INSERT INTO accounting_journal_entries (reference, entry_date, description, currency, status, created_at, updated_at)
                     VALUES (?, ?, ?, ?, 'POSTED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                    [`${ref}-REV`, entryDate, `Sales Revenue - ${ref} - ${invoice.customer_name || ''}`, currency],
                    function (err) {
                        if (err) { db.run('ROLLBACK'); return reject(err); }
                        const revenueJeId = this.lastID;

                        // Debit Accounts Receivable
                        db.run(`INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description) VALUES (?, ?, ?, 0, ?)`,
                            [revenueJeId, ar_account, totalAmount, `AR - ${ref}`]);
                        // Credit Revenue
                        db.run(`INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description) VALUES (?, ?, 0, ?, ?)`,
                            [revenueJeId, revenue_account, totalAmount, `Sales Revenue - ${ref}`],
                            (err2) => {
                                if (err2) { db.run('ROLLBACK'); return reject(err2); }

                                // 2. COGS JE: Debit COGS, Credit Inventory
                                db.run(
                                    `INSERT INTO accounting_journal_entries (reference, entry_date, description, currency, status, created_at, updated_at)
                                     VALUES (?, ?, ?, ?, 'POSTED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                                    [`${ref}-COGS`, entryDate, `COGS - ${ref}`, currency],
                                    function (err3) {
                                        if (err3) { db.run('ROLLBACK'); return reject(err3); }
                                        const cogsJeId = this.lastID;

                                        // Debit COGS
                                        db.run(`INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description) VALUES (?, ?, ?, 0, ?)`,
                                            [cogsJeId, cogs_account, totalCost, `COGS - ${ref}`]);
                                        // Credit Inventory
                                        db.run(`INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description) VALUES (?, ?, 0, ?, ?)`,
                                            [cogsJeId, inventory_account, totalCost, `Inventory reduction - ${ref}`],
                                            (err4) => {
                                                if (err4) { db.run('ROLLBACK'); return reject(err4); }

                                                // Update invoice with JE references
                                                db.run(`UPDATE sales_invoices SET status = 'POSTED', revenue_je_id = ?, cogs_je_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                                                    [revenueJeId, cogsJeId, id],
                                                    (err5) => {
                                                        if (err5) { db.run('ROLLBACK'); return reject(err5); }
                                                        db.run('COMMIT');
                                                        resolve({ revenueJeId, cogsJeId });
                                                    }
                                                );
                                            }
                                        );
                                    }
                                );
                            }
                        );
                    }
                );
            });
        });

        db.close();
        res.json({
            id, status: 'POSTED',
            revenue_je_id: result.revenueJeId,
            cogs_je_id: result.cogsJeId,
            total_amount: totalAmount,
            total_cost: totalCost,
            gross_profit: totalAmount - totalCost,
            message: 'Sales invoice posted. Revenue and COGS journal entries created.'
        });
    } catch (e) {
        logger.error('Sales invoice post error:', e);
        res.status(500).json({ error: e.message || 'Failed to post sales invoice' });
    }
});

// ==========================================
// VOID sales invoice → reverse JEs
// POST /api/sales-invoices/:id/void
// ==========================================
router.post('/:id/void', authenticateToken, checkPermission('sales_invoices', 'update'), auditMiddleware('sales_invoices', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { reason } = req.body || {};

    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT * FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (invoice.status === 'VOID') { db.close(); return res.status(400).json({ error: 'Already voided' }); }

        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');

                // Void the JEs if they exist
                if (invoice.revenue_je_id) {
                    db.run(`UPDATE accounting_journal_entries SET status = 'VOID', voided_at = CURRENT_TIMESTAMP WHERE id = ?`, [invoice.revenue_je_id]);
                }
                if (invoice.cogs_je_id) {
                    db.run(`UPDATE accounting_journal_entries SET status = 'VOID', voided_at = CURRENT_TIMESTAMP WHERE id = ?`, [invoice.cogs_je_id]);
                }

                // Update invoice
                db.run(`UPDATE sales_invoices SET status = 'VOID', notes = COALESCE(notes, '') || ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [reason ? `\n[VOID: ${reason}]` : '\n[VOIDED]', id],
                    function (err) {
                        if (err) { db.run('ROLLBACK'); return reject(err); }
                        db.run('COMMIT');
                        resolve();
                    }
                );
            });
        });

        db.close();
        res.json({
            id, status: 'VOID',
            revenue_je_voided: !!invoice.revenue_je_id,
            cogs_je_voided: !!invoice.cogs_je_id,
            message: 'Sales invoice voided. All related journal entries reversed.'
        });
    } catch (e) {
        logger.error('Sales invoice void error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// ==========================================
// DELETE draft sales invoice
// ==========================================
router.delete('/:id', authenticateToken, checkPermission('sales_invoices', 'delete'), auditMiddleware('sales_invoices', 'delete'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT status FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (invoice.status === 'POSTED') { db.close(); return res.status(400).json({ error: 'Cannot delete posted invoice. Void it first.' }); }

        db.serialize(() => {
            db.run('BEGIN');
            db.run(`DELETE FROM sales_invoice_items WHERE sales_invoice_id = ?`, [id]);
            db.run(`DELETE FROM sales_invoices WHERE id = ?`, [id], function (err) {
                if (err) { db.run('ROLLBACK'); db.close(); return res.status(500).json({ error: 'Failed to delete' }); }
                db.run('COMMIT');
                db.close();
                res.json({ id, deleted: true });
            });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// RECALCULATE actual cost from material requisitions
// Pulls real issued costs and updates the invoice with:
// - actual_material_cost (from requisitions)
// - total_cost stays as BOM estimate for comparison
// - cost_variance = actual - BOM estimate
// - variance_pct = (variance / BOM estimate) * 100
// ==========================================
router.post('/:id/recalculate-actual-cost', authenticateToken, checkPermission('sales_invoices', 'update'), auditMiddleware('sales_invoices', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT * FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }

        // Sum actual issued costs from material requisition items linked to this order
        const orderId = invoice.order_id;
        const actualData = await new Promise((r, j) => {
            db.get(`
                SELECT COALESCE(SUM(mri.line_cost), 0) as actual_total
                FROM material_requisition_items mri
                WHERE mri.sales_order_id = ? AND mri.status IN ('ISSUED', 'PARTIAL')
            `, [orderId], (e, row) => e ? j(e) : r(row));
        });

        const actualCost = Number(actualData?.actual_total) || 0;
        const bomEstimate = Number(invoice.total_cost) || 0;
        const variance = actualCost - bomEstimate;
        const variancePct = bomEstimate > 0 ? ((variance / bomEstimate) * 100) : 0;

        db.run(`UPDATE sales_invoices SET actual_material_cost = ?, cost_variance = ?, variance_pct = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [actualCost, variance, Math.round(variancePct * 100) / 100, id],
            function (err) {
                db.close();
                if (err) return res.status(500).json({ error: 'Failed to update' });
                res.json({
                    id,
                    bom_estimated_cost: bomEstimate,
                    actual_material_cost: actualCost,
                    cost_variance: variance,
                    variance_pct: Math.round(variancePct * 100) / 100,
                    variance_direction: variance > 0 ? 'OVER_BUDGET' : variance < 0 ? 'UNDER_BUDGET' : 'ON_TARGET',
                    gross_profit_bom: Number(invoice.subtotal) - bomEstimate,
                    gross_profit_actual: Number(invoice.subtotal) - actualCost,
                    message: `Actual cost updated. Variance: ${variance >= 0 ? '+' : ''}${variance.toFixed(2)} (${variancePct.toFixed(1)}%)`
                });
            }
        );
    } catch (e) {
        logger.error('Recalculate actual cost error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// ==========================================
// COST ANALYSIS — full breakdown for accountant
// GET /api/sales-invoices/:id/cost-analysis
// Shows BOM estimate vs actual vs variance per material
// ==========================================
router.get('/:id/cost-analysis', auditMiddleware('sales_invoices', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const invoice = await new Promise((r, j) => {
            db.get(`SELECT * FROM sales_invoices WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Not found' }); }

        // BOM breakdown (estimated)
        const bomItems = await new Promise((r, j) => {
            db.all(`SELECT sii.*, bm.name as bom_name FROM sales_invoice_items sii LEFT JOIN bom_models bm ON sii.bom_model_id = bm.id WHERE sii.sales_invoice_id = ?`, [id], (e, rows) => e ? j(e) : r(rows));
        });

        // Operations breakdown — query all operations for BOMs in this invoice
        const bomIds = [...new Set((bomItems || []).map(i => i.bom_model_id).filter(Boolean))];
        let operationsBreakdown = [];
        let operationsTotalCost = 0;
        if (bomIds.length > 0) {
            const placeholders = bomIds.map(() => '?').join(',');
            operationsBreakdown = await new Promise((r, j) => {
                db.all(`
                    SELECT bo.*, bm.name as bom_name,
                           sii.quantity as order_qty
                    FROM bom_operations bo
                    JOIN bom_models bm ON bo.bom_model_id = bm.id
                    LEFT JOIN sales_invoice_items sii ON sii.bom_model_id = bo.bom_model_id AND sii.sales_invoice_id = ?
                    WHERE bo.bom_model_id IN (${placeholders})
                    ORDER BY bo.bom_model_id, bo.sort_order
                `, [id, ...bomIds], (e, rows) => e ? j(e) : r(rows || []));
            });
            // Calculate effective costs per operation × order quantity
            operationsBreakdown = operationsBreakdown.map(op => {
                let unitCost = Number(op.cost_per_unit) || 0;
                if (unitCost === 0 && Number(op.time_minutes) > 0 && Number(op.rate_per_hour) > 0) {
                    unitCost = (Number(op.time_minutes) / 60) * Number(op.rate_per_hour);
                }
                const qty = Number(op.order_qty) || 1;
                const totalCost = unitCost * qty;
                operationsTotalCost += totalCost;
                return { ...op, effective_unit_cost: unitCost, total_cost: totalCost };
            });
        }

        // Actual consumption breakdown
        const actualItems = await new Promise((r, j) => {
            db.all(`
                SELECT mri.material_id, m.name as material_name, m.stock_unit,
                       SUM(mri.issued_qty) as total_issued,
                       AVG(mri.unit_cost_at_issue) as avg_unit_cost,
                       SUM(mri.line_cost) as actual_cost,
                       SUM(mri.issued_qty * mri.bom_estimated_cost) as bom_est_cost,
                       SUM(mri.line_cost) - SUM(mri.issued_qty * mri.bom_estimated_cost) as line_variance
                FROM material_requisition_items mri
                JOIN materials m ON mri.material_id = m.id
                WHERE mri.sales_order_id = ? AND mri.status IN ('ISSUED', 'PARTIAL')
                GROUP BY mri.material_id, m.name, m.stock_unit
                ORDER BY ABS(SUM(mri.line_cost) - SUM(mri.issued_qty * mri.bom_estimated_cost)) DESC
            `, [invoice.order_id], (e, rows) => e ? j(e) : r(rows));
        });

        db.close();

        const bomEstTotal = Number(invoice.total_cost) || 0;
        const actualTotal = Number(invoice.actual_material_cost) || 0;
        const variance = actualTotal - bomEstTotal;
        const variancePct = bomEstTotal > 0 ? ((variance / bomEstTotal) * 100) : 0;

        res.json({
            invoice_id: id,
            invoice_no: invoice.invoice_no,
            order_id: invoice.order_id,
            customer: invoice.customer_name,

            // Revenue side
            subtotal: Number(invoice.subtotal),
            tax_amount: Number(invoice.tax_amount),
            total_revenue: Number(invoice.total_amount),

            // Cost comparison (includes materials + operations)
            bom_estimated_cost: bomEstTotal,
            actual_material_cost: actualTotal,
            cost_variance: variance,
            variance_pct: Math.round(variancePct * 100) / 100,
            variance_direction: variance > 0 ? 'OVER_BUDGET' : variance < 0 ? 'UNDER_BUDGET' : 'ON_TARGET',

            // Operations cost breakdown (non-material: labor, machine, overhead)
            operations_total_cost: operationsTotalCost,
            operations_breakdown: operationsBreakdown,

            // Profit comparison
            gross_profit_bom_estimate: Number(invoice.subtotal) - bomEstTotal,
            gross_profit_actual: Number(invoice.subtotal) - actualTotal,
            margin_bom_pct: Number(invoice.subtotal) > 0 ? (((Number(invoice.subtotal) - bomEstTotal) / Number(invoice.subtotal)) * 100).toFixed(1) : 0,
            margin_actual_pct: Number(invoice.subtotal) > 0 ? (((Number(invoice.subtotal) - actualTotal) / Number(invoice.subtotal)) * 100).toFixed(1) : 0,

            // Detailed breakdowns
            bom_line_items: bomItems || [],
            actual_consumption: actualItems || []
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

module.exports = router;

