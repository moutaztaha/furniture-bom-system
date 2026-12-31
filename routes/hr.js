const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { authenticateToken, checkPermission } = require('./auth');
const { logger } = require('../utils/logger');
const { createJournalEntry, getSetting } = require('../utils/accounting');

// Ensure HR tables exist
async function ensureHrSchema(db) {
  // Schema is now managed centrally in database/init.js for PostgreSQL
  return Promise.resolve();
}

// Employees
router.get('/employees', auditMiddleware('hr', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(`SELECT * FROM hr_employees ORDER BY full_name ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list employees' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR employees list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/employees', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { full_name, employee_code, department, role, base_salary = 0, tax_rate = 0, deductions_rate = 0, is_active = 1 } = req.body || {};
  if (!full_name) return res.status(400).json({ error: 'full_name is required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `INSERT INTO hr_employees (full_name, employee_code, department, role, base_salary, tax_rate, deductions_rate, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [full_name, employee_code || null, department || null, role || null, Number(base_salary) || 0, Number(tax_rate) || 0, Number(deductions_rate) || 0, is_active ? 1 : 0],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to create employee' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    logger.error('HR employee create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/employees/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const { full_name, employee_code, department, role, base_salary, tax_rate, deductions_rate, is_active } = req.body || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `UPDATE hr_employees SET full_name = COALESCE(?, full_name), employee_code = COALESCE(?, employee_code), department = COALESCE(?, department), role = COALESCE(?, role), base_salary = COALESCE(?, base_salary), tax_rate = COALESCE(?, tax_rate), deductions_rate = COALESCE(?, deductions_rate), is_active = COALESCE(?, is_active), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [full_name || null, employee_code || null, department || null, role || null, (base_salary !== undefined ? Number(base_salary) : null), (tax_rate !== undefined ? Number(tax_rate) : null), (deductions_rate !== undefined ? Number(deductions_rate) : null), (is_active !== undefined ? (is_active ? 1 : 0) : null), id],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to update employee' });
        if (this.changes === 0) return res.status(404).json({ error: 'Employee not found' });
        res.json({ id });
      }
    );
  } catch (e) {
    logger.error('HR employee update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/employees/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    // Restrict delete if employee has payroll items
    db.get(`SELECT COUNT(1) AS cnt FROM hr_payroll_items WHERE employee_id = ?`, [id], (err, row) => {
      if (err) { db.close(); return res.status(500).json({ error: 'Failed to check dependencies' }); }
      if (Number(row?.cnt || 0) > 0) { db.close(); return res.status(400).json({ error: 'Employee has payroll history' }); }
      db.run(`DELETE FROM hr_employees WHERE id = ?`, [id], function (delErr) {
        db.close();
        if (delErr) return res.status(500).json({ error: 'Failed to delete employee' });
        if (this.changes === 0) return res.status(404).json({ error: 'Employee not found' });
        res.json({ id });
      });
    });
  } catch (e) {
    logger.error('HR employee delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Payroll runs
router.get('/payroll-runs', auditMiddleware('hr', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(`SELECT * FROM hr_payroll_runs ORDER BY datetime(run_date) DESC, id DESC`, [], async (err, runs) => {
      if (err) { db.close(); return res.status(500).json({ error: 'Failed to list payroll runs' }); }
      const ids = (runs || []).map(r => r.id);
      if (!ids.length) { db.close(); return res.json([]); }
      const placeholders = ids.map(() => '?').join(',');
      db.all(
        `SELECT run_id, SUM(gross_amount) AS gross_total, SUM(tax_amount) AS tax_total, SUM(deductions_amount) AS deductions_total, SUM(net_amount) AS net_total
         FROM hr_payroll_items WHERE run_id IN (${placeholders}) GROUP BY run_id`,
        ids,
        (iErr, itemsAgg) => {
          db.close();
          if (iErr) return res.status(500).json({ error: 'Failed to aggregate payroll items' });
          const byRun = {};
          for (const a of itemsAgg || []) byRun[a.run_id] = a;
          const enriched = (runs || []).map(r => ({ ...r, totals: byRun[r.id] || { gross_total: 0, tax_total: 0, deductions_total: 0, net_total: 0 } }));
          res.json(enriched);
        }
      );
    });
  } catch (e) {
    logger.error('HR payroll list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Get items for a specific payroll run
router.get('/payroll-runs/:id/items', auditMiddleware('hr', 'read'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(
      `SELECT pi.*, e.full_name, e.employee_code, e.department 
       FROM hr_payroll_items pi
       JOIN hr_employees e ON pi.employee_id = e.id
       WHERE pi.run_id = ?`,
      [id],
      (err, rows) => {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to list payroll items' });
        res.json(rows || []);
      }
    );
  } catch (e) {
    logger.error('HR payroll items list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/payroll-runs', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { run_date, currency = 'USD', description = '', tax_rate = 0, deductions_rate = 0, items = [] } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Payroll items required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `INSERT INTO hr_payroll_runs (run_date, currency, description, tax_rate, deductions_rate, status) VALUES (?, ?, ?, ?, ?, 'DRAFT')`,
      [run_date || new Date().toISOString(), currency, description, Number(tax_rate) || 0, Number(deductions_rate) || 0],
      function (err) {
        if (err) { db.close(); return res.status(500).json({ error: 'Failed to create payroll run' }); }
        const runId = this.lastID;
        const stmt = db.prepare(
          `INSERT INTO hr_payroll_items (run_id, employee_id, gross_amount, tax_amount, deductions_amount, net_amount) VALUES (?, ?, ?, ?, ?, ?)`
        );
        // Preload employees and their allowances
        db.all(`SELECT id, base_salary, tax_rate, deductions_rate FROM hr_employees`, [], (e2, rows) => {
          const byId = new Map((rows || []).map(r => [r.id, r]));
          const runDateStr = run_date || new Date().toISOString();
          // Fetch active monthly allowances for all employees
          db.all(
            `SELECT employee_id, SUM(amount) AS total_allowance FROM hr_allowances 
             WHERE recurring_type = 'MONTHLY' 
               AND (effective_start_date IS NULL OR effective_start_date <= ?)
               AND (effective_end_date IS NULL OR effective_end_date >= ?)
             GROUP BY employee_id`,
            [runDateStr, runDateStr],
            (allowErr, allowRows) => {
              const allowancesByEmp = new Map((allowRows || []).map(a => [a.employee_id, Number(a.total_allowance) || 0]));

              for (const it of items) {
                const empId = Number(it.employee_id);
                const emp = byId.get(empId) || {};
                const baseSalary = Number(it.gross_amount || it.gross || it.base_salary || (emp.base_salary ?? 0));
                const allowancesTotal = allowancesByEmp.get(empId) || 0;
                const gross = baseSalary + allowancesTotal;
                const effectiveTaxRate = it.tax_rate !== undefined ? Number(it.tax_rate) : (tax_rate !== undefined ? Number(tax_rate) : Number(emp.tax_rate || 0));
                const effectiveDedRate = it.deductions_rate !== undefined ? Number(it.deductions_rate) : (deductions_rate !== undefined ? Number(deductions_rate) : Number(emp.deductions_rate || 0));
                const tax = it.tax_amount !== undefined ? Number(it.tax_amount) : Math.max(0, (gross * (Number(effectiveTaxRate) || 0)));
                const ded = it.deductions_amount !== undefined ? Number(it.deductions_amount) : Math.max(0, (gross * (Number(effectiveDedRate) || 0)));
                const net = gross - tax - ded;
                if (!Number.isFinite(empId) || empId <= 0 || !Number.isFinite(gross) || gross <= 0) continue;
                stmt.run(runId, empId, gross, tax, ded, net);
              }
              stmt.finalize((fErr) => {
                db.close();
                if (fErr) return res.status(500).json({ error: 'Failed to insert payroll items' });
                res.json({ id: runId });
              });
            }
          );
        });
      }
    );
  } catch (e) {
    logger.error('HR payroll create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/payroll-runs/:id/post', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const run = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM hr_payroll_runs WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!run) { db.close(); return res.status(404).json({ error: 'Payroll run not found' }); }
    if (String(run.status || '').toUpperCase() === 'POSTED') { db.close(); return res.status(400).json({ error: 'Payroll already posted' }); }
    const items = await new Promise((resolve, reject) => {
      db.all(`SELECT * FROM hr_payroll_items WHERE run_id = ?`, [id], (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
    if (!items.length) { db.close(); return res.status(400).json({ error: 'No payroll items to post' }); }

    const gross_total = items.reduce((s, it) => s + Number(it.gross_amount || 0), 0);
    const tax_total = items.reduce((s, it) => s + Number(it.tax_amount || 0), 0);
    const deductions_total = items.reduce((s, it) => s + Number(it.deductions_amount || 0), 0);
    const net_total = items.reduce((s, it) => s + Number(it.net_amount || 0), 0);

    const expenseAccount = await getSetting(db, 'payroll_expense_account');
    const wagesPayable = await getSetting(db, 'wages_payable_account');
    const taxWithheld = await getSetting(db, 'tax_withheld_account');
    const otherDeductions = await getSetting(db, 'other_deductions_account');
    if (!expenseAccount || !wagesPayable) { db.close(); return res.status(400).json({ error: 'Accounting settings missing (payroll_expense_account, wages_payable_account)' }); }

    const lines = [];
    lines.push({ account_code: expenseAccount, debit: gross_total, credit: 0, remarks: `Payroll ${id}` });
    if (net_total > 0) lines.push({ account_code: wagesPayable, debit: 0, credit: net_total, remarks: `Payroll ${id}` });
    if (tax_total > 0 && taxWithheld) lines.push({ account_code: taxWithheld, debit: 0, credit: tax_total, remarks: `Payroll taxes ${id}` });
    if (deductions_total > 0 && otherDeductions) lines.push({ account_code: otherDeductions, debit: 0, credit: deductions_total, remarks: `Payroll deductions ${id}` });

    const entryId = await createJournalEntry(db, {
      source_type: 'PAYROLL',
      source_id: id,
      party_id: null,
      description: `Payroll Run #${id}`,
      currency: run.currency || 'USD',
      lines,
      posting_date: run.run_date ? new Date(run.run_date).toISOString() : new Date().toISOString(),
    });

    await new Promise((resolve, reject) => {
      db.run(`UPDATE hr_payroll_runs SET status = 'POSTED', posted_entry_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [entryId, id], function (err) {
        if (err) return reject(err);
        resolve();
      });
    });

    db.close();
    res.json({ id, posted_entry_id: entryId });
  } catch (e) {
    logger.error('HR payroll post error:', e);
    res.status(400).json({ error: e.message || 'Failed to post payroll' });
  }
});

module.exports = router;
// Attendance
router.get('/attendance', auditMiddleware('hr', 'read'), async (req, res) => {
  const { from, to, employee_id } = req.query || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const filters = [];
    const params = [];
    if (employee_id) { filters.push('employee_id = ?'); params.push(Number(employee_id)); }
    if (from) { filters.push('datetime(attendance_date) >= datetime(?)'); params.push(from); }
    if (to) { filters.push('datetime(attendance_date) <= datetime(?)'); params.push(to); }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    db.all(`SELECT * FROM hr_attendance ${where} ORDER BY attendance_date DESC, id DESC`, params, (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list attendance' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR attendance list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/attendance/import', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  // Accept simple CSV text: employee_code,date,check_in,check_out,hours
  const { csv_text } = req.body || {};
  if (!csv_text || typeof csv_text !== 'string') return res.status(400).json({ error: 'csv_text is required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const lines = csv_text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let count = 0;
    for (const line of lines) {
      const parts = line.split(',').map(s => s.trim());
      if (parts.length < 5) continue;
      const [employee_code, date, check_in, check_out, hoursStr] = parts;
      const emp = await new Promise((resolve, reject) => {
        db.get(`SELECT id FROM hr_employees WHERE employee_code = ?`, [employee_code], (err, row) => (err ? reject(err) : resolve(row)));
      });
      const empId = emp?.id;
      if (!empId) continue;
      const hours = Number(hoursStr || 0);
      await new Promise((resolve, reject) => {
        db.run(
          `INSERT INTO hr_attendance (employee_id, attendance_date, check_in, check_out, hours, source) VALUES (?, ?, ?, ?, ?, 'FINGERPRINT_CSV')`,
          [empId, date, check_in || null, check_out || null, Number.isFinite(hours) ? hours : 0],
          (err) => (err ? reject(err) : resolve())
        );
      });
      count++;
    }
    db.close();
    res.json({ imported: count });
  } catch (e) {
    logger.error('HR attendance import error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Time rules
router.get('/time-rules', auditMiddleware('hr', 'read'), async (req, res) => {
  const { employee_id } = req.query || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const params = [];
    const where = employee_id ? (params.push(Number(employee_id)), 'WHERE employee_id = ?') : '';
    db.all(`SELECT * FROM hr_time_rules ${where} ORDER BY employee_id ASC`, params, (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list time rules' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR time rules list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/time-rules', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { employee_id, daily_hours = 8, work_start = null, work_end = null, grace_minutes = 0, overtime_rate = 0 } = req.body || {};
  if (!employee_id) return res.status(400).json({ error: 'employee_id required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const existing = await new Promise((resolve, reject) => {
      db.get(`SELECT id FROM hr_time_rules WHERE employee_id = ?`, [Number(employee_id)], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (existing?.id) {
      db.run(
        `UPDATE hr_time_rules SET daily_hours = COALESCE(?, daily_hours), work_start = COALESCE(?, work_start), work_end = COALESCE(?, work_end), grace_minutes = COALESCE(?, grace_minutes), overtime_rate = COALESCE(?, overtime_rate), updated_at = CURRENT_TIMESTAMP WHERE employee_id = ?`,
        [Number(daily_hours) || 8, work_start || null, work_end || null, Number(grace_minutes) || 0, Number(overtime_rate) || 0, Number(employee_id)],
        function (err) {
          db.close();
          if (err) return res.status(500).json({ error: 'Failed to update time rule' });
          res.json({ id: existing.id });
        }
      );
    } else {
      db.run(
        `INSERT INTO hr_time_rules (employee_id, daily_hours, work_start, work_end, grace_minutes, overtime_rate) VALUES (?, ?, ?, ?, ?, ?)`,
        [Number(employee_id), Number(daily_hours) || 8, work_start || null, work_end || null, Number(grace_minutes) || 0, Number(overtime_rate) || 0],
        function (err) {
          db.close();
          if (err) return res.status(500).json({ error: 'Failed to create time rule' });
          res.json({ id: this.lastID });
        }
      );
    }
  } catch (e) {
    logger.error('HR time rules upsert error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Overtime calculation
router.post('/overtime/calculate', checkPermission('hr', 'read'), auditMiddleware('hr', 'read'), async (req, res) => {
  const { employee_id, from, to } = req.body || {};
  if (!employee_id || !from || !to) return res.status(400).json({ error: 'employee_id, from, to required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const rule = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM hr_time_rules WHERE employee_id = ?`, [Number(employee_id)], (err, row) => (err ? reject(err) : resolve(row)));
    });
    const dailyHours = Number(rule?.daily_hours || 8);
    const graceMinutes = Number(rule?.grace_minutes || 0);
    const overtimeRate = Number(rule?.overtime_rate || 0);
    const rows = await new Promise((resolve, reject) => {
      db.all(
        `SELECT attendance_date, hours FROM hr_attendance WHERE employee_id = ? AND datetime(attendance_date) >= datetime(?) AND datetime(attendance_date) <= datetime(?) ORDER BY attendance_date ASC`,
        [Number(employee_id), from, to],
        (err, r) => (err ? reject(err) : resolve(r || []))
      );
    });
    db.close();
    const details = (rows || []).map(r => {
      const hrs = Number(r.hours || 0);
      const overtimeHours = Math.max(0, hrs - dailyHours - (graceMinutes / 60));
      const overtimeAmount = overtimeHours * overtimeRate;
      return { date: r.attendance_date, hours: hrs, overtime_hours: Number(overtimeHours.toFixed(2)), overtime_amount: Number(overtimeAmount.toFixed(2)) };
    });
    const totals = {
      hours: Number(details.reduce((s, d) => s + d.hours, 0).toFixed(2)),
      overtime_hours: Number(details.reduce((s, d) => s + d.overtime_hours, 0).toFixed(2)),
      overtime_amount: Number(details.reduce((s, d) => s + d.overtime_amount, 0).toFixed(2))
    };
    res.json({ rule: rule || null, details, totals });
  } catch (e) {
    logger.error('HR overtime calculation error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Leave requests
router.get('/leave-requests', auditMiddleware('hr', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(`SELECT * FROM hr_leave_requests ORDER BY created_at DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list leave requests' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR leave list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/leave-requests', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { employee_id, type, start_date, end_date, reason, attachment_url } = req.body || {};
  if (!employee_id || !type || !start_date || !end_date) return res.status(400).json({ error: 'employee_id, type, start_date, end_date required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `INSERT INTO hr_leave_requests (employee_id, type, start_date, end_date, status, reason, attachment_url, approval_stage) VALUES (?, ?, ?, ?, 'PENDING', ?, ?, 'MANAGER')`,
      [Number(employee_id), String(type).toUpperCase(), start_date, end_date, reason || null, attachment_url || null],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to create leave request' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    logger.error('HR leave create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/leave-requests/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const { type, start_date, end_date, status, reason, attachment_url, approver_role, approved_by, action, approval_note } = req.body || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);

    // Fetch current request to process multi-level approval
    const existing = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM hr_leave_requests WHERE id = ?`, [id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    if (!existing) {
      db.close();
      return res.status(404).json({ error: 'Leave request not found' });
    }

    const nowIso = new Date().toISOString();
    const currentStage = String(existing.approval_stage || 'MANAGER').toUpperCase();
    const stageOrder = ['MANAGER', 'HR', 'EXECUTIVE'];
    const currentIndex = stageOrder.indexOf(currentStage);
    const nextStage = currentIndex >= 0 && currentIndex < stageOrder.length - 1 ? stageOrder[currentIndex + 1] : null;

    // Parse existing history
    let history = [];
    try { history = existing.approval_history ? JSON.parse(existing.approval_history) : []; } catch (_) { history = []; }

    let newStatus = status ? String(status).toUpperCase() : null;
    let setApprovedAt = false;
    let newStage = existing.approval_stage || 'MANAGER';
    let approverRole = approver_role || existing.approver_role || null;
    let approvedBy = (approved_by !== undefined ? Number(approved_by) : existing.approved_by) || null;

    if (action) {
      const act = String(action).toUpperCase();
      if (act === 'APPROVE') {
        // Append approval to history
        history.push({ stage: currentStage, approver_role: approverRole, approved_by: approvedBy, note: approval_note || null, approved_at: nowIso });
        if (nextStage) {
          newStatus = 'PENDING';
          newStage = nextStage;
        } else {
          newStatus = 'APPROVED';
          newStage = currentStage;
          setApprovedAt = true;
        }
      } else if (act === 'REJECT' || act === 'REJECTED') {
        history.push({ stage: currentStage, approver_role: approverRole, approved_by: approvedBy, note: approval_note || null, approved_at: nowIso, outcome: 'REJECTED' });
        newStatus = 'REJECTED';
        newStage = currentStage;
        setApprovedAt = true;
      }
    }

    const approvedAtFragment = setApprovedAt || newStatus === 'APPROVED' || newStatus === 'REJECTED' ? `, approved_at = CURRENT_TIMESTAMP` : '';
    const updateSql = `UPDATE hr_leave_requests SET 
      type = COALESCE(?, type), 
      start_date = COALESCE(?, start_date), 
      end_date = COALESCE(?, end_date), 
      status = COALESCE(?, status), 
      reason = COALESCE(?, reason), 
      attachment_url = COALESCE(?, attachment_url), 
      approver_role = COALESCE(?, approver_role), 
      approved_by = COALESCE(?, approved_by), 
      approval_note = COALESCE(?, approval_note), 
      approval_stage = COALESCE(?, approval_stage), 
      approval_history = COALESCE(?, approval_history)
      ${approvedAtFragment}, 
      updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?`;

    const params = [
      type ? String(type).toUpperCase() : null,
      start_date || null,
      end_date || null,
      newStatus || null,
      reason || null,
      attachment_url || null,
      approverRole || null,
      approvedBy !== undefined ? approvedBy : null,
      approval_note || null,
      newStage || null,
      JSON.stringify(history),
      id
    ];

    db.run(updateSql, params, function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to update leave request' });
      if (this.changes === 0) return res.status(404).json({ error: 'Leave request not found' });
      res.json({ id, status: newStatus || existing.status, approval_stage: newStage });
    });
  } catch (e) {
    logger.error('HR leave update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/leave-requests/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(`DELETE FROM hr_leave_requests WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to delete leave request' });
      if (this.changes === 0) return res.status(404).json({ error: 'Leave request not found' });
      res.json({ id });
    });
  } catch (e) {
    logger.error('HR leave delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Holidays
router.get('/holidays', auditMiddleware('hr', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(`SELECT * FROM hr_holidays ORDER BY holiday_date ASC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list holidays' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR holidays list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/holidays', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { holiday_date, name, is_paid = 1, region = null } = req.body || {};
  if (!holiday_date || !name) return res.status(400).json({ error: 'holiday_date and name required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `INSERT INTO hr_holidays (holiday_date, name, is_paid, region) VALUES (?, ?, ?, ?)`,
      [holiday_date, name, is_paid ? 1 : 0, region || null],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to add holiday' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    logger.error('HR holiday create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/holidays/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const { holiday_date, name, is_paid, region } = req.body || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `UPDATE hr_holidays SET holiday_date = COALESCE(?, holiday_date), name = COALESCE(?, name), is_paid = COALESCE(?, is_paid), region = COALESCE(?, region), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [holiday_date || null, name || null, (is_paid !== undefined ? (is_paid ? 1 : 0) : null), region || null, id],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to update holiday' });
        if (this.changes === 0) return res.status(404).json({ error: 'Holiday not found' });
        res.json({ id });
      }
    );
  } catch (e) {
    logger.error('HR holiday update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Holidays bulk import with region
router.post('/holidays/import', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { csv_text } = req.body || {};
  if (!csv_text || typeof csv_text !== 'string') return res.status(400).json({ error: 'csv_text is required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    const lines = csv_text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let count = 0;
    for (const line of lines) {
      const parts = line.split(',').map(s => s.trim());
      if (parts.length < 3) continue;
      const [date, name, isPaidStr, region] = [parts[0], parts[1], parts[2], parts[3] || null];
      const isPaid = String(isPaidStr || '1').toLowerCase() === '1' || String(isPaidStr || '').toLowerCase() === 'true' ? 1 : 0;
      await new Promise((resolve, reject) => {
        db.run(
          `INSERT INTO hr_holidays (holiday_date, name, is_paid, region) VALUES (?, ?, ?, ?)`,
          [date, name, isPaid, region],
          (err) => (err ? reject(err) : resolve())
        );
      });
      count++;
    }
    db.close();
    res.json({ imported: count });
  } catch (e) {
    logger.error('HR holidays import error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/holidays/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(`DELETE FROM hr_holidays WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to delete holiday' });
      if (this.changes === 0) return res.status(404).json({ error: 'Holiday not found' });
      res.json({ id });
    });
  } catch (e) {
    logger.error('HR holiday delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Insurance
router.get('/insurance', auditMiddleware('hr', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(`SELECT * FROM hr_insurance ORDER BY start_date DESC, id DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list insurance' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR insurance list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/insurance', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { employee_id, provider, policy_no, start_date, end_date, premium_amount = 0, company_contribution = 0, employee_contribution = 0, renewal_reminder_date = null } = req.body || {};
  if (!employee_id) return res.status(400).json({ error: 'employee_id required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `INSERT INTO hr_insurance (employee_id, provider, policy_no, start_date, end_date, premium_amount, company_contribution, employee_contribution, renewal_reminder_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [Number(employee_id), provider || null, policy_no || null, start_date || null, end_date || null, Number(premium_amount) || 0, Number(company_contribution) || 0, Number(employee_contribution) || 0, renewal_reminder_date || null],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to add insurance' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    logger.error('HR insurance create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/insurance/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const { provider, policy_no, start_date, end_date, premium_amount, company_contribution, employee_contribution, renewal_reminder_date } = req.body || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `UPDATE hr_insurance SET provider = COALESCE(?, provider), policy_no = COALESCE(?, policy_no), start_date = COALESCE(?, start_date), end_date = COALESCE(?, end_date), premium_amount = COALESCE(?, premium_amount), company_contribution = COALESCE(?, company_contribution), employee_contribution = COALESCE(?, employee_contribution), renewal_reminder_date = COALESCE(?, renewal_reminder_date), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [provider || null, policy_no || null, start_date || null, end_date || null, (premium_amount !== undefined ? Number(premium_amount) : null), (company_contribution !== undefined ? Number(company_contribution) : null), (employee_contribution !== undefined ? Number(employee_contribution) : null), renewal_reminder_date || null, id],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to update insurance' });
        if (this.changes === 0) return res.status(404).json({ error: 'Insurance record not found' });
        res.json({ id });
      }
    );
  } catch (e) {
    logger.error('HR insurance update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Insurance renewals within date range
router.get('/insurance/renewals', auditMiddleware('hr', 'read'), async (req, res) => {
  const { from, to } = req.query || {};
  if (!from || !to) return res.status(400).json({ error: 'from and to required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(
      `SELECT * FROM hr_insurance WHERE (renewal_reminder_date IS NOT NULL AND datetime(renewal_reminder_date) BETWEEN datetime(?) AND datetime(?))
        OR (end_date IS NOT NULL AND datetime(end_date) BETWEEN datetime(?) AND datetime(?))
       ORDER BY COALESCE(renewal_reminder_date, end_date) ASC`,
      [from, to, from, to],
      (err, rows) => {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to list renewals' });
        res.json(rows || []);
      }
    );
  } catch (e) {
    logger.error('HR insurance renewals error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/insurance/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(`DELETE FROM hr_insurance WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to delete insurance' });
      if (this.changes === 0) return res.status(404).json({ error: 'Insurance record not found' });
      res.json({ id });
    });
  } catch (e) {
    logger.error('HR insurance delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// Allowances
router.get('/allowances', auditMiddleware('hr', 'read'), async (req, res) => {
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.all(`SELECT * FROM hr_allowances ORDER BY created_at DESC`, [], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to list allowances' });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('HR allowances list error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.post('/allowances', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { employee_id, name, amount, recurring_type = 'MONTHLY', effective_start_date = null, effective_end_date = null } = req.body || {};
  if (!employee_id || !name || !amount) return res.status(400).json({ error: 'employee_id, name, amount required' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `INSERT INTO hr_allowances (employee_id, name, amount, recurring_type, effective_start_date, effective_end_date) VALUES (?, ?, ?, ?, ?, ?)`,
      [Number(employee_id), name, Number(amount) || 0, recurring_type || 'MONTHLY', effective_start_date || null, effective_end_date || null],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to add allowance' });
        res.json({ id: this.lastID });
      }
    );
  } catch (e) {
    logger.error('HR allowance create error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.put('/allowances/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  const { name, amount, recurring_type, effective_start_date, effective_end_date } = req.body || {};
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(
      `UPDATE hr_allowances SET name = COALESCE(?, name), amount = COALESCE(?, amount), recurring_type = COALESCE(?, recurring_type), effective_start_date = COALESCE(?, effective_start_date), effective_end_date = COALESCE(?, effective_end_date), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [name || null, (amount !== undefined ? Number(amount) : null), recurring_type || null, effective_start_date || null, effective_end_date || null, id],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to update allowance' });
        if (this.changes === 0) return res.status(404).json({ error: 'Allowance not found' });
        res.json({ id });
      }
    );
  } catch (e) {
    logger.error('HR allowance update error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

router.delete('/allowances/:id', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });
  try {
    const db = await getDatabase();
    await ensureHrSchema(db);
    db.run(`DELETE FROM hr_allowances WHERE id = ?`, [id], function (err) {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to delete allowance' });
      if (this.changes === 0) return res.status(404).json({ error: 'Allowance not found' });
      res.json({ id });
    });
  } catch (e) {
    logger.error('HR allowance delete error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

// H4: Leave balances
router.get('/leave-balances/:employeeId', auditMiddleware('hr', 'read'), async (req, res) => {
  const empId = Number(req.params.employeeId);
  try {
    const db = await getDatabase();
    db.all(`SELECT * FROM hr_leave_balances WHERE employee_id = ? ORDER BY fiscal_year DESC, leave_type`, [empId], (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to fetch leave balances' });
      res.json(rows || []);
    });
  } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/leave-balances', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { employee_id, leave_type, annual_entitlement = 21, fiscal_year } = req.body || {};
  if (!employee_id || !leave_type) return res.status(400).json({ error: 'employee_id and leave_type required' });
  const year = fiscal_year || new Date().getFullYear();
  try {
    const db = await getDatabase();
    db.run(
      `INSERT INTO hr_leave_balances (employee_id, leave_type, annual_entitlement, used, remaining, fiscal_year)
       VALUES (?, ?, ?, 0, ?, ?)
       ON CONFLICT (employee_id, leave_type, fiscal_year) DO UPDATE SET annual_entitlement = ?, remaining = ? - used, updated_at = CURRENT_TIMESTAMP`,
      [employee_id, leave_type, annual_entitlement, annual_entitlement, year, annual_entitlement, annual_entitlement],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to create leave balance' });
        res.json({ id: this.lastID || employee_id });
      }
    );
  } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// H4: Decrement leave balance when leave request approved
router.post('/leave-balances/deduct', checkPermission('hr', 'update'), auditMiddleware('hr', 'update'), async (req, res) => {
  const { employee_id, leave_type, days } = req.body || {};
  if (!employee_id || !leave_type || !days) return res.status(400).json({ error: 'employee_id, leave_type, days required' });
  const year = new Date().getFullYear();
  try {
    const db = await getDatabase();
    db.run(
      `UPDATE hr_leave_balances SET used = used + ?, remaining = remaining - ?, updated_at = CURRENT_TIMESTAMP
       WHERE employee_id = ? AND leave_type = ? AND fiscal_year = ?`,
      [Number(days), Number(days), employee_id, leave_type, year],
      function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to deduct leave' });
        if (this.changes === 0) return res.status(404).json({ error: 'Leave balance not found' });
        res.json({ employee_id, leave_type, days_deducted: days });
      }
    );
  } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// H1: Gratuity / End-of-service calculation
router.get('/gratuity/:employeeId', auditMiddleware('hr', 'read'), async (req, res) => {
  const empId = Number(req.params.employeeId);
  try {
    const db = await getDatabase();
    db.get(`SELECT * FROM hr_employees WHERE id = ?`, [empId], (err, emp) => {
      db.close();
      if (err || !emp) return res.status(404).json({ error: 'Employee not found' });
      const hireDate = emp.hire_date ? new Date(emp.hire_date) : new Date(emp.created_at);
      const endDate = emp.termination_date ? new Date(emp.termination_date) : new Date();
      const yearsOfService = (endDate - hireDate) / (365.25 * 24 * 3600 * 1000);
      const salary = Number(emp.base_salary) || 0;
      // Egyptian labor law: 0.5 month per year for first 5 years, 1 month per year after
      let gratuity = 0;
      if (yearsOfService <= 5) {
        gratuity = (salary / 2) * yearsOfService;
      } else {
        gratuity = (salary / 2) * 5 + salary * (yearsOfService - 5);
      }
      res.json({
        employee_id: empId,
        name: emp.full_name,
        hire_date: emp.hire_date,
        years_of_service: Math.round(yearsOfService * 100) / 100,
        base_salary: salary,
        gratuity_amount: Math.round(gratuity * 100) / 100
      });
    });
  } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

// H2: Overtime auto-calculation from attendance
router.get('/overtime/:employeeId', auditMiddleware('hr', 'read'), async (req, res) => {
  const empId = Number(req.params.employeeId);
  const { from_date, to_date } = req.query || {};
  try {
    const db = await getDatabase();
    // Get employee time rules
    const timeRule = await new Promise((resolve, reject) => {
      db.get(`SELECT * FROM hr_time_rules WHERE employee_id = ? ORDER BY id DESC LIMIT 1`, [empId], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });
    const standardHours = (timeRule && Number(timeRule.standard_hours)) || 8;
    const overtimeRate = (timeRule && Number(timeRule.overtime_rate)) || 1.5;

    let sql = `SELECT * FROM hr_attendance WHERE employee_id = ?`;
    const params = [empId];
    if (from_date) { sql += ` AND date >= ?`; params.push(from_date); }
    if (to_date) { sql += ` AND date <= ?`; params.push(to_date); }
    sql += ` ORDER BY date ASC`;

    db.all(sql, params, (err, records) => {
      db.close();
      if (err) return res.status(500).json({ error: 'Failed to fetch attendance' });
      let totalOvertimeHours = 0;
      const details = (records || []).map(r => {
        const hoursWorked = Number(r.hours_worked) || 0;
        const overtime = Math.max(0, hoursWorked - standardHours);
        totalOvertimeHours += overtime;
        return { date: r.date, hours_worked: hoursWorked, overtime_hours: overtime };
      });
      res.json({
        employee_id: empId,
        standard_hours: standardHours,
        overtime_rate: overtimeRate,
        total_overtime_hours: totalOvertimeHours,
        details
      });
    });
  } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.use(authenticateToken);
