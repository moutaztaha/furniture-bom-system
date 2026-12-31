/**
 * Cost Centers & Machines Route
 * Full CRUD for cost centers and machines
 * Includes machine cost report and accounting hints
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { logger } = require('../utils/logger');

// ==========================================
// COST CENTERS CRUD
// ==========================================

// List all cost centers
router.get('/', auditMiddleware('cost_centers', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`
            SELECT cc.*,
                   (SELECT COUNT(*) FROM machines WHERE cost_center_id = cc.id) as machine_count,
                   p.name as parent_name
            FROM cost_centers cc
            LEFT JOIN cost_centers p ON cc.parent_id = p.id
            ORDER BY cc.code
        `, [], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list cost centers' });
            res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// MACHINES CRUD (must be before /:id to avoid route conflict)
// ==========================================

// List all machines (also responds to /machines for frontend compat)
router.get('/machines', auditMiddleware('cost_centers', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`
            SELECT m.*, cc.code as cost_center_code, cc.name as cost_center_name
            FROM machines m
            LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id
            ORDER BY m.name
        `, [], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list machines' });
            res.json(rows || []);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Get single cost center with machines
router.get('/:id', auditMiddleware('cost_centers', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
    try {
        const db = await getDatabase();
        const cc = await new Promise((r, j) => {
            db.get(`SELECT * FROM cost_centers WHERE id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (!cc) { db.close(); return res.status(404).json({ error: 'Cost center not found' }); }
        const machines = await new Promise((r, j) => {
            db.all(`SELECT * FROM machines WHERE cost_center_id = ? ORDER BY name`, [id], (e, rows) => e ? j(e) : r(rows));
        });
        db.close();
        res.json({ ...cc, machines: machines || [] });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Create cost center
router.post('/', authenticateToken, checkPermission('cost_centers', 'create'), auditMiddleware('cost_centers', 'create'), async (req, res) => {
    const { code, name, type = 'PRODUCTION', parent_id, description } = req.body || {};
    if (!code || !name) return res.status(400).json({ error: 'code and name are required' });
    try {
        const db = await getDatabase();
        db.run(
            `INSERT INTO cost_centers (code, name, type, parent_id, description) VALUES (?, ?, ?, ?, ?)`,
            [code.toUpperCase(), name, type.toUpperCase(), parent_id || null, description || null],
            function (err) {
                if (err) {
                    db.close();
                    if (err.message && err.message.includes('UNIQUE')) return res.status(409).json({ error: 'Cost center code already exists' });
                    return res.status(500).json({ error: 'Failed to create cost center' });
                }
                db.get(`SELECT * FROM cost_centers WHERE id = ?`, [this.lastID], (e2, row) => {
                    db.close();
                    res.status(201).json({
                        ...row,
                        accounting_hint: `All expenses tagged with CC ${code} will appear in the ${name} cost center report. Use this code when creating JEs, requisitions, and inventory movements.`
                    });
                });
            }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Update cost center
router.put('/:id', authenticateToken, checkPermission('cost_centers', 'update'), auditMiddleware('cost_centers', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const { code, name, type, parent_id, description, is_active } = req.body || {};
    try {
        const db = await getDatabase();
        const u = []; const p = [];
        if (code !== undefined) { u.push('code = ?'); p.push(code.toUpperCase()); }
        if (name !== undefined) { u.push('name = ?'); p.push(name); }
        if (type !== undefined) { u.push('type = ?'); p.push(type.toUpperCase()); }
        if (parent_id !== undefined) { u.push('parent_id = ?'); p.push(parent_id || null); }
        if (description !== undefined) { u.push('description = ?'); p.push(description); }
        if (is_active !== undefined) { u.push('is_active = ?'); p.push(is_active ? 1 : 0); }
        u.push('updated_at = CURRENT_TIMESTAMP');
        p.push(id);
        if (u.length <= 1) { db.close(); return res.status(400).json({ error: 'No fields to update' }); }
        db.run(`UPDATE cost_centers SET ${u.join(', ')} WHERE id = ?`, p, function (err) {
            if (err) { db.close(); return res.status(500).json({ error: 'Failed to update' }); }
            if (this.changes === 0) { db.close(); return res.status(404).json({ error: 'Not found' }); }
            db.get(`SELECT * FROM cost_centers WHERE id = ?`, [id], (e2, row) => { db.close(); res.json(row); });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Delete cost center (only if no machines linked)
router.delete('/:id', authenticateToken, checkPermission('cost_centers', 'delete'), auditMiddleware('cost_centers', 'delete'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        const machineCount = await new Promise((r, j) => {
            db.get(`SELECT COUNT(*) as cnt FROM machines WHERE cost_center_id = ?`, [id], (e, row) => e ? j(e) : r(row));
        });
        if (machineCount && machineCount.cnt > 0) {
            db.close();
            return res.status(400).json({ error: `Cannot delete: ${machineCount.cnt} machine(s) linked to this cost center. Remove or reassign them first.` });
        }
        db.run(`DELETE FROM cost_centers WHERE id = ?`, [id], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to delete' });
            if (this.changes === 0) return res.status(404).json({ error: 'Not found' });
            res.json({ message: 'Cost center deleted' });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// MACHINES CRUD
// ==========================================

// List all machines
router.get('/machines/all', auditMiddleware('cost_centers', 'read'), async (req, res) => {
    try {
        const db = await getDatabase();
        db.all(`
            SELECT m.*, cc.code as cost_center_code, cc.name as cost_center_name
            FROM machines m
            LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id
            ORDER BY m.name
        `, [], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list machines' });
            // Add accounting hint to each machine
            const enriched = (rows || []).map(m => ({
                ...m,
                accounting_hint: `Machine "${m.name}" (${m.code}) → Cost Center: ${m.cost_center_code || 'UNASSIGNED'}. ` +
                    `Hourly rate: ${m.hourly_rate || 0}/hr. ` +
                    `When used in BOM operations, costs go to: Debit Manufacturing Overhead (6300) for CC-${m.cost_center_code || '???'}. ` +
                    `Consumable tools (bits, blades) issued for this machine: Debit Consumable Tools (6310) / Credit Consumable Tools Inv (1320). ` +
                    `Maintenance materials: Debit Machine Maintenance (6400) / Credit Maintenance Supplies Inv (1330).`
            }));
            res.json(enriched);
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Get single machine
router.get('/machines/:id', auditMiddleware('cost_centers', 'read'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        db.get(`
            SELECT m.*, cc.code as cost_center_code, cc.name as cost_center_name
            FROM machines m LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id
            WHERE m.id = ?
        `, [id], (err, row) => {
            db.close();
            if (err) return res.status(500).json({ error: 'DB error' });
            if (!row) return res.status(404).json({ error: 'Machine not found' });
            res.json({
                ...row,
                accounting_hint: `Machine "${row.name}" → CC: ${row.cost_center_code || 'UNASSIGNED'}\n` +
                    `• BOM operation usage: Debit Mfg Overhead (6300) tagged CC-${row.cost_center_code}\n` +
                    `• Consumable tool issue: Debit Consumable Tools (6310) / Credit Consumable Tools Inv (1320) tagged CC-${row.cost_center_code}\n` +
                    `• Maintenance material issue: Debit Machine Maintenance (6400) / Credit Maintenance Supplies Inv (1330) tagged CC-${row.cost_center_code}\n` +
                    `• Hourly rate for time-based ops: ${row.hourly_rate || 0} per hour`
            });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Create machine
router.post('/machines', authenticateToken, checkPermission('cost_centers', 'create'), auditMiddleware('cost_centers', 'create'), async (req, res) => {
    const { code, name, cost_center_id, machine_type, hourly_rate = 0, description, location, purchase_date, purchase_cost = 0, depreciation_rate = 0, maintenance_schedule } = req.body || {};
    if (!code || !name) return res.status(400).json({ error: 'code and name are required' });
    try {
        const db = await getDatabase();
        db.run(
            `INSERT INTO machines (code, name, cost_center_id, machine_type, hourly_rate, description, location, purchase_date, purchase_cost, depreciation_rate, maintenance_schedule)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [code.toUpperCase(), name, cost_center_id || null, machine_type || null, Number(hourly_rate), description || null, location || null, purchase_date || null, Number(purchase_cost), Number(depreciation_rate), maintenance_schedule || null],
            function (err) {
                if (err) {
                    db.close();
                    if (err.message && err.message.includes('UNIQUE')) return res.status(409).json({ error: 'Machine code already exists' });
                    return res.status(500).json({ error: 'Failed to create machine' });
                }
                db.get(`SELECT m.*, cc.code as cost_center_code, cc.name as cost_center_name FROM machines m LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id WHERE m.id = ?`, [this.lastID], (e2, row) => {
                    db.close();
                    res.status(201).json({
                        ...row,
                        accounting_hint: `Machine created. Assign to BOM operations with machine_id: ${row.id}. All costs will be tracked under CC: ${row.cost_center_code || 'UNASSIGNED'}.`
                    });
                });
            }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Update machine
router.put('/machines/:id', authenticateToken, checkPermission('cost_centers', 'update'), auditMiddleware('cost_centers', 'update'), async (req, res) => {
    const id = Number(req.params.id);
    const b = req.body || {};
    try {
        const db = await getDatabase();
        const u = []; const p = [];
        if (b.code !== undefined) { u.push('code = ?'); p.push(b.code.toUpperCase()); }
        if (b.name !== undefined) { u.push('name = ?'); p.push(b.name); }
        if (b.cost_center_id !== undefined) { u.push('cost_center_id = ?'); p.push(b.cost_center_id || null); }
        if (b.machine_type !== undefined) { u.push('machine_type = ?'); p.push(b.machine_type); }
        if (b.hourly_rate !== undefined) { u.push('hourly_rate = ?'); p.push(Number(b.hourly_rate)); }
        if (b.description !== undefined) { u.push('description = ?'); p.push(b.description); }
        if (b.location !== undefined) { u.push('location = ?'); p.push(b.location); }
        if (b.status !== undefined) { u.push('status = ?'); p.push(b.status); }
        if (b.purchase_date !== undefined) { u.push('purchase_date = ?'); p.push(b.purchase_date); }
        if (b.purchase_cost !== undefined) { u.push('purchase_cost = ?'); p.push(Number(b.purchase_cost)); }
        if (b.depreciation_rate !== undefined) { u.push('depreciation_rate = ?'); p.push(Number(b.depreciation_rate)); }
        if (b.maintenance_schedule !== undefined) { u.push('maintenance_schedule = ?'); p.push(b.maintenance_schedule); }
        u.push('updated_at = CURRENT_TIMESTAMP');
        p.push(id);
        db.run(`UPDATE machines SET ${u.join(', ')} WHERE id = ?`, p, function (err) {
            if (err) { db.close(); return res.status(500).json({ error: 'Failed to update' }); }
            if (this.changes === 0) { db.close(); return res.status(404).json({ error: 'Not found' }); }
            db.get(`SELECT m.*, cc.code as cost_center_code, cc.name as cost_center_name FROM machines m LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id WHERE m.id = ?`, [id], (e2, row) => { db.close(); res.json(row); });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// Delete machine
router.delete('/machines/:id', authenticateToken, checkPermission('cost_centers', 'delete'), auditMiddleware('cost_centers', 'delete'), async (req, res) => {
    const id = Number(req.params.id);
    try {
        const db = await getDatabase();
        db.run(`DELETE FROM machines WHERE id = ?`, [id], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to delete' });
            if (this.changes === 0) return res.status(404).json({ error: 'Not found' });
            res.json({ message: 'Machine deleted' });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// ==========================================
// MACHINE COST REPORT — Aggregates all costs per machine per period
// GET /api/cost-centers/machines/:id/cost-report?from=2026-01-01&to=2026-03-31
// ==========================================
router.get('/machines/:id/cost-report', auditMiddleware('cost_centers', 'read'), async (req, res) => {
    const machineId = Number(req.params.id);
    const { from, to } = req.query || {};
    try {
        const db = await getDatabase();

        // Get machine info
        const machine = await new Promise((r, j) => {
            db.get(`SELECT m.*, cc.code as cost_center_code, cc.name as cost_center_name FROM machines m LEFT JOIN cost_centers cc ON m.cost_center_id = cc.id WHERE m.id = ?`, [machineId], (e, row) => e ? j(e) : r(row));
        });
        if (!machine) { db.close(); return res.status(404).json({ error: 'Machine not found' }); }

        // 1. Direct BOM operations cost (from invoices/orders that used this machine)
        const directCost = await new Promise((r, j) => {
            let sql = `SELECT COALESCE(SUM(
                CASE WHEN bo.cost_per_unit > 0 THEN bo.cost_per_unit
                     WHEN bo.time_minutes > 0 AND bo.rate_per_hour > 0 THEN (bo.time_minutes / 60.0) * bo.rate_per_hour
                     ELSE 0 END
            ), 0) as total_direct_cost,
            COUNT(*) as operation_count
            FROM bom_operations bo WHERE bo.machine_id = ?`;
            db.get(sql, [machineId], (e, row) => e ? j(e) : r(row));
        });

        // 2. Consumable tools issued for this cost center
        const consumableCost = await new Promise((r, j) => {
            let sql = `SELECT COALESCE(SUM(mri.line_cost), 0) as total_consumable_cost, COUNT(*) as issue_count
            FROM material_requisition_items mri
            JOIN materials mat ON mri.material_id = mat.id
            WHERE mri.cost_center_id = ? AND mat.material_category = 'CONSUMABLE_TOOL'`;
            const params = [machine.cost_center_id || machineId];
            if (from) { sql += ` AND mri.created_at >= ?`; params.push(from); }
            if (to) { sql += ` AND mri.created_at <= ?`; params.push(to); }
            db.get(sql, params, (e, row) => e ? j(e) : r(row));
        });

        // 3. Maintenance materials issued for this cost center
        const maintenanceCost = await new Promise((r, j) => {
            let sql = `SELECT COALESCE(SUM(mri.line_cost), 0) as total_maintenance_cost, COUNT(*) as issue_count
            FROM material_requisition_items mri
            JOIN materials mat ON mri.material_id = mat.id
            WHERE mri.cost_center_id = ? AND mat.material_category = 'MAINTENANCE'`;
            const params = [machine.cost_center_id || machineId];
            if (from) { sql += ` AND mri.created_at >= ?`; params.push(from); }
            if (to) { sql += ` AND mri.created_at <= ?`; params.push(to); }
            db.get(sql, params, (e, row) => e ? j(e) : r(row));
        });

        // 4. Lubricants & Oils issued for this cost center
        const lubricantCost = await new Promise((r, j) => {
            let sql = `SELECT COALESCE(SUM(mri.line_cost), 0) as total_lubricant_cost, COUNT(*) as issue_count
            FROM material_requisition_items mri
            JOIN materials mat ON mri.material_id = mat.id
            WHERE mri.cost_center_id = ? AND mat.material_category = 'LUBRICANT'`;
            const params = [machine.cost_center_id || machineId];
            if (from) { sql += ` AND mri.created_at >= ?`; params.push(from); }
            if (to) { sql += ` AND mri.created_at <= ?`; params.push(to); }
            db.get(sql, params, (e, row) => e ? j(e) : r(row));
        });

        // 5. Cleaning supplies issued for this cost center
        const cleaningCost = await new Promise((r, j) => {
            let sql = `SELECT COALESCE(SUM(mri.line_cost), 0) as total_cleaning_cost, COUNT(*) as issue_count
            FROM material_requisition_items mri
            JOIN materials mat ON mri.material_id = mat.id
            WHERE mri.cost_center_id = ? AND mat.material_category = 'CLEANING'`;
            const params = [machine.cost_center_id || machineId];
            if (from) { sql += ` AND mri.created_at >= ?`; params.push(from); }
            if (to) { sql += ` AND mri.created_at <= ?`; params.push(to); }
            db.get(sql, params, (e, row) => e ? j(e) : r(row));
        });

        // 6. JEs tagged with this cost center
        const jeCost = await new Promise((r, j) => {
            let sql = `SELECT COALESCE(SUM(jl.debit_amount), 0) as total_je_debit, COUNT(DISTINCT je.id) as je_count
            FROM accounting_journal_entries je
            JOIN accounting_journal_lines jl ON jl.entry_id = je.id
            WHERE je.cost_center_id = ?`;
            const params = [machine.cost_center_id || 0];
            if (from) { sql += ` AND je.entry_date >= ?`; params.push(from); }
            if (to) { sql += ` AND je.entry_date <= ?`; params.push(to); }
            db.get(sql, params, (e, row) => e ? j(e) : r(row));
        });

        db.close();

        const direct = Number(directCost?.total_direct_cost) || 0;
        const consumable = Number(consumableCost?.total_consumable_cost) || 0;
        const maintenance = Number(maintenanceCost?.total_maintenance_cost) || 0;
        const lubricant = Number(lubricantCost?.total_lubricant_cost) || 0;
        const cleaning = Number(cleaningCost?.total_cleaning_cost) || 0;
        const totalCost = direct + consumable + maintenance + lubricant + cleaning;

        res.json({
            machine: {
                id: machine.id,
                code: machine.code,
                name: machine.name,
                cost_center: machine.cost_center_code,
                hourly_rate: machine.hourly_rate
            },
            period: { from: from || 'all-time', to: to || 'all-time' },

            // Cost breakdown
            direct_production_cost: direct,
            consumable_tools_cost: consumable,
            maintenance_cost: maintenance,
            lubricant_cost: lubricant,
            cleaning_cost: cleaning,
            total_machine_cost: totalCost,

            // Counts
            bom_operations_count: Number(directCost?.operation_count) || 0,
            consumable_issues: Number(consumableCost?.issue_count) || 0,
            maintenance_issues: Number(maintenanceCost?.issue_count) || 0,
            lubricant_issues: Number(lubricantCost?.issue_count) || 0,
            cleaning_issues: Number(cleaningCost?.issue_count) || 0,
            journal_entries: Number(jeCost?.je_count) || 0,

            // Accounting hints
            accounting_hints: {
                direct_production: `BOM operations using machine ${machine.code}: Debit Mfg Overhead (6300) → tagged CC-${machine.cost_center_code || '???'}`,
                consumable_tools: `Tools issued for ${machine.name}: Debit Consumable Tools (6310) / Credit Consumable Tools Inv (1320) → tagged CC-${machine.cost_center_code || '???'}`,
                maintenance: `Maintenance for ${machine.name}: Debit Machine Maintenance (6400) / Credit Maintenance Supplies Inv (1330) → tagged CC-${machine.cost_center_code || '???'}`,
                lubricants: `Lubricants for ${machine.name}: Debit Lubricants Exp (6320) / Credit Lubricants Inv (1340) → tagged CC-${machine.cost_center_code || '???'}`,
                cleaning: `Cleaning for ${machine.name}: Debit Cleaning Exp (6330) / Credit Cleaning Inv (1350) → tagged CC-${machine.cost_center_code || '???'}`,
                depreciation: machine.depreciation_rate > 0
                    ? `Monthly depreciation: ${((Number(machine.purchase_cost) * Number(machine.depreciation_rate)) / 12).toFixed(2)} → Debit Depreciation Exp / Credit Accum Depreciation`
                    : 'No depreciation rate set'
            }
        });
    } catch (e) {
        logger.error('Machine cost report error:', e);
        res.status(500).json({ error: 'Internal error' });
    }
});

module.exports = router;
