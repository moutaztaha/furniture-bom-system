/**
 * Accounting Invoices Sub-module
 * Handles invoice CRUD, posting, and settlement
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../../database/init');
const { checkPermission } = require('../auth');
const { auditMiddleware } = require('../../middleware/auditMiddleware');
const logger = require('../../utils/logger');
const multer = require('multer');
const xlsx = require('xlsx');

// Configure multer for memory storage
const upload = multer({ storage: multer.memoryStorage() });

function safeDateStr(v, fallback) {
    if (!v) return fallback;
    const d = new Date(v);
    return isNaN(d.getTime()) ? fallback : d.toISOString();
}

// List invoices with filters
// Download Template
router.get('/template/download', auditMiddleware('accounting', 'read'), (req, res) => {
    const headers = ['supplier_id', 'invoice_no', 'invoice_date', 'currency', 'total_amount', 'subtotal_amount', 'tax_amount', 'status'];
    const csvContent = headers.join(',') + '\n' + '1,INV-001,2023-01-01,EGP,1140,1000,140,DRAFT';
    res.attachment('purchase_invoices_template.csv');
    res.send(csvContent);
});

// Export Invoices
router.get('/export/data', auditMiddleware('accounting', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`SELECT * FROM accounting_invoices ORDER BY id DESC`, [], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to export invoices' });
            const wb = xlsx.utils.book_new();
            const ws = xlsx.utils.json_to_sheet(rows);
            xlsx.utils.book_append_sheet(wb, ws, 'Invoices');
            const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
            res.attachment('purchase_invoices.xlsx');
            res.send(buf);
        });
    } catch (e) {
        logger.error('Invoices export error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Import Invoices
router.post('/action/import', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    try {
        const wb = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = xlsx.utils.sheet_to_json(sheet);
        if (!rows.length) return res.status(400).json({ error: 'File is empty' });

        const db = await getDatabase();
        let success = 0, failed = 0;
        const errors = [];

        await new Promise((resolve) => {
            db.serialize(() => {
                db.run('BEGIN TRANSACTION');
                const stmt = db.prepare(`
          INSERT INTO accounting_invoices (supplier_id, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_amount, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `);
                for (const row of rows) {
                    try {
                        if (!row.total_amount) {
                            failed++;
                            errors.push(`Row missing total_amount: ${JSON.stringify(row)}`);
                            continue;
                        }
                        stmt.run([
                            row.supplier_id ? Number(row.supplier_id) : null,
                            String(row.invoice_no || ''),
                            safeDateStr(row.invoice_date, new Date().toISOString()),
                            String(row.currency || 'EGP'),
                            Number(row.total_amount),
                            Number(row.subtotal_amount || 0),
                            Number(row.tax_amount || 0),
                            String(row.status || 'DRAFT').toUpperCase()
                        ], function (err) {
                            if (err) {
                                failed++;
                                errors.push(`Failed to insert ${row.invoice_no}: ${err.message}`);
                            } else {
                                success++;
                            }
                        });
                    } catch (e) {
                        failed++;
                        errors.push(`Row error: ${e.message}`);
                    }
                }
                stmt.finalize(() => {
                    db.run('COMMIT', () => resolve());
                });
            });
        });
        db.close();
        res.json({ success, failed, errors });
    } catch (e) {
        logger.error('Invoices import error:', e);
        res.status(500).json({ error: 'Import failed' });
    }
});

router.get('/', auditMiddleware('accounting', 'read'), async (req, res) => {
    const { status, supplier_id, receipt_id, from, to, limit = 50, offset = 0 } = req.query || {};
    const lim = Math.min(200, Math.max(1, Number(limit)));
    const off = Math.max(0, Number(offset));

    try {
        const db = await getDatabase();
        let sql = `SELECT * FROM accounting_invoices WHERE 1=1`;
        const params = [];

        if (status) {
            sql += ` AND status = ?`;
            params.push(String(status).toUpperCase());
        }
        if (supplier_id) {
            sql += ` AND supplier_id = ?`;
            params.push(Number(supplier_id));
        }
        if (receipt_id) {
            sql += ` AND receipt_id = ?`;
            params.push(Number(receipt_id));
        }
        if (from) {
            sql += ` AND invoice_date >= ?`;
            params.push(from);
        }
        if (to) {
            sql += ` AND invoice_date <= ?`;
            params.push(to);
        }

        sql += ` ORDER BY invoice_date DESC LIMIT ? OFFSET ?`;
        params.push(lim, off);

        db.all(sql, params, (err, rows) => {
            if (err) return res.status(500).json({ error: 'Failed to list invoices' });
            res.json(rows || []);
        });
    } catch (e) {
        logger.error('Invoices list error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get single invoice
router.get('/:id', auditMiddleware('accounting', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });

    try {
        const db = await getDatabase();
        db.get('SELECT * FROM accounting_invoices WHERE id = ?', [id], (err, row) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!row) return res.status(404).json({ error: 'Invoice not found' });
            res.json(row);
        });
    } catch (e) {
        logger.error('Invoice get error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Create invoice
router.post('/', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
    const {
        receipt_id = null,
        supplier_id = null,
        invoice_no = null,
        invoice_date = null,
        currency = 'EGP',
        total_amount,
        subtotal_amount = null,
        tax_rate = null,
        tax_amount = null,
        is_tax_inclusive = false,
        tax_code = null,
        status = 'DRAFT'
    } = req.body || {};

    // Validate
    if (!total_amount || !Number.isFinite(Number(total_amount)) || Number(total_amount) <= 0) {
        return res.status(400).json({ error: 'Invalid total_amount' });
    }

    try {
        const db = await getDatabase();
        db.run(
            `INSERT INTO accounting_invoices (receipt_id, supplier_id, invoice_no, invoice_date, currency, total_amount, subtotal_amount, tax_rate, tax_amount, is_tax_inclusive, tax_code, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [receipt_id, supplier_id, invoice_no, invoice_date, currency, Number(total_amount), subtotal_amount, tax_rate, tax_amount, is_tax_inclusive ? 1 : 0, tax_code, String(status).toUpperCase()],
            function (err) {
                if (err) return res.status(500).json({ error: 'Failed to create invoice' });
                res.json({ id: this.lastID });
            }
        );
    } catch (e) {
        logger.error('Invoice create error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Update invoice
router.put('/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });

    const updates = [];
    const params = [];
    const { total_amount, subtotal_amount, tax_rate, tax_amount, invoice_no, invoice_date, status } = req.body || {};

    try {
        const db = await getDatabase();

        if (total_amount !== undefined) {
            const amt = Number(total_amount);
            if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Invalid total_amount' });
            updates.push('total_amount = ?');
            params.push(amt);
        }

        if (subtotal_amount !== undefined) {
            updates.push('subtotal_amount = ?');
            params.push(subtotal_amount ? Number(subtotal_amount) : null);
        }

        if (tax_rate !== undefined) {
            updates.push('tax_rate = ?');
            params.push(tax_rate ? Number(tax_rate) : null);
        }

        if (tax_amount !== undefined) {
            updates.push('tax_amount = ?');
            params.push(tax_amount ? Number(tax_amount) : null);
        }

        if (invoice_no) {
            updates.push('invoice_no = ?');
            params.push(invoice_no);
        }

        if (invoice_date) {
            updates.push('invoice_date = ?');
            params.push(invoice_date);
        }

        if (status) {
            const st = String(status).toUpperCase();
            if (!['DRAFT', 'POSTED', 'VOID'].includes(st)) {
                return res.status(400).json({ error: 'Invalid status' });
            }
            updates.push('status = ?');
            params.push(st);
        }

        if (!updates.length) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        params.push(id);
        db.run(
            `UPDATE accounting_invoices SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            params,
            function (err) {
                if (err) return res.status(500).json({ error: 'Failed to update invoice' });
                if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
                res.json({ id, updated: true });
            }
        );
    } catch (e) {
        logger.error('Invoice update error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Delete (void) invoice
router.delete('/:id', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });

    try {
        const db = await getDatabase();
        db.run(
            `UPDATE accounting_invoices SET status = 'VOID', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [id],
            function (err) {
                if (err) return res.status(500).json({ error: 'Failed to void invoice' });
                if (this.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
                res.json({ id, status: 'VOID' });
            }
        );
    } catch (e) {
        logger.error('Invoice delete error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Get outstanding invoices
router.get('/outstanding', auditMiddleware('accounting', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(
            `SELECT id, invoice_no, supplier_id, total_amount, 
              COALESCE(settled_amount, 0) as settled_amount,
              (total_amount - COALESCE(settled_amount, 0)) as outstanding_amount
       FROM accounting_invoices 
       WHERE status = 'POSTED' AND (total_amount - COALESCE(settled_amount, 0)) > 0
       ORDER BY invoice_date ASC`,
            [],
            (err, rows) => {
                if (err) return res.status(500).json({ error: 'Database error' });
                res.json(rows || []);
            }
        );
    } catch (e) {
        logger.error('Outstanding invoices error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

// Auto-generate JE when posting a purchase invoice (A2)
router.post('/:id/post', checkPermission('accounting', 'update'), auditMiddleware('accounting', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid invoice id' });
    const { expense_account = '5001', ap_account = '2001' } = req.body || {};

    try {
        const db = await getDatabase();
        const invoice = await new Promise((resolve, reject) => {
            db.get('SELECT * FROM accounting_invoices WHERE id = ?', [id], (err, row) => {
                if (err) reject(err); else resolve(row);
            });
        });
        if (!invoice) { db.close(); return res.status(404).json({ error: 'Invoice not found' }); }
        if (invoice.status === 'POSTED') { db.close(); return res.status(400).json({ error: 'Invoice already posted' }); }

        const amount = Number(invoice.total_amount) || 0;
        const ref = `INV-${invoice.invoice_no || id}`;
        const entryDate = invoice.invoice_date || new Date().toISOString();

        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                // Create journal entry
                db.run(
                    `INSERT INTO accounting_journal_entries (reference, entry_date, description, currency, status, created_at, updated_at)
                     VALUES (?, ?, ?, ?, 'POSTED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
                    [ref, entryDate, `Purchase Invoice ${invoice.invoice_no}`, invoice.currency || 'EGP'],
                    function (err) {
                        if (err) { db.run('ROLLBACK'); return reject(err); }
                        const jeId = this.lastID;
                        // Debit expense account
                        db.run(
                            `INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description) VALUES (?, ?, ?, 0, ?)`,
                            [jeId, expense_account, amount, `Purchase Invoice ${invoice.invoice_no}`],
                            (err2) => {
                                if (err2) { db.run('ROLLBACK'); return reject(err2); }
                                // Credit AP account
                                db.run(
                                    `INSERT INTO accounting_journal_lines (entry_id, account_code, debit_amount, credit_amount, description) VALUES (?, ?, 0, ?, ?)`,
                                    [jeId, ap_account, amount, `AP - Invoice ${invoice.invoice_no}`],
                                    (err3) => {
                                        if (err3) { db.run('ROLLBACK'); return reject(err3); }
                                        // Update invoice status
                                        db.run(`UPDATE accounting_invoices SET status = 'POSTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], (err4) => {
                                            if (err4) { db.run('ROLLBACK'); return reject(err4); }
                                            db.run('COMMIT');
                                            resolve(jeId);
                                        });
                                    }
                                );
                            }
                        );
                    }
                );
            });
        }).then(jeId => {
            db.close();
            res.json({ id, status: 'POSTED', journal_entry_id: jeId });
        }).catch(err => {
            db.close();
            res.status(500).json({ error: 'Failed to post invoice' });
        });
    } catch (e) {
        logger.error('Invoice post error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;

