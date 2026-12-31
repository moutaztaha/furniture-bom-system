const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { validateBody } = require('../middleware/validation');
const mrpService = require('../services/mrpService');

function generatePRNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `PR-${y}${m}${d}-${hh}${mm}${ss}${ms}-${rand}`;
}

router.post('/run', authenticateToken, checkPermission('mrp', 'run'), auditMiddleware('mrp', 'run'), validateBody({
  horizon_days: { required: false, type: 'number', min: 1 }
}), async (req, res) => {
  const horizon = Number(req.body.horizon_days || 30);

  try {
    const result = await mrpService.runMRP(horizon);
    res.json(result);
  } catch (err) {
    console.error('MRP Run Error:', err);
    res.status(500).json({ error: 'MRP run failed' });
  }
});

router.get('/recommendations', authenticateToken, checkPermission('mrp', 'read'), async (req, res) => {
  const db = await getDatabase();
  const { status = 'DRAFT', limit = 100, offset = 0 } = req.query;
  const q = `SELECT mr.*, m.name as material_name, m.consumption_unit as unit FROM mrp_recommendations mr JOIN materials m ON mr.material_id = m.id WHERE mr.status = ? ORDER BY mr.due_date ASC LIMIT ? OFFSET ?`;
  db.all(q, [String(status), Number(limit), Number(offset)], (err, rows) => {
    db.close();
    if (err) return res.status(500).json({ error: 'Failed to list recommendations' });
    res.json(rows || []);
  });
});

router.post('/confirm', authenticateToken, checkPermission('mrp', 'confirm'), auditMiddleware('mrp', 'confirm'), validateBody({
  recommendation_ids: { required: true, type: 'string' }
}), async (req, res) => {
  const db = await getDatabase();
  try {
    const ids = (req.body.recommendation_ids || '').split(',').map(x => Number(x)).filter(x => Number.isFinite(x) && x > 0);
    if (ids.length === 0) { db.close(); return res.status(400).json({ error: 'recommendation_ids required' }); }
    const placeholders = ids.map(() => '?').join(',');
    const rowsQ = `SELECT mr.id, mr.material_id, mr.qty, mr.due_date, m.consumption_unit as unit FROM mrp_recommendations mr JOIN materials m ON mr.material_id = m.id WHERE mr.id IN (${placeholders})`;
    db.all(rowsQ, ids, (err, recs) => {
      if (err) { db.close(); return res.status(500).json({ error: 'Failed to load recommendations' }); }
      const prNo = generatePRNumber();
      db.serialize(() => {
        db.run('BEGIN');
        db.run(`INSERT INTO purchase_requests (pr_no, requester_id, department, status, notes) VALUES (?, NULL, 'MRP', 'DRAFT', 'MRP draft')`, [prNo], function (e1) {
          if (e1) { db.run('ROLLBACK'); db.close(); return res.status(500).json({ error: 'Failed to create PR' }); }
          const prId = this.lastID;
          const stmt = db.prepare(`INSERT INTO purchase_request_items (purchase_request_id, material_id, requested_qty, unit, target_date, supplier_id, remarks) VALUES (?, ?, ?, ?, ?, NULL, 'MRP')`);
          let failed = false;
          for (const r of recs || []) {
            stmt.run([prId, r.material_id, Math.abs(Number(r.qty || 0)), r.unit || null, r.due_date || null], (ie) => { if (ie) failed = true; });
          }
          stmt.finalize((fe) => {
            if (fe || failed) { db.run('ROLLBACK'); db.close(); return res.status(500).json({ error: 'Failed to insert PR items' }); }
            db.run(`UPDATE mrp_recommendations SET status = 'CONFIRMED', updated_at = CURRENT_TIMESTAMP WHERE id IN (${placeholders})`, ids, (ue) => {
              if (ue) { db.run('ROLLBACK'); db.close(); return res.status(500).json({ error: 'Failed to update recommendations' }); }
              db.run('COMMIT');
              db.close();
              res.json({ pr_id: prId, pr_no: prNo, items: (recs || []).length });
            });
          });
        });
      });
    });
  } catch (_) {
    db.close();
    res.status(500).json({ error: 'Confirm failed' });
  }
});

module.exports = router;
