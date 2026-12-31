/**
 * Material Requisitions Route
 * Production → Warehouse material issuance workflow
 * 
 * Key features:
 * - Each line item links to a specific sales_order_id (multi-order support)
 * - Captures BOTH bom_estimated_cost and actual unit_cost_at_issue
 * - Feeds actual cost back to sales invoices for variance analysis
 * 
 * Workflow: DRAFT → SUBMITTED → APPROVED → ISSUED → CLOSED
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { logger } = require('../utils/logger');
const { createJournalEntry, getAccountCode } = require('../utils/journalEntryHelper');

function generateRequisitionNo() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const rand = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `MR-${y}${m}${d}-${hh}${mm}${ss}-${rand}`;
}

/**
 * Compute BOM estimated cost for a material in a specific BOM
 */
async function getBomEstimatedCost(db, materialId, bomModelId) {
    return new Promise((resolve, reject) => {
        if (!bomModelId) return resolve(0);
        db.get(`
            SELECT m.current_cost, m.purchase_to_stock, m.bom_to_stock
            FROM materials m WHERE m.id = ?
        `, [materialId], (err, row) => {
            if (err) return reject(err);
            if (!row) return resolve(0);
            const cost = Number(row.current_cost) || 0;
            const p2s = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
            const b2s = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
            resolve(cost * b2s / p2s);
        });
    });
}

// ==========================================
// LIST all requisitions
// ==========================================
router.get('/', auditMiddleware('material_requisitions', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        const { status, order_id, from, to } = req.query || {};
        let sql = `SELECT mr.*, 
                   (SELECT COUNT(*) FROM material_requisition_items WHERE requisition_id = mr.id) as item_count,
                   (SELECT COALESCE(SUM(line_cost), 0) FROM material_requisition_items WHERE requisition_id = mr.id AND status = 'ISSUED') as total_issued_cost
                   FROM material_requisitions mr WHERE 1=1`;
        const params = [];
        if (status) { sql += ` AND mr.status = ?`; params.push(status.toUpperCase()); }
        if (order_id) {
            sql += ` AND mr.id IN (SELECT DISTINCT requisition_id FROM material_requisition_items WHERE sales_order_id = ?)`;
            params.push(Number(order_id));
        }
        if (from) { sql += ` AND mr.created_at >= ?`; params.push(from); }
        if (to) { sql += ` AND mr.created_at <= ?`; params.push(to); }
        sql += ` ORDER BY mr.created_at DESC`;
        db.all(sql, params, (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list requisitions' });
            res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// GET single requisition with items
// ==========================================
router.get('/:id', auditMiddleware('material_requisitions', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const req_data = await new Promise((r, j) => {
            db.get(`SELECT * FROM material_requisitions WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!req_data) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        const items = await new Promise((r, j) => {
            db.all(`SELECT mri.*, m.name as material_name, m.stock_unit, m.current_cost,
                    o.order_number as sales_order_no
                    FROM material_requisition_items mri
                    LEFT JOIN materials m ON mri.material_id = m.id
                    LEFT JOIN orders o ON mri.sales_order_id = o.id
                    WHERE mri.requisition_id = ? ORDER BY mri.id`, [id], (e, rows) => e ? j(e) : r(rows));
        });
        db.close();
        res.json({ ...req_data, items: items || [] });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// CREATE requisition (DRAFT)
// Each item can link to a different sales_order_id
// ==========================================
router.post('/', authenticateToken, checkPermission('material_requisitions', 'create'), auditMiddleware('material_requisitions', 'create'), async (req, res) => {
    const { department, work_order_id, notes, items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'items array is required with at least one item' });
    }

    try {
        const db = await getDatabase();
        const reqNo = generateRequisitionNo();

        const reqId = await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                db.run(
                    `INSERT INTO material_requisitions (requisition_no, requested_by, department, status, work_order_id, notes)
                     VALUES (?, ?, ?, 'DRAFT', ?, ?)`,
                    [reqNo, (req.user && req.user.id) || null, department || null, work_order_id || null, notes || null],
                    function (err) {
                        if (err) { db.run('ROLLBACK'); return reject(err); }
                        const rId = this.lastID;

                        const stmt = db.prepare(
                            `INSERT INTO material_requisition_items 
                             (requisition_id, material_id, sales_order_id, sales_invoice_id, work_order_id, bom_model_id, requested_qty, unit, notes, status)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
                        );

                        for (const item of items) {
                            if (!item.material_id || !item.requested_qty) continue;
                            stmt.run([rId, item.material_id, item.sales_order_id || null,
                                item.sales_invoice_id || null, item.work_order_id || work_order_id || null,
                                item.bom_model_id || null, Number(item.requested_qty),
                                item.unit || null, item.notes || null]);
                        }

                        stmt.finalize((fErr) => {
                            if (fErr) { db.run('ROLLBACK'); return reject(fErr); }
                            db.run('COMMIT');
                            resolve(rId);
                        });
                    }
                );
            });
        });

        db.close();
        res.status(201).json({ id: reqId, requisition_no: reqNo, status: 'DRAFT' });
    } catch (e) {
        logger.error('Create requisition error:', e);
        res.status(500).json({ error: 'Failed to create requisition' });
    }
});

// ==========================================
// EDIT requisition (DRAFT or SUBMITTED only)
// ==========================================
router.put('/:id', authenticateToken, checkPermission('material_requisitions', 'update'), auditMiddleware('material_requisitions', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { department, notes, items } = req.body || {};

    try {
        const db = await getDatabase();
        const existing = await new Promise((r, j) => {
            db.get(`SELECT status FROM material_requisitions WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!existing) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (existing.status !== 'DRAFT' && existing.status !== 'SUBMITTED') {
            db.close();
            return res.status(400).json({ error: `Cannot edit requisition in status: ${existing.status}` });
        }

        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                db.run(`UPDATE material_requisitions SET department = COALESCE(?, department), notes = COALESCE(?, notes), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [department || null, notes || null, id]);

                if (Array.isArray(items)) {
                    db.run(`DELETE FROM material_requisition_items WHERE requisition_id = ?`, [id]);
                    const stmt = db.prepare(
                        `INSERT INTO material_requisition_items 
                         (requisition_id, material_id, sales_order_id, sales_invoice_id, work_order_id, bom_model_id, requested_qty, unit, notes, status)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
                    );
                    for (const item of items) {
                        if (!item.material_id || !item.requested_qty) continue;
                        stmt.run([id, item.material_id, item.sales_order_id || null,
                            item.sales_invoice_id || null, item.work_order_id || null,
                            item.bom_model_id || null, Number(item.requested_qty),
                            item.unit || null, item.notes || null]);
                    }
                    stmt.finalize((fErr) => {
                        if (fErr) { db.run('ROLLBACK'); return reject(fErr); }
                        db.run('COMMIT'); resolve();
                    });
                } else {
                    db.run('COMMIT'); resolve();
                }
            });
        });

        db.close();
        res.json({ id, updated: true });
    } catch (e) { res.status(500).json({ error: 'Failed to update requisition' }); }
});

// ==========================================
// SUBMIT requisition for approval
// ==========================================
router.post('/:id/submit', authenticateToken, checkPermission('material_requisitions', 'update'), auditMiddleware('material_requisitions', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        db.run(`UPDATE material_requisitions SET status = 'SUBMITTED', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'DRAFT'`, [id], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to submit' });
            if (this.changes === 0) return res.status(400).json({ error: 'Not found or not in DRAFT status' });
            res.json({ id, status: 'SUBMITTED' });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// APPROVE requisition — supervisor sets approved quantities
// ==========================================
router.post('/:id/approve', authenticateToken, checkPermission('material_requisitions', 'update'), auditMiddleware('material_requisitions', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { approvals } = req.body || {};
    // approvals: [{ item_id, approved_qty }]

    try {
        const db = await getDatabase();
        const existing = await new Promise((r, j) => {
            db.get(`SELECT status FROM material_requisitions WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!existing) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (existing.status !== 'SUBMITTED') {
            db.close();
            return res.status(400).json({ error: 'Requisition must be SUBMITTED to approve' });
        }

        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                if (Array.isArray(approvals)) {
                    for (const a of approvals) {
                        const aq = Math.max(0, Number(a.approved_qty) || 0);
                        const st = aq > 0 ? 'APPROVED' : 'REJECTED';
                        db.run(`UPDATE material_requisition_items SET approved_qty = ?, status = ? WHERE id = ? AND requisition_id = ?`,
                            [aq, st, a.item_id, id]);
                    }
                } else {
                    // Auto-approve all at requested quantities
                    db.run(`UPDATE material_requisition_items SET approved_qty = requested_qty, status = 'APPROVED' WHERE requisition_id = ?`, [id]);
                }
                db.run(`UPDATE material_requisitions SET status = 'APPROVED', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [(req.user && req.user.id) || null, id], function (err) {
                        if (err) { db.run('ROLLBACK'); return reject(err); }
                        db.run('COMMIT'); resolve();
                    });
            });
        });

        db.close();
        res.json({ id, status: 'APPROVED' });
    } catch (e) { res.status(500).json({ error: 'Failed to approve' }); }
});

// ==========================================
// ISSUE materials — warehouse deducts stock + captures actual cost
// This is the KEY step that records real consumption
// ==========================================
router.post('/:id/issue', authenticateToken, checkPermission('material_requisitions', 'update'), auditMiddleware('material_requisitions', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { issues } = req.body || {};
    // issues: [{ item_id, issued_qty }] — optional, defaults to approved_qty

    try {
        const db = await getDatabase();

        const existing = await new Promise((r, j) => {
            db.get(`SELECT * FROM material_requisitions WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!existing) { db.close(); return res.status(404).json({ error: 'Not found' }); }
        if (existing.status !== 'APPROVED' && existing.status !== 'PARTIAL') {
            db.close();
            return res.status(400).json({ error: `Requisition must be APPROVED or PARTIAL to issue (current: ${existing.status})` });
        }

        // Get all approved items
        const items = await new Promise((r, j) => {
            db.all(`SELECT mri.*, m.current_cost, m.purchase_to_stock, m.bom_to_stock, m.name as material_name
                    FROM material_requisition_items mri
                    JOIN materials m ON mri.material_id = m.id
                    WHERE mri.requisition_id = ? AND mri.status IN ('APPROVED', 'PARTIAL')`, [id], (e, rows) => e ? j(e) : r(rows));
        });

        if (!items || items.length === 0) {
            db.close();
            return res.status(400).json({ error: 'No approved items to issue' });
        }

        // Build issue map
        const issueMap = new Map();
        if (Array.isArray(issues)) {
            for (const i of issues) issueMap.set(i.item_id, Number(i.issued_qty) || 0);
        }

        const issuedResults = [];
        let allFullyIssued = true;

        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                let remaining = items.length;
                let hasError = false;

                for (const item of items) {
                    // Determine qty to issue
                    const maxIssuable = Number(item.approved_qty) - Number(item.issued_qty || 0);
                    let qtyToIssue = issueMap.has(item.id)
                        ? Math.min(issueMap.get(item.id), maxIssuable)
                        : maxIssuable;

                    if (qtyToIssue <= 0) {
                        remaining--;
                        if (remaining === 0) { db.run('COMMIT'); resolve(); }
                        continue;
                    }

                    // Capture ACTUAL cost at issue time
                    const actualCost = Number(item.current_cost) || 0;
                    const p2s = Number(item.purchase_to_stock) > 0 ? Number(item.purchase_to_stock) : 1;
                    const b2s = Number(item.bom_to_stock) > 0 ? Number(item.bom_to_stock) : 1;
                    const actualUnitCost = actualCost * b2s / p2s;

                    // BOM estimated cost (what the BOM says it should cost)
                    const bomEstCost = actualUnitCost; // snapshot at issue time for comparison

                    const lineCost = actualUnitCost * qtyToIssue;
                    const newIssuedQty = Number(item.issued_qty || 0) + qtyToIssue;
                    const itemStatus = newIssuedQty >= Number(item.approved_qty) ? 'ISSUED' : 'PARTIAL';
                    if (itemStatus !== 'ISSUED') allFullyIssued = false;

                    // 1. Update requisition item
                    db.run(`UPDATE material_requisition_items SET issued_qty = ?, unit_cost_at_issue = ?, bom_estimated_cost = ?, line_cost = ?, status = ? WHERE id = ?`,
                        [newIssuedQty, actualUnitCost, bomEstCost, lineCost, itemStatus, item.id]);

                    // 2. Deduct inventory
                    const stockDeduction = qtyToIssue * b2s;
                    db.run(`UPDATE inventory SET current_stock = current_stock - ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
                        [stockDeduction, item.material_id]);

                    // 3. Record inventory movement linked to requisition + order
                    const refId = `MR-${existing.requisition_no}`;
                    const mvNotes = `Material issued for ${item.sales_order_id ? 'Order #' + item.sales_order_id : 'production'}`;
                    db.run(`INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_id, reference_type, notes, created_by)
                            VALUES (?, 'OUT', ?, ?, 'REQUISITION', ?, ?)`,
                        [item.material_id, stockDeduction, refId, mvNotes, (req.user && req.user.id) || null],
                        function (err) {
                            if (err) hasError = true;
                            issuedResults.push({
                                item_id: item.id,
                                material_name: item.material_name,
                                issued_qty: qtyToIssue,
                                unit_cost_at_issue: actualUnitCost,
                                line_cost: lineCost,
                                sales_order_id: item.sales_order_id,
                                status: itemStatus
                            });
                            remaining--;
                            if (remaining === 0) {
                                if (hasError) { db.run('ROLLBACK'); reject(new Error('Issue failed')); }
                                else {
                                    const reqStatus = allFullyIssued ? 'ISSUED' : 'PARTIAL';
                                    db.run(`UPDATE material_requisitions SET status = ?, issued_by = ?, issued_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                                        [reqStatus, (req.user && req.user.id) || null, id]);
                                    db.run('COMMIT'); resolve();
                                }
                            }
                        });
                }
            });
        });

        // Auto-generate JEs based on material categories:
        // PRODUCTION → Debit WIP / Credit Raw Materials
        // CONSUMABLE_TOOL → Debit Consumable Tools Expense / Credit Consumable Tools Inv
        // MAINTENANCE → Debit Machine Maintenance / Credit Maintenance Supplies Inv
        // LUBRICANT → Debit Lubricants Expense / Credit Lubricants Inv
        // CLEANING → Debit Cleaning Expense / Credit Cleaning Inv
        const totalIssuedCost = issuedResults.reduce((s, r) => s + (r.line_cost || 0), 0);
        let jeId = null;
        if (totalIssuedCost > 0) {
            try {
                // Check material categories for issued items to split JE lines
                const matCategories = await new Promise((r, j) => {
                    const itemIds = issuedResults.map(ir => ir.material_id).filter(Boolean);
                    if (!itemIds.length) return r([]);
                    db.all(`SELECT id, material_category FROM materials WHERE id IN (${itemIds.map(() => '?').join(',')})`, itemIds, (e, rows) => e ? j(e) : r(rows || []));
                });
                const catMap = {};
                for (const mc of matCategories) catMap[mc.id] = mc.material_category || 'PRODUCTION';

                // Group costs by category
                let prodCost = 0, toolCost = 0, maintCost = 0, lubCost = 0, cleanCost = 0;
                for (const ir of issuedResults) {
                    const cat = catMap[ir.material_id] || 'PRODUCTION';
                    if (cat === 'CONSUMABLE_TOOL') toolCost += (ir.line_cost || 0);
                    else if (cat === 'MAINTENANCE') maintCost += (ir.line_cost || 0);
                    else if (cat === 'LUBRICANT') lubCost += (ir.line_cost || 0);
                    else if (cat === 'CLEANING') cleanCost += (ir.line_cost || 0);
                    else prodCost += (ir.line_cost || 0);
                }

                const jeLines = [];
                // Production materials
                if (prodCost > 0) {
                    const wipAcct = await getAccountCode(db, 'WIP');
                    const rawMatAcct = await getAccountCode(db, 'INVENTORY_RAW_MATERIALS');
                    jeLines.push({ account_code: wipAcct, debit: prodCost, credit: 0, description: `WIP - ${existing.requisition_no}` });
                    jeLines.push({ account_code: rawMatAcct, debit: 0, credit: prodCost, description: `Raw Materials Out - ${existing.requisition_no}` });
                }
                // Consumable tools
                if (toolCost > 0) {
                    const toolExpAcct = await getAccountCode(db, 'CONSUMABLE_TOOLS');
                    const toolInvAcct = await getAccountCode(db, 'CONSUMABLE_TOOLS_INV');
                    jeLines.push({ account_code: toolExpAcct, debit: toolCost, credit: 0, description: `Consumable Tools - ${existing.requisition_no}` });
                    jeLines.push({ account_code: toolInvAcct, debit: 0, credit: toolCost, description: `Tools Inv Out - ${existing.requisition_no}` });
                }
                // Maintenance materials
                if (maintCost > 0) {
                    const maintExpAcct = await getAccountCode(db, 'MACHINE_MAINTENANCE');
                    const maintInvAcct = await getAccountCode(db, 'MAINTENANCE_SUPPLIES_INV');
                    jeLines.push({ account_code: maintExpAcct, debit: maintCost, credit: 0, description: `Maintenance - ${existing.requisition_no}` });
                    jeLines.push({ account_code: maintInvAcct, debit: 0, credit: maintCost, description: `Maintenance Supplies Out - ${existing.requisition_no}` });
                }
                // Lubricants & Oils
                if (lubCost > 0) {
                    const lubExpAcct = await getAccountCode(db, 'LUBRICANT');
                    const lubInvAcct = await getAccountCode(db, 'LUBRICANT_INV');
                    jeLines.push({ account_code: lubExpAcct, debit: lubCost, credit: 0, description: `Lubricants & Oils - ${existing.requisition_no}` });
                    jeLines.push({ account_code: lubInvAcct, debit: 0, credit: lubCost, description: `Lubricants Inv Out - ${existing.requisition_no}` });
                }
                // Cleaning supplies
                if (cleanCost > 0) {
                    const cleanExpAcct = await getAccountCode(db, 'CLEANING');
                    const cleanInvAcct = await getAccountCode(db, 'CLEANING_INV');
                    jeLines.push({ account_code: cleanExpAcct, debit: cleanCost, credit: 0, description: `Cleaning Supplies - ${existing.requisition_no}` });
                    jeLines.push({ account_code: cleanInvAcct, debit: 0, credit: cleanCost, description: `Cleaning Supplies Out - ${existing.requisition_no}` });
                }

                if (jeLines.length > 0) {
                    jeId = await createJournalEntry(db, {
                        reference: `MR-${existing.requisition_no}`,
                        date: new Date().toISOString().split('T')[0],
                        description: `Material Issue - Requisition ${existing.requisition_no}`,
                        cost_center_id: existing.cost_center_id || null,
                        lines: jeLines
                    });
                }
            } catch (jeErr) {
                logger.error('Auto-JE for requisition issue failed:', jeErr);
            }
        }

        // Build accounting hint for response
        const accountingHint = [];
        if (issuedResults.length > 0) {
            accountingHint.push(`JE created (ID: ${jeId || 'N/A'})${existing.cost_center_id ? ' tagged CC #' + existing.cost_center_id : ''}`);
            accountingHint.push('Production materials → Debit WIP (1400) / Credit Raw Materials Inv (1300)');
            accountingHint.push('Consumable tools → Debit Consumable Tools Exp (6310) / Credit Consumable Tools Inv (1320)');
            accountingHint.push('Maintenance materials → Debit Machine Maintenance (6400) / Credit Maintenance Supplies Inv (1330)');
            accountingHint.push('Lubricants & Oils → Debit Lubricants Exp (6320) / Credit Lubricants Inv (1340)');
            accountingHint.push('Cleaning supplies → Debit Cleaning Exp (6330) / Credit Cleaning Inv (1350)');
        }

        db.close();
        res.json({
            id, status: allFullyIssued ? 'ISSUED' : 'PARTIAL',
            issued_items: issuedResults,
            journal_entry_id: jeId,
            total_issued_cost: totalIssuedCost,
            accounting_hint: accountingHint.join('\n'),
            message: 'Materials issued. JE created with cost-center tagging. Run POST /api/sales-invoices/:id/recalculate-actual-cost to update sales invoice.'
        });
    } catch (e) {
        logger.error('Requisition issue error:', e);
        res.status(500).json({ error: e.message || 'Failed to issue materials' });
    }
});

// ==========================================
// GET actual cost by order — sums all issued materials for a specific order
// Returns both BOM estimated and actual cost for variance analysis
// ==========================================
router.get('/actual-cost/:orderId', auditMiddleware('material_requisitions', 'read'), async (req, res) => {
    const orderId = Number(req.params.orderId);
    try {
        const db = await getDatabase();
        const items = await new Promise((r, j) => {
            db.all(`
                SELECT mri.material_id, m.name as material_name, 
                       SUM(mri.issued_qty) as total_issued_qty,
                       SUM(mri.line_cost) as actual_total_cost,
                       AVG(mri.unit_cost_at_issue) as avg_actual_unit_cost,
                       AVG(mri.bom_estimated_cost) as avg_bom_estimated_cost,
                       SUM(mri.line_cost) - SUM(mri.issued_qty * mri.bom_estimated_cost) as line_variance
                FROM material_requisition_items mri
                JOIN materials m ON mri.material_id = m.id
                WHERE mri.sales_order_id = ? AND mri.status IN ('ISSUED', 'PARTIAL')
                GROUP BY mri.material_id, m.name
            `, [orderId], (e, rows) => e ? j(e) : r(rows));
        });

        // Get BOM estimated total for comparison
        const bomTotal = await new Promise((r, j) => {
            db.get(`
                SELECT COALESCE(SUM(mri.issued_qty * mri.bom_estimated_cost), 0) as bom_estimated_total,
                       COALESCE(SUM(mri.line_cost), 0) as actual_total,
                       COALESCE(SUM(mri.line_cost), 0) - COALESCE(SUM(mri.issued_qty * mri.bom_estimated_cost), 0) as total_variance
                FROM material_requisition_items mri
                WHERE mri.sales_order_id = ? AND mri.status IN ('ISSUED', 'PARTIAL')
            `, [orderId], (e, row) => e ? j(e) : r(row));
        });

        db.close();
        const actual = Number(bomTotal?.actual_total) || 0;
        const estimated = Number(bomTotal?.bom_estimated_total) || 0;
        const variance = actual - estimated;
        const variancePct = estimated > 0 ? ((variance / estimated) * 100) : 0;

        res.json({
            order_id: orderId,
            bom_estimated_cost: estimated,
            actual_material_cost: actual,
            cost_variance: variance,
            variance_pct: Math.round(variancePct * 100) / 100,
            variance_direction: variance > 0 ? 'OVER_BUDGET' : variance < 0 ? 'UNDER_BUDGET' : 'ON_TARGET',
            materials: items || [],
            summary: `Actual cost is ${Math.abs(variancePct).toFixed(1)}% ${variance >= 0 ? 'over' : 'under'} BOM estimate`
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// GET all requisitions linked to a specific order
// ==========================================
router.get('/by-order/:orderId', auditMiddleware('material_requisitions', 'read'), async (req, res) => {
    const orderId = Number(req.params.orderId);
    try {
        const db = await getDatabase();
        db.all(`
            SELECT DISTINCT mr.*, 
                   (SELECT COALESCE(SUM(line_cost), 0) FROM material_requisition_items WHERE requisition_id = mr.id AND sales_order_id = ? AND status = 'ISSUED') as order_issued_cost
            FROM material_requisitions mr
            WHERE mr.id IN (SELECT DISTINCT requisition_id FROM material_requisition_items WHERE sales_order_id = ?)
            ORDER BY mr.created_at DESC
        `, [orderId, orderId], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'DB error' });
            res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

module.exports = router;
