/**
 * Quality Control Routes
 * Inspections, defect tracking, and QC reports
 */
const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('./auth');
const { logger } = require('../utils/logger');

// Default QC checklist items for cabinet manufacturing
const DEFAULT_CHECKLIST = [
  { id: 'dimensions', label: 'Dimensions within tolerance (±1mm)', category: 'Measurement' },
  { id: 'squareness', label: 'Panel squareness verified', category: 'Measurement' },
  { id: 'edge_banding', label: 'Edge banding adhesion and alignment', category: 'Finish' },
  { id: 'surface_quality', label: 'Surface free of scratches/dents', category: 'Finish' },
  { id: 'color_match', label: 'Color/grain matches specification', category: 'Finish' },
  { id: 'hardware_fit', label: 'Hardware holes and fittings correct', category: 'Assembly' },
  { id: 'drawer_slides', label: 'Drawer slides operate smoothly', category: 'Assembly' },
  { id: 'door_alignment', label: 'Door hinges aligned, soft-close works', category: 'Assembly' },
  { id: 'structural', label: 'Structural integrity - no wobble', category: 'Structure' },
  { id: 'packaging', label: 'Clean, properly wrapped for shipping', category: 'Packing' }
];

/**
 * GET /api/quality/inspections
 */
router.get('/inspections', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();
    const { work_order_id, status, from, to } = req.query;
    let sql = `
            SELECT qi.*,
                   wo.wo_number, wo.status as wo_status,
                   (SELECT COUNT(*) FROM qc_defects d WHERE d.inspection_id = qi.id) as defect_count
            FROM quality_inspections qi
            LEFT JOIN work_orders wo ON qi.work_order_id = wo.id
            WHERE 1=1
        `;
    const params = [];
    if (work_order_id) { sql += ` AND qi.work_order_id = ?`; params.push(work_order_id); }
    if (status) { sql += ` AND qi.overall_status = ?`; params.push(status); }
    if (from) { sql += ` AND qi.created_at >= ?`; params.push(from); }
    if (to) { sql += ` AND qi.created_at <= ?`; params.push(to); }
    sql += ` ORDER BY qi.created_at DESC`;

    db.all(sql, params, (err, rows) => {
      db.close();
      if (err) {
        logger.error('Quality inspections SQL error:', err.message);
        return res.status(500).json({ error: err.message });
      }
      // Parse checklist JSON
      const parsed = (rows || []).map(r => ({
        ...r,
        checklist: r.checklist_json ? JSON.parse(r.checklist_json) : []
      }));
      res.json(parsed);
    });
  } catch (e) {
    logger.error('List inspections error:', e.message, e.stack);
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * GET /api/quality/inspections/stats
 */
router.get('/inspections/stats', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();
    const stats = await new Promise((resolve, reject) => {
      db.get(`
                SELECT
                    COUNT(*) as total_inspections,
                    SUM(CASE WHEN overall_status = 'PASS' THEN 1 ELSE 0 END) as passed,
                    SUM(CASE WHEN overall_status = 'FAIL' THEN 1 ELSE 0 END) as failed,
                    SUM(CASE WHEN overall_status = 'REWORK' THEN 1 ELSE 0 END) as rework,
                    ROUND(AVG(pass_rate), 1) as avg_pass_rate
                FROM quality_inspections
            `, [], (err, row) => err ? reject(err) : resolve(row));
    });

    const defectStats = await new Promise((resolve, reject) => {
      db.get(`
                SELECT
                    COUNT(*) as total_defects,
                    SUM(CASE WHEN resolution = 'OPEN' THEN 1 ELSE 0 END) as open_defects,
                    SUM(CASE WHEN severity = 'CRITICAL' THEN 1 ELSE 0 END) as critical_defects
                FROM qc_defects
            `, [], (err, row) => err ? reject(err) : resolve(row));
    });

    db.close();
    res.json({ ...stats, ...defectStats });
  } catch (e) {
    logger.error('QC stats error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * GET /api/quality/checklist-template
 */
router.get('/checklist-template', authenticateToken, (req, res) => {
  res.json(DEFAULT_CHECKLIST);
});

/**
 * POST /api/quality/inspections
 */
router.post('/inspections', authenticateToken, async (req, res) => {
  try {
    const { work_order_id, cabinet_instance_id, stage, inspector, checklist, overall_status, pass_rate, notes } = req.body;
    const db = await getDatabase();

    const result = await new Promise((resolve, reject) => {
      db.run(`
                INSERT INTO quality_inspections (work_order_id, cabinet_instance_id, stage, inspector, checklist_json, overall_status, pass_rate, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [work_order_id || null, cabinet_instance_id || null, stage || 'Final', inspector || 'System',
      JSON.stringify(checklist || []), overall_status || 'PASS', pass_rate ?? 100, notes || null],
        function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
    });

    db.close();
    res.status(201).json({ id: result.id, message: 'Inspection recorded' });
  } catch (e) {
    logger.error('Create inspection error:', e);
    res.status(500).json({ error: e.message || 'Internal error' });
  }
});

/**
 * GET /api/quality/defects
 */
router.get('/defects', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();
    const { resolution, severity, work_order_id } = req.query;
    let sql = `
            SELECT d.*, wo.wo_number
            FROM qc_defects d
            LEFT JOIN work_orders wo ON d.work_order_id = wo.id
            WHERE 1=1
        `;
    const params = [];
    if (resolution) { sql += ` AND d.resolution = ?`; params.push(resolution); }
    if (severity) { sql += ` AND d.severity = ?`; params.push(severity); }
    if (work_order_id) { sql += ` AND d.work_order_id = ?`; params.push(work_order_id); }
    sql += ` ORDER BY d.created_at DESC`;

    db.all(sql, params, (err, rows) => {
      db.close();
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    });
  } catch (e) {
    logger.error('List defects error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * POST /api/quality/defects
 */
router.post('/defects', authenticateToken, async (req, res) => {
  try {
    const { inspection_id, work_order_id, defect_type, severity, description, location, reported_by } = req.body;
    if (!defect_type) return res.status(400).json({ error: 'defect_type is required' });

    const db = await getDatabase();
    const result = await new Promise((resolve, reject) => {
      db.run(`
                INSERT INTO qc_defects (inspection_id, work_order_id, defect_type, severity, description, location, reported_by)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [inspection_id || null, work_order_id || null, defect_type, severity || 'MINOR',
      description || null, location || null, reported_by || null],
        function (err) { err ? reject(err) : resolve({ id: this.lastID }); });
    });

    db.close();
    res.status(201).json({ id: result.id, message: 'Defect recorded' });
  } catch (e) {
    logger.error('Create defect error:', e);
    res.status(500).json({ error: e.message || 'Internal error' });
  }
});

/**
 * PUT /api/quality/defects/:id/resolve
 */
router.put('/defects/:id/resolve', authenticateToken, async (req, res) => {
  try {
    const { resolution, resolution_notes } = req.body;
    const validResolutions = ['FIXED', 'REWORKED', 'SCRAPPED', 'ACCEPTED'];
    if (!validResolutions.includes(resolution)) {
      return res.status(400).json({ error: `Must be one of: ${validResolutions.join(', ')}` });
    }

    const db = await getDatabase();
    await new Promise((resolve, reject) => {
      db.run(`
                UPDATE qc_defects SET resolution = ?, resolution_notes = ?, resolved_at = CURRENT_TIMESTAMP WHERE id = ?
            `, [resolution, resolution_notes || null, req.params.id],
        (err) => err ? reject(err) : resolve());
    });

    db.close();
    res.json({ message: `Defect marked as ${resolution}` });
  } catch (e) {
    logger.error('Resolve defect error:', e);
    res.status(500).json({ error: 'Internal error' });
  }
});

/**
 * DELETE /api/quality/defects/:id
 */
router.delete('/defects/:id', authenticateToken, async (req, res) => {
  try {
    const db = await getDatabase();
    await new Promise((r, j) => {
      db.run(`DELETE FROM qc_defects WHERE id = ?`, [req.params.id], (e) => e ? j(e) : r());
    });
    db.close();
    res.json({ message: 'Defect deleted' });
  } catch (e) {
    res.status(500).json({ error: 'Internal error' });
  }
});

// Legacy endpoints (backward compatibility)
router.get('/inspections/by-instance/:instanceId', async (req, res) => {
  try {
    const db = await getDatabase();
    db.all('SELECT * FROM quality_inspections WHERE cabinet_instance_id = ? ORDER BY created_at DESC',
      [req.params.instanceId], (err, rows) => {
        db.close();
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows || []);
      });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
