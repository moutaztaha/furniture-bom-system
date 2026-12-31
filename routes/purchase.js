const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { getDatabase } = require('../database/init');
const { logger } = require('../utils/logger');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { authenticateToken, checkPermission } = require('./auth');
const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable').default || require('jspdf-autotable');
const rateLimit = require('express-rate-limit');
const { RATE_LIMIT_EXPORT_MAX, RATE_LIMIT_EXPORT_WINDOW_MS } = require('../config');
const { postReceiptJournal, reverseReceiptJournal } = require('../utils/accounting');

// Limit heavy export endpoints
const exportLimiter = rateLimit({
  windowMs: RATE_LIMIT_EXPORT_WINDOW_MS,
  max: RATE_LIMIT_EXPORT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
});

function generatePONumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `PO-${y}${m}${d}-${hh}${mm}${ss}${ms}-${rand}`;
}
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
function generateReceiptNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  return `RCPT-${y}${m}${d}-${hh}${mm}${ss}${ms}-${rand}`;
}

function validatePOPayload(body) {
  const errors = [];
  const { supplier_id, items } = body || {};
  if (!supplier_id || !Number.isInteger(Number(supplier_id)) || Number(supplier_id) <= 0) {
    errors.push({ field: 'supplier_id', message: 'supplier_id must be a positive integer' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    errors.push({ field: 'items', message: 'items must be a non-empty array' });
  } else {
    items.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        errors.push({ field: `items[${idx}]`, message: 'item must be an object' });
        return;
      }
      if (!item.material_id || !Number.isInteger(Number(item.material_id)) || Number(item.material_id) <= 0) {
        errors.push({ field: `items[${idx}].material_id`, message: 'material_id must be a positive integer' });
      }
      const qty = Number(item.ordered_qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        errors.push({ field: `items[${idx}].ordered_qty`, message: 'ordered_qty must be a positive number' });
      }
      const price = Number(item.price ?? 0);
      if (!Number.isFinite(price) || price < 0) {
        errors.push({ field: `items[${idx}].price`, message: 'price must be a non-negative number' });
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

function validatePRPayload(body) {
  const errors = [];
  const { requester_id, department, notes, items } = body || {};
  if (requester_id != null && (!Number.isInteger(Number(requester_id)) || Number(requester_id) <= 0)) {
    errors.push({ field: 'requester_id', message: 'requester_id must be a positive integer when provided' });
  }
  if (department != null && typeof department !== 'string') {
    errors.push({ field: 'department', message: 'department must be a string when provided' });
  }
  if (notes != null && typeof notes !== 'string') {
    errors.push({ field: 'notes', message: 'notes must be a string when provided' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    errors.push({ field: 'items', message: 'items must be a non-empty array' });
  } else {
    items.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        errors.push({ field: `items[${idx}]`, message: 'item must be an object' });
        return;
      }
      if (item.material_id == null || !Number.isInteger(Number(item.material_id)) || Number(item.material_id) <= 0) {
        errors.push({ field: `items[${idx}].material_id`, message: 'material_id must be a positive integer' });
      }
      const rq = Number(item.requested_qty);
      if (!Number.isFinite(rq) || rq <= 0) {
        errors.push({ field: `items[${idx}].requested_qty`, message: 'requested_qty must be a positive number' });
      }
      if (item.target_date != null) {
        const ts = Date.parse(item.target_date);
        if (Number.isNaN(ts)) {
          errors.push({ field: `items[${idx}].target_date`, message: 'target_date must be a valid ISO date when provided' });
        }
      }
      if (item.supplier_id != null && (!Number.isInteger(Number(item.supplier_id)) || Number(item.supplier_id) <= 0)) {
        errors.push({ field: `items[${idx}].supplier_id`, message: 'supplier_id must be a positive integer when provided' });
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

function validatePOItems(items) {
  const errors = [];
  if (!Array.isArray(items)) {
    return { valid: false, errors: [{ field: 'items', message: 'items must be an array' }] };
  }
  items.forEach((it, idx) => {
    if (!it || typeof it !== 'object') {
      errors.push({ field: `items[${idx}]`, message: 'item must be an object' });
      return;
    }
    if (!it.material_id || !Number.isInteger(Number(it.material_id)) || Number(it.material_id) <= 0) {
      errors.push({ field: `items[${idx}].material_id`, message: 'material_id must be a positive integer' });
    }
    const qty = Number(it.ordered_qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      errors.push({ field: `items[${idx}].ordered_qty`, message: 'ordered_qty must be a positive number' });
    }
    const price = Number(it.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      errors.push({ field: `items[${idx}].price`, message: 'price must be a non-negative number' });
    }
    if (it.unit != null && typeof it.unit !== 'string') {
      errors.push({ field: `items[${idx}].unit`, message: 'unit must be a string when provided' });
    }
    if (it.currency != null && typeof it.currency !== 'string') {
      errors.push({ field: `items[${idx}].currency`, message: 'currency must be a string when provided' });
    }
    if (it.remarks != null && typeof it.remarks !== 'string') {
      errors.push({ field: `items[${idx}].remarks`, message: 'remarks must be a string when provided' });
    }
  });
  return { valid: errors.length === 0, errors };
}

async function recordMovement(db, materialId, type, qty, referenceId, referenceType, notes = '') {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      db.run(
        `INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_id, reference_type, notes)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [materialId, type, Math.abs(Number(qty)), referenceId, referenceType, notes],
        function(err) {
          if (err) {
            db.run('ROLLBACK');
            return reject(err);
          }
          const stockChange = type === 'IN' ? Math.abs(Number(qty)) : -Math.abs(Number(qty));
          db.run(
            `UPDATE inventory SET current_stock = current_stock + ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
            [stockChange, materialId],
            function(err2) {
              if (err2) {
                db.run('ROLLBACK');
                return reject(err2);
              }
              db.run('COMMIT');
              resolve(this.lastID);
            }
          );
        }
      );
    });
  });
}

// ===== Purchase Requests =====
router.get('/requests', auditMiddleware('purchase_requests', 'read'), async (req, res) => {
  const db = await getDatabase();
  const sql = `
    SELECT pr.*, 
           COALESCE(SUM(pri.requested_qty), 0) as total_requested,
           COALESCE(SUM(pri.approved_qty), 0) as total_approved
    FROM purchase_requests pr
    LEFT JOIN purchase_request_items pri ON pr.id = pri.purchase_request_id
    GROUP BY pr.id
    ORDER BY pr.created_at DESC`;
  db.all(sql, [], (err, rows) => {
    if (err) {
      logger.error('Error listing PRs:', err);
      res.status(500).json({ error: 'Failed to list purchase requests' });
      db.close();
      return;
    }
    res.json(rows);
    db.close();
  });
});

router.get('/requests/:id', auditMiddleware('purchase_requests', 'read'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get('SELECT * FROM purchase_requests WHERE id = ?', [id], (err, pr) => {
    if (err) {
      res.status(500).json({ error: 'Failed to load PR' });
      db.close();
      return;
    }
    if (!pr) {
      res.status(404).json({ error: 'PR not found' });
      db.close();
      return;
    }
    const itemsSql = `SELECT pri.*, m.name as material_name FROM purchase_request_items pri LEFT JOIN materials m ON pri.material_id = m.id WHERE purchase_request_id = ? ORDER BY pri.id ASC`;
    db.all(itemsSql, [id], (err2, items) => {
      if (err2) {
        res.status(500).json({ error: 'Failed to load PR items' });
      } else {
        res.json({ ...pr, items });
      }
      db.close();
    });
  });
});
router.post('/requests', authenticateToken, checkPermission('purchase_requests', 'create'), auditMiddleware('purchase_requests', 'create'), async (req, res) => {
  const db = await getDatabase();
  const { requester_id, department, notes, items = [] } = req.body;
  // Structural validation
  const validation = validatePRPayload(req.body);
  if (!validation.valid) {
    db.close();
    return res.status(400).json({ error: 'Invalid purchase request payload', details: validation.errors });
  }
  // Referential integrity: materials and suppliers must exist when referenced
  const materialIds = [...new Set(items.map(it => Number(it.material_id)).filter(id => Number.isInteger(id)))];
  const supplierIds = [...new Set(items.map(it => Number(it.supplier_id)).filter(id => Number.isInteger(id)))];
  const placeholders = (arr) => arr.map(() => '?').join(',');
  const prNo = generatePRNumber();

  const checkMaterials = (cb) => {
    if (materialIds.length === 0) return cb(null, []);
    db.all(`SELECT id FROM materials WHERE id IN (${placeholders(materialIds)})`, materialIds, (err, rows) => {
      if (err) return cb(err);
      const found = new Set(rows.map(r => Number(r.id)));
      const missing = materialIds.filter(id => !found.has(id));
      cb(null, missing);
    });
  };
  const checkSuppliers = (cb) => {
    if (supplierIds.length === 0) return cb(null, []);
    db.all(`SELECT id FROM suppliers WHERE id IN (${placeholders(supplierIds)})`, supplierIds, (err, rows) => {
      if (err) return cb(err);
      const found = new Set(rows.map(r => Number(r.id)));
      const missing = supplierIds.filter(id => !found.has(id));
      cb(null, missing);
    });
  };

  checkMaterials((matErr, missingMaterials) => {
    if (matErr) {
      logger.error('Error validating PR materials:', matErr);
      db.close();
      return res.status(500).json({ error: 'Failed to validate materials' });
    }
    if (missingMaterials.length > 0) {
      db.close();
      return res.status(400).json({ error: 'Unknown materials referenced', missing_material_ids: missingMaterials });
    }
    checkSuppliers((supErr, missingSuppliers) => {
      if (supErr) {
        logger.error('Error validating PR suppliers:', supErr);
        db.close();
        return res.status(500).json({ error: 'Failed to validate suppliers' });
      }
      if (missingSuppliers.length > 0) {
        db.close();
        return res.status(400).json({ error: 'Unknown suppliers referenced', missing_supplier_ids: missingSuppliers });
      }
      // Proceed with transactional insert once validations pass
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        db.run(
          `INSERT INTO purchase_requests (pr_no, requester_id, department, status, notes)
           VALUES (?, ?, ?, 'DRAFT', ?)`,
          [prNo, requester_id || null, department || '', notes || ''],
          function(err) {
            if (err) {
              db.run('ROLLBACK');
              logger.error('Error creating PR:', err);
              db.close();
              return res.status(500).json({ error: 'Failed to create purchase request' });
            }
            const prId = this.lastID;
            const stmt = db.prepare(
              `INSERT INTO purchase_request_items (purchase_request_id, material_id, requested_qty, unit, target_date, supplier_id, remarks)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            );
            let invalid = false;
            for (const item of items) {
              const rq = Number(item.requested_qty);
              if (item.material_id == null || !Number.isFinite(rq) || rq <= 0) {
                invalid = true;
                break;
              }
              stmt.run([
                prId,
                Number(item.material_id),
                Math.abs(rq),
                item.unit || null,
                item.target_date || null,
                item.supplier_id != null ? Number(item.supplier_id) : null,
                item.remarks || ''
              ], (err2) => {
                if (err2) {
                  db.run('ROLLBACK');
                  logger.error('Error inserting PR item:', err2);
                  db.close();
                  return res.status(500).json({ error: 'Failed to insert PR item' });
                }
              });
            }
            stmt.finalize((finalizeErr) => {
              if (finalizeErr || invalid) {
                db.run('ROLLBACK');
                db.close();
                return res.status(400).json({ error: invalid ? 'Invalid item: material_id and positive requested_qty are required' : 'Failed to finalize PR items' });
              }
              db.run('COMMIT');
              const payload = { id: prId, pr_no: prNo };
              db.close();
              res.status(201).json(payload);
            });
          }
        );
      });
    });
  });
});

router.post('/requests/:id/submit', authenticateToken, checkPermission('purchase_requests', 'update'), auditMiddleware('purchase_requests', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get(`SELECT status FROM purchase_requests WHERE id = ?`, [id], (err, pr) => {
    if (err) {
      db.close();
      return res.status(500).json({ error: 'Failed to load PR' });
    }
    if (!pr) {
      db.close();
      return res.status(404).json({ error: 'PR not found' });
    }
    const status = String(pr.status || '').toUpperCase();
    if (status !== 'DRAFT') {
      db.close();
      return res.status(403).json({ error: `Only DRAFT PR can be submitted (current: ${status})` });
    }
    db.run(`UPDATE purchase_requests SET status = 'SUBMITTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], function(upErr) {
      if (upErr) {
        db.close();
        return res.status(500).json({ error: 'Failed to submit PR' });
      }
      if (this.changes === 0) {
        db.close();
        return res.status(404).json({ error: 'PR not found' });
      }
      db.close();
      res.json({ message: 'PR submitted', id });
    });
  });
});

router.post('/requests/:id/approve', authenticateToken, checkPermission('purchase_requests', 'update'), auditMiddleware('purchase_requests', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { approvals = [], approved_by } = req.body;
  if (!Array.isArray(approvals) || approvals.length === 0) {
    db.close();
    return res.status(400).json({ error: 'Approvals array is required' });
  }
  if (approved_by != null && (!Number.isInteger(Number(approved_by)) || Number(approved_by) <= 0)) {
    db.close();
    return res.status(400).json({ error: 'approved_by must be a positive integer when provided' });
  }

  // Ensure PR exists and is SUBMITTED before approving
  db.get(`SELECT status FROM purchase_requests WHERE id = ?`, [id], (err, pr) => {
    if (err) {
      db.close();
      return res.status(500).json({ error: 'Failed to load PR' });
    }
    if (!pr) {
      db.close();
      return res.status(404).json({ error: 'PR not found' });
    }
    const prStatus = String(pr.status || '').toUpperCase();
    if (prStatus !== 'SUBMITTED') {
      db.close();
      return res.status(403).json({ error: `Only SUBMITTED PR can be approved (current: ${prStatus})` });
    }

    // Load PR items to validate approval quantities and ownership
    db.all(`SELECT id, requested_qty FROM purchase_request_items WHERE purchase_request_id = ?`, [id], (loadErr, items) => {
      if (loadErr) {
        db.close();
        return res.status(500).json({ error: 'Failed to load PR items for validation' });
      }
      const itemMap = new Map(items.map(r => [r.id, Number(r.requested_qty || 0)]));
      for (const a of approvals) {
        const rq = itemMap.get(a.item_id);
        const qty = Number(a.approved_qty);
        if (!itemMap.has(a.item_id)) {
          db.close();
          return res.status(400).json({ error: `Item ${a.item_id} does not belong to PR ${id}` });
        }
        if (!Number.isFinite(qty) || qty < 0) {
          db.close();
          return res.status(400).json({ error: `Invalid approved_qty for item ${a.item_id}` });
        }
        if (qty > rq) {
          db.close();
          return res.status(400).json({ error: `Approved quantity exceeds requested for item ${a.item_id}` });
        }
      }

      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        const stmt = db.prepare(`UPDATE purchase_request_items SET approved_qty = ?, item_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND purchase_request_id = ?`);
        for (const a of approvals) {
          const qty = Math.max(0, Number(a.approved_qty || 0));
          const status = qty > 0 ? 'APPROVED' : 'PENDING';
          stmt.run([qty, status, a.item_id, id]);
        }
        stmt.finalize((finalizeErr) => {
          if (finalizeErr) {
            db.run('ROLLBACK');
            db.close();
            return res.status(500).json({ error: 'Failed to approve PR items' });
          }
          db.get(`SELECT SUM(requested_qty) as rq, SUM(approved_qty) as aq FROM purchase_request_items WHERE purchase_request_id = ?`, [id], (totErr, totals) => {
            if (totErr) {
              db.run('ROLLBACK');
              db.close();
              return res.status(500).json({ error: 'Failed to compute totals' });
            }
            const status = (Number(totals.aq || 0) >= Number(totals.rq || 0)) ? 'APPROVED' : 'PARTLY_APPROVED';
            db.run(`UPDATE purchase_requests SET status = ?, approved_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, approved_by || null, id], function(upErr) {
              if (upErr) {
                db.run('ROLLBACK');
                db.close();
                return res.status(500).json({ error: 'Failed to update PR status' });
              }
              db.run('COMMIT');
              db.close();
              res.json({ message: 'PR approved', id, status });
            });
          });
        });
      });
    });
  });
});

// ===== Purchase Orders =====
// PATCH /purchase/requests/:id - edit purchase request header and items
router.patch('/requests/:id', authenticateToken, auditMiddleware('purchase_requests', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { department, notes, requester_id, items } = req.body || {};

  db.get(`SELECT * FROM purchase_requests WHERE id = ?`, [id], (err, pr) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to load PR' });
    }
    if (!pr) {
      return res.status(404).json({ error: 'PR not found' });
    }
    // Enforce status and role-based edit guards similar to PO
    const status = String(pr.status || '').toUpperCase();
    const isAdmin = req.user && req.user.role === 'admin';
    if (status === 'APPROVED') {
      // Allow admin to edit approved PR, block others
      if (!isAdmin) {
        return res.status(403).json({ error: 'Only admin can edit APPROVED purchase requests' });
      }
    }
    if (!(status === 'DRAFT' || status === 'SUBMITTED' || status === 'PARTLY_APPROVED' || status === 'APPROVED')) {
      return res.status(403).json({ error: `Editing not allowed for status ${status}` });
    }

    // If replacing items, validate material and supplier references
    const replaceItems = Array.isArray(items);
    const materialIds = replaceItems ? [...new Set(items.map(it => Number(it.material_id)).filter(Number.isFinite))] : [];
    const supplierIds = replaceItems ? [...new Set(items.map(it => Number(it.supplier_id)).filter(Number.isFinite))] : [];
    const placeholders = (arr) => arr.map(() => '?').join(',');

    const proceedWithUpdate = () => {
      db.run('BEGIN TRANSACTION');
      // Update header fields
      db.run(
        `UPDATE purchase_requests SET department = COALESCE(?, department), notes = COALESCE(?, notes), requester_id = COALESCE(?, requester_id), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [department ?? null, notes ?? null, requester_id ?? null, id],
        function (upErr) {
          if (upErr) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to update PR header' });
          }

          if (!replaceItems) {
            db.run('COMMIT');
            return res.json({ message: 'PR updated', id });
          }

          // Replace items: delete all then insert new
          db.run(`DELETE FROM purchase_request_items WHERE purchase_request_id = ?`, [id], function (delErr) {
            if (delErr) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Failed to clear PR items' });
            }
            const stmt = db.prepare(
              `INSERT INTO purchase_request_items (purchase_request_id, material_id, requested_qty, unit, target_date, supplier_id, remarks)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            );
            for (const it of items) {
              const rq = Number(it.requested_qty);
              if (it.material_id == null || !Number.isFinite(rq) || rq <= 0) {
                stmt.finalize(() => db.run('ROLLBACK'));
                return res.status(400).json({ error: 'Invalid item: material_id and positive requested_qty are required' });
              }
              stmt.run([
                id,
                Number(it.material_id),
                Math.abs(rq),
                it.unit || null,
                it.target_date || null,
                it.supplier_id != null ? Number(it.supplier_id) : null,
                it.remarks || ''
              ], (insErr) => {
                if (insErr) {
                  stmt.finalize(() => db.run('ROLLBACK'));
                  return res.status(500).json({ error: 'Failed to insert PR item' });
                }
              });
            }
            stmt.finalize((finalizeErr) => {
              if (finalizeErr) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Failed to finalize PR items' });
              }
              db.run('COMMIT');
              res.json({ message: 'PR updated', id });
            });
          });
        }
      );
    };

    if (replaceItems) {
      if (materialIds.length > 0) {
        db.all(`SELECT id FROM materials WHERE id IN (${placeholders(materialIds)})`, materialIds, (mErr, rows) => {
          if (mErr) {
            return res.status(500).json({ error: 'Failed to validate materials' });
          }
          const found = new Set((rows || []).map(r => Number(r.id)));
          const missing = materialIds.filter(id2 => !found.has(id2));
          if (missing.length > 0) {
            return res.status(400).json({ error: 'Unknown materials referenced', missing_material_ids: missing });
          }
          if (supplierIds.length > 0) {
            db.all(`SELECT id FROM suppliers WHERE id IN (${placeholders(supplierIds)})`, supplierIds, (sErr, sRows) => {
              if (sErr) {
                return res.status(500).json({ error: 'Failed to validate suppliers' });
              }
              const sfound = new Set((sRows || []).map(r => Number(r.id)));
              const smissing = supplierIds.filter(id3 => !sfound.has(id3));
              if (smissing.length > 0) {
                return res.status(400).json({ error: 'Unknown suppliers referenced', missing_supplier_ids: smissing });
              }
              proceedWithUpdate();
            });
          } else {
            proceedWithUpdate();
          }
        });
      } else {
        proceedWithUpdate();
      }
    } else {
      proceedWithUpdate();
    }
  });
});

// DELETE /purchase/requests/:id - delete purchase request (all statuses allowed)
router.delete('/requests/:id', authenticateToken, auditMiddleware('purchase_requests', 'delete'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.serialize(() => {
    db.get(`SELECT status FROM purchase_requests WHERE id = ?`, [id], (err, pr) => {
      if (err) return res.status(500).json({ error: 'Failed to load PR' });
      if (!pr) return res.status(404).json({ error: 'PR not found' });
      // Allow deletion for all statuses
      db.run('BEGIN TRANSACTION');
      db.run(`DELETE FROM purchase_request_items WHERE purchase_request_id = ?`, [id], function(err1) {
        if (err1) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Failed to delete PR items' });
        }
        db.run(`DELETE FROM purchase_requests WHERE id = ?`, [id], function(err2) {
          if (err2) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to delete PR' });
          }
          db.run('COMMIT');
          res.json({ message: 'Purchase request deleted successfully' });
          db.close();
        });
      });
    });
  });
});
 router.get('/orders', auditMiddleware('purchase_orders', 'read'), async (req, res) => {
  const db = await getDatabase();
  const sql = `SELECT po.*, s.name as supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id ORDER BY po.created_at DESC`;
  db.all(sql, [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to list POs' });
    }
    res.json(rows);
    db.close();
  });
});

router.post('/orders', authenticateToken, checkPermission('purchase_orders', 'create'), auditMiddleware('purchase_orders', 'create'), async (req, res) => {
  const db = await getDatabase();
  const { supplier_id, pr_id = null, notes = '', items = [] } = req.body;
  const { valid, errors } = validatePOPayload(req.body);
  if (!valid) {
    return res.status(400).json({ error: 'Invalid payload', details: errors });
  }
  const poNo = generatePONumber();
  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    db.run(
      `INSERT INTO purchase_orders (po_number, supplier_id, status, pr_id, notes)
       VALUES (?, ?, 'DRAFT', ?, ?)`,
      [poNo, supplier_id, pr_id, notes],
      function(err) {
        if (err) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Failed to create PO' });
        }
        const poId = this.lastID;
        const stmt = db.prepare(
          `INSERT INTO purchase_order_items (
             purchase_order_id,
             material_id,
             ordered_qty,
             unit,
             price,
             currency,
             remarks,
             quantity_needed,
             unit_cost,
             total_cost
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        let hasErr = false;
        for (const item of items) {
          if (!item.material_id || !Number.isFinite(Number(item.ordered_qty)) || Number(item.ordered_qty) <= 0) {
            hasErr = true;
            break;
          }
          const qty = Number(item.ordered_qty);
          const unitPrice = Number(item.price || 0);
          const total = qty * unitPrice;
  stmt.run(poId, item.material_id, qty, item.unit || '', unitPrice, item.currency || 'EGP', item.remarks || '', qty, unitPrice, total);
        }
        stmt.finalize((e) => {
          if (e || hasErr) {
            db.run('ROLLBACK');
            return res.status(400).json({ error: 'Invalid PO items' });
          }
          db.get(`SELECT po.*, s.name as supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?`, [poId], (e2, row) => {
            if (e2) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Failed to fetch created PO' });
            }
            db.run('COMMIT');
            res.status(201).json(row);
            db.close();
          });
        });
      }
    );
  });
});

// PATCH /purchase/orders/:id - update DRAFT PO header and optional items replacement
router.patch('/orders/:id', authenticateToken, auditMiddleware('purchase_orders', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { supplier_id, notes, items } = req.body;
  db.serialize(() => {
    db.get(`SELECT * FROM purchase_orders WHERE id = ?`, [id], (err, po) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to load PO' });
      }
      if (!po) {
        return res.status(404).json({ error: 'PO not found' });
      }
      // Enforce status and role-based edit guards
      const status = String(po.status || '').toUpperCase();
      const isAdmin = req.user && req.user.role === 'admin';
      if (status === 'POSTED') {
        return res.status(403).json({ error: 'Editing is blocked for POSTED purchase orders' });
      }
      if ((status === 'APPROVED' || status === 'ISSUED') && !isAdmin) {
        return res.status(403).json({ error: 'Only admin can edit APPROVED or ISSUED purchase orders' });
      }
      if (!(status === 'DRAFT' || status === 'APPROVED' || status === 'ISSUED')) {
        return res.status(403).json({ error: `Editing not allowed for status ${status}` });
      }
      db.run('BEGIN TRANSACTION');
      // Update header
      db.run(
        `UPDATE purchase_orders SET supplier_id = COALESCE(?, supplier_id), notes = COALESCE(?, notes), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [supplier_id || null, notes ?? null, id],
        function(err2) {
          if (err2) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to update PO' });
          }
          const replaceItems = Array.isArray(items);
          if (!replaceItems) {
            db.run('COMMIT');
            return db.get(`SELECT po.*, s.name as supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?`, [id], (e3, row) => {
              if (e3) return res.status(500).json({ error: 'PO updated but failed to fetch' });
              res.json(row);
              db.close();
            });
          }
          // Validate items structure
          const v = validatePOItems(items);
          if (!v.valid) {
            db.run('ROLLBACK');
            return res.status(400).json({ error: 'Invalid PO items', details: v.errors });
          }
          // Referential integrity check for materials
          const materialIds = [...new Set(items.map(it => Number(it.material_id)).filter(n => Number.isInteger(n)))];
          const placeholders = materialIds.map(() => '?').join(',');
          const proceedWithReplacement = () => {
            // Replace items atomically
            db.run(`DELETE FROM purchase_order_items WHERE purchase_order_id = ?`, [id], function(errDel) {
              if (errDel) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Failed to clear PO items' });
              }
              if (items.length === 0) {
                db.run('COMMIT');
                return db.get(`SELECT po.*, s.name as supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?`, [id], (e4, row) => {
                  if (e4) return res.status(500).json({ error: 'PO updated but failed to fetch' });
                  res.json(row);
                  db.close();
                });
              }
              const stmt = db.prepare(
                `INSERT INTO purchase_order_items (
                   purchase_order_id,
                   material_id,
                   ordered_qty,
                   unit,
                   price,
                   currency,
                   remarks
                 ) VALUES (?, ?, ?, ?, ?, ?, ?)`
              );
              let invalid = false;
              for (const it of items) {
                const qty = Number(it.ordered_qty);
                const price = Number(it.price ?? 0);
                if (!it.material_id || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
                  invalid = true;
                  break;
                }
  stmt.run(id, Number(it.material_id), qty, it.unit || '', price, it.currency || 'EGP', it.remarks || '');
              }
              stmt.finalize((e5) => {
                if (e5 || invalid) {
                  db.run('ROLLBACK');
                  return res.status(400).json({ error: 'Invalid PO items' });
                }
                db.run('COMMIT');
                db.get(`SELECT po.*, s.name as supplier_name FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?`, [id], (e6, row) => {
                  if (e6) return res.status(500).json({ error: 'PO updated but failed to fetch' });
                  res.json(row);
                  db.close();
                });
              });
            });
          };
          if (materialIds.length > 0) {
            db.all(`SELECT id FROM materials WHERE id IN (${placeholders})`, materialIds, (mErr, rows) => {
              if (mErr) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Failed to validate materials' });
              }
              const found = new Set(rows.map(r => Number(r.id)));
              const missing = materialIds.filter(id => !found.has(id));
              if (missing.length > 0) {
                db.run('ROLLBACK');
                return res.status(400).json({ error: 'Unknown materials referenced', missing_material_ids: missing });
              }
              proceedWithReplacement();
            });
          } else {
            proceedWithReplacement();
          }
        }
      );
    });
  });
});

// DELETE /purchase/orders/:id - delete PO (all statuses allowed)
router.delete('/orders/:id', authenticateToken, auditMiddleware('purchase_orders', 'delete'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.serialize(() => {
    db.get(`SELECT status FROM purchase_orders WHERE id = ?`, [id], (err, po) => {
      if (err) return res.status(500).json({ error: 'Failed to load PO' });
      if (!po) return res.status(404).json({ error: 'PO not found' });
      // Allow deletion for all statuses
      db.run('BEGIN TRANSACTION');
      db.run(`DELETE FROM purchase_order_items WHERE purchase_order_id = ?`, [id], function(err1) {
        if (err1) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Failed to delete PO items' });
        }
        db.run(`DELETE FROM purchase_orders WHERE id = ?`, [id], function(err2) {
          if (err2) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to delete PO' });
          }
          db.run('COMMIT');
          res.json({ message: 'Purchase order deleted successfully' });
          db.close();
        });
      });
    });
  });
});

router.post('/orders/generate-from-pr/:id', authenticateToken, checkPermission('purchase_orders', 'create'), auditMiddleware('purchase_orders', 'create'), async (req, res) => {
  const db = await getDatabase();
  const prId = req.params.id;
  const { supplier_id = null } = req.body || {};

  // Load approved items for the PR
  db.all(`SELECT pri.*, m.name as material_name FROM purchase_request_items pri LEFT JOIN materials m ON pri.material_id = m.id WHERE pri.purchase_request_id = ? AND COALESCE(pri.approved_qty, 0) > 0`, [prId], (err, items) => {
    if (err) return res.status(500).json({ error: 'Failed to load approved PR items' });
    if (!items || items.length === 0) return res.status(400).json({ error: 'No approved items to generate POs' });

    // Decide grouping
    let groups = new Map();
    if (supplier_id) {
      groups.set(Number(supplier_id), items);
    } else {
      for (const it of items) {
        const sid = Number(it.supplier_id);
        if (!sid || Number.isNaN(sid)) {
          return res.status(400).json({ error: `Item ${it.id} has no supplier; provide supplier_id or set supplier per item` });
        }
        if (!groups.has(sid)) groups.set(sid, []);
        groups.get(sid).push(it);
      }
    }

    // Create POs
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      const created = [];
      const createOne = (sid, its) => new Promise((resolve, reject) => {
        const poNo = generatePONumber();
        db.run(
          `INSERT INTO purchase_orders (po_number, supplier_id, status, pr_id, notes) VALUES (?, ?, 'DRAFT', ?, ?)`,
          [poNo, sid, prId, `Auto-generated from PR ${prId}`],
          function(err2) {
            if (err2) return reject(err2);
            const poId = this.lastID;
            const stmt = db.prepare(
              `INSERT INTO purchase_order_items (
                 purchase_order_id,
                 material_id,
                 ordered_qty,
                 unit,
                 price,
                 currency,
                 remarks,
                 quantity_needed,
                 unit_cost,
                 total_cost
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            );
            for (const it of its) {
              const qty = Math.abs(Number(it.approved_qty || 0));
              const unitPrice = 0; // price not known at PR stage
              const total = 0;
              stmt.run([
                poId,
                it.material_id,
                qty,
                it.unit || null,
                null,
                null,
                `From PR item ${it.id}`,
                qty,
                unitPrice,
                total
              ]);
            }
            stmt.finalize((fe) => {
              if (fe) return reject(fe);
              created.push({ id: poId, po_no: poNo, supplier_id: sid, item_count: its.length });
              resolve();
            });
          }
        );
      });

      (async () => {
        try {
          for (const [sid, its] of groups.entries()) {
            await createOne(sid, its);
          }
          db.run('COMMIT');
          res.json({ message: 'POs generated', pr_id: Number(prId), created_pos: created });
        } catch (e2) {
          logger.error('Failed generating POs from PR:', e2);
          db.run('ROLLBACK');
          res.status(500).json({ error: 'Failed to generate purchase orders' });
        }
      })();
    });
  });
});
router.post('/orders/:id/send', authenticateToken, checkPermission('purchase_orders', 'update'), exportLimiter, auditMiddleware('purchase_orders', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { subject: customSubject, body: customBody, to: overrideTo, cc, bcc } = req.body || {};
  try {
    // Get supplier
    const supplier = await new Promise(async (resolve, reject) => {
      const db2 = await getDatabase();
      db2.get('SELECT s.* FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?', [id], (err, row) => {
        db2.close();
        if (err) return reject(err);
        resolve(row);
      });
    });

    // Mark as SENT
    db.run(`UPDATE purchase_orders SET status = 'SENT', sent_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], async function(err) {
      if (err) {
        return res.status(500).json({ error: 'Failed to send PO' });
      }

      // Attempt to generate PDF for attachment
      let attachmentPath = null;
      try {
        const po = await new Promise((resolve, reject) => {
          db.get(`SELECT po.*, s.name as supplier_name, s.email as supplier_email, s.address as supplier_address, s.phone as supplier_phone, s.contact_person as supplier_contact FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?`, [id], (e, row) => {
            if (e) return reject(e);
            resolve(row);
          });
        });
        if (po) {
          const items = await new Promise((resolve, reject) => {
            db.all(
              `SELECT poi.*, m.name as material_name, m.description as material_description
               FROM purchase_order_items poi
               LEFT JOIN materials m ON poi.material_id = m.id
               WHERE poi.purchase_order_id = ?
               ORDER BY poi.id ASC`,
              [id],
              (e2, rows) => (e2 ? reject(e2) : resolve(rows || []))
            );
          });

          const doc = new jsPDF();
          const company = process.env.COMPANY_NAME || 'BOM System';
          const companyAddress = process.env.COMPANY_ADDRESS || '';
          const companyPhone = process.env.COMPANY_PHONE || '';
          const companyEmail = process.env.COMPANY_EMAIL || '';

          // Add logo if available
          try {
            const logoPath = process.env.COMPANY_LOGO_PATH || path.join(__dirname, '..', 'uploads', 'company-logo.png');
            if (fs.existsSync(logoPath)) {
              const logoBuf = fs.readFileSync(logoPath);
              const base64Logo = 'data:image/png;base64,' + logoBuf.toString('base64');
              doc.addImage(base64Logo, 'PNG', 160, 10, 40, 20);
            }
          } catch {}

          // Header blocks: Company (left) and Supplier (right)
          doc.setFontSize(14);
          doc.text(company, 20, 20);
          doc.setFontSize(10);
          const leftLines = [];
          if (companyAddress) leftLines.push(companyAddress);
          if (companyPhone) leftLines.push(`Phone: ${companyPhone}`);
          if (companyEmail) leftLines.push(`Email: ${companyEmail}`);
          let y = 26;
          leftLines.forEach(line => { doc.text(String(line), 20, y); y += 6; });

          doc.setFontSize(12);
          doc.text('Supplier', 120, 20);
          doc.setFontSize(10);
          const supplierLines = [
            po.supplier_name || 'N/A',
            po.supplier_contact ? `Attn: ${po.supplier_contact}` : null,
            po.supplier_address || null,
            po.supplier_phone ? `Phone: ${po.supplier_phone}` : null,
            po.supplier_email ? `Email: ${po.supplier_email}` : null,
          ].filter(Boolean);
          let yRight = 26;
          supplierLines.forEach(line => { doc.text(String(line), 120, yRight); yRight += 6; });

          // Title and PO meta under header blocks
          const headerBottom = Math.max(y, yRight);
          doc.setFontSize(18);
          doc.text('Purchase Order', 20, headerBottom + 8);
          doc.setFontSize(11);
          const createdDate = po.created_at ? new Date(po.created_at).toLocaleDateString() : new Date().toLocaleDateString();
          doc.text(`PO No: ${po.po_no || po.po_number || id}`, 20, headerBottom + 18);
          doc.text(`Date: ${createdDate}`, 120, headerBottom + 18);
          if (po.notes) doc.text(`Notes: ${po.notes}`, 20, headerBottom + 26);

          // Table with optional price/amount columns
          let totalAmount = 0;
          const hasPrice = (items || []).some(it => Number(it.price));
          const head = hasPrice
            ? [['Material', 'Description', 'Qty', 'Unit', 'Price', 'Amount']]
            : [['Material', 'Description', 'Qty', 'Unit']];
          const body = (items || []).map(it => {
            const qty = Number(it.ordered_qty || it.quantity_needed || 0);
            const price = Number(it.price || 0);
            const amount = qty * price;
            if (hasPrice) totalAmount += amount;
            const row = [
              it.material_name || String(it.material_id || ''),
              String(it.description || it.material_description || ''),
              String(qty || ''),
              String(it.unit || ''),
            ];
            if (hasPrice) {
              row.push(String(price ? price.toFixed(2) : ''));
              row.push(String(amount ? amount.toFixed(2) : ''));
            }
            return row;
          });
          autoTable(doc, {
            startY: headerBottom + 36,
            head,
            body,
            styles: { fontSize: 10 },
            headStyles: { fillColor: [240, 240, 240] },
          });

          // Totals footer if price present
          if (hasPrice) {
            const currency = po.currency || (items.find(i => i.currency) || {}).currency || '';
            const yTotal = doc.lastAutoTable.finalY + 10;
            doc.setFontSize(12);
            doc.text(`Total: ${currency} ${totalAmount.toFixed(2)}`, 160, yTotal, { align: 'right' });
          }

          // Terms & Conditions page
          const terms = process.env.PO_TERMS || 'Payment due as per agreed terms. Delivery timelines as discussed. Warranty applies where specified.';
          doc.addPage();
          doc.setFontSize(14);
          doc.text('Terms & Conditions', 20, 20);
          doc.setFontSize(11);
          const splitTerms = doc.splitTextToSize(terms, 170);
          doc.text(splitTerms, 20, 32);

          // Footer with page numbers on all pages
          const pageCount = doc.internal.getNumberOfPages();
          for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(9);
            doc.text(`Page ${i} of ${pageCount}`, 200, 290, { align: 'right' });
            doc.text(`${company} — ${new Date().toLocaleDateString()}`, 20, 290);
          }

          const uploadsDir = path.join(__dirname, '..', 'uploads');
          try { if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true }); } catch {}
          const fileName = `po-${po.po_no || po.po_number || id}.pdf`;
          const filePath = path.join(uploadsDir, fileName);
          const pdfBuf = Buffer.from(doc.output('arraybuffer'));
          fs.writeFileSync(filePath, pdfBuf);
          attachmentPath = filePath;
        }
      } catch (pdfErr) {
        logger.warn('PO PDF generation failed:', pdfErr);
      }

      // Normalize cc/bcc to arrays
      const normalize = (v) => {
        if (!v) return undefined;
        if (Array.isArray(v)) return v.map(s => String(s).trim()).filter(Boolean);
        return String(v).split(/[;,\s]+/).map(s => s.trim()).filter(Boolean);
      };

      // Email notification (best-effort) with attachment or link
      const targetEmail = overrideTo || (supplier && supplier.email);
      if (targetEmail) {
        try {
          const defaultHtml = `<div style=\"font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#333\"><p>Dear ${supplier?.name || 'Supplier'},</p>
<p>Please find Purchase Order #${id} ${attachmentPath ? 'attached' : 'at the link below'}.</p>
${attachmentPath ? '' : `<p><a href=\"${req.protocol}://${req.get('host')}/api/reports/purchase-orders/${id}/export/pdf\" target=\"_blank\" style=\"color:#1677ff\">Download PO PDF</a></p>`}
<p>Regards,<br/>${process.env.COMPANY_NAME || 'BOM System'}</p></div>`;
          const html = customBody ? customBody : defaultHtml;
          const attachments = attachmentPath ? [{ filename: path.basename(attachmentPath), path: attachmentPath }] : [];
          await sendEmail(targetEmail, customSubject || `Purchase Order #${id}`, html, attachments, normalize(cc), normalize(bcc));
        } catch (e) {
          logger.warn('Email send failed:', e);
        }
      }
      res.json({ message: 'PO marked as SENT', id, attachment: attachmentPath ? path.basename(attachmentPath) : undefined });
    });
  } catch (error) {
    logger.error('Error sending PO:', error);
    res.status(500).json({ error: 'Failed to send PO' });
  }
});

// ===== Receipts =====

// Validate receipt payload before DB operations
function validateReceiptPayload(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Body must be an object'] };
  }
  const { po_id, items, received_by } = body;
  if (!po_id) errors.push('po_id is required');
  if (!Array.isArray(items) || items.length === 0) errors.push('items must be a non-empty array');
  const itemErrors = [];
  if (Array.isArray(items)) {
    items.forEach((item, idx) => {
      const problems = [];
      const qty = Number(item?.received_qty);
      if (!item?.po_item_id) problems.push('po_item_id missing');
      if (!item?.material_id) problems.push('material_id missing');
      if (!Number.isFinite(qty) || qty <= 0) problems.push('received_qty must be a positive number');
      // unit optional, remarks optional
      if (problems.length) itemErrors.push({ index: idx, problems });
    });
  }
  if (itemErrors.length) errors.push(`Invalid items: ${JSON.stringify(itemErrors)}`);
  return { valid: errors.length === 0, errors };
}
router.get('/receipts', auditMiddleware('receipts', 'read'), async (req, res) => {
  const db = await getDatabase();
  db.all(`SELECT * FROM receipts ORDER BY created_at DESC`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Failed to list receipts' });
    res.json(rows);
    db.close();
  });
});

router.post('/receipts', authenticateToken, checkPermission('receipts', 'create'), auditMiddleware('receipts', 'create'), async (req, res) => {
  const db = await getDatabase();
  const { po_id, notes = '', items = [], received_by } = req.body;
  const validation = validateReceiptPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({ error: 'Invalid receipt payload', details: validation.errors });
  }
  const receiptNo = generateReceiptNumber();
  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    db.run(`INSERT INTO receipts (receipt_no, po_id, status, received_by, notes) VALUES (?, ?, 'DRAFT', ?, ?)`, [receiptNo, po_id, received_by || null, notes], function(err) {
      if (err) {
        db.run('ROLLBACK');
        return res.status(500).json({ error: 'Failed to create receipt' });
      }
      const receiptId = this.lastID;
      const stmt = db.prepare(`INSERT INTO receipt_items (receipt_id, po_item_id, material_id, received_qty, unit, remarks) VALUES (?, ?, ?, ?, ?, ?)`);
      for (const item of items) {
        const qty = Math.abs(Number(item.received_qty));
        if (!item.po_item_id || !item.material_id || !Number.isFinite(qty) || qty <= 0) {
          db.run('ROLLBACK');
          return res.status(400).json({ error: 'Invalid receipt item: po_item_id, material_id, positive received_qty required' });
        }
        stmt.run([
          receiptId,
          item.po_item_id,
          item.material_id,
          qty,
          item.unit || null,
          item.remarks || ''
        ]);
      }
      stmt.finalize((err2) => {
        if (err2) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Failed to finalize receipt items' });
        }
        db.run('COMMIT');
        res.status(201).json({ id: receiptId, receipt_no: receiptNo });
      });
    });
  });
});

// Post (finalize) receipt – perform inventory IN and update PO items received_qty
router.post('/receipts/:id/post', authenticateToken, checkPermission('receipts', 'update'), auditMiddleware('receipts', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;

  // Ensure receipt exists and is DRAFT
  db.get(`SELECT status FROM receipts WHERE id = ?`, [id], (errRec, receipt) => {
    if (errRec) return res.status(500).json({ error: 'Failed to load receipt' });
    if (!receipt) return res.status(404).json({ error: 'Receipt not found' });
    if (String(receipt.status).toUpperCase() !== 'DRAFT') {
      return res.status(400).json({ error: 'Receipt already posted or invalid status' });
    }

    // Load items with PO context for validation
    db.all(
      `SELECT ri.*, poi.material_id, poi.ordered_qty, COALESCE(poi.received_qty, 0) as po_received_qty
       FROM receipt_items ri
       LEFT JOIN purchase_order_items poi ON ri.po_item_id = poi.id
       WHERE ri.receipt_id = ?`,
      [id],
      async (err, items) => {
        if (err) return res.status(500).json({ error: 'Failed to load receipt items' });
        if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'No items to post for receipt' });

        // Validate no overshoot beyond remaining quantity
        const issues = [];
        for (const item of items) {
          if (!item.po_item_id || item.material_id == null) {
            issues.push({ item_id: item.id, message: 'Invalid item linkage' });
            continue;
          }
          const qty = Math.abs(Number(item.received_qty || 0));
          if (!Number.isFinite(qty) || qty <= 0) {
            issues.push({ item_id: item.id, message: 'received_qty must be a positive number' });
            continue;
          }
          const remaining = Number(item.ordered_qty || 0) - Number(item.po_received_qty || 0);
          if (qty > remaining) {
            issues.push({ item_id: item.id, po_item_id: item.po_item_id, message: `received_qty ${qty} exceeds remaining ${remaining}` });
          }
        }
        if (issues.length > 0) {
          return res.status(400).json({ error: 'Invalid receipt post quantities', details: issues });
        }

        try {
          for (const item of items) {
            const qty = Math.abs(Number(item.received_qty || 0));
            if (qty > 0) {
              await recordMovement(db, item.material_id, 'IN', qty, id, 'RECEIPT', item.remarks || '');
              // Update PO item received and status
              await new Promise((resolve, reject) => {
                db.run(
                  `UPDATE purchase_order_items
                   SET received_qty = COALESCE(received_qty, 0) + ?,
                       item_status = CASE WHEN COALESCE(received_qty, 0) + ? >= ordered_qty THEN 'RECEIVED' ELSE 'PARTLY_RECEIVED' END
                   WHERE id = ?`,
                  [qty, qty, item.po_item_id],
                  function(err2) {
                    if (err2) return reject(err2);
                    resolve();
                  }
                );
              });
            }
          }
          // Mark receipt as posted, then create accounting journal
          db.run(`UPDATE receipts SET status = 'POSTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [id], async function(err3) {
            if (err3) return res.status(500).json({ error: 'Failed to mark receipt posted' });
            try {
              await postReceiptJournal(db, id);
            } catch (je) {
              console.error('Receipt journal posting failed:', je);
              return res.status(500).json({ error: 'Receipt posted but accounting journal failed' });
            }
            res.json({ message: 'Receipt posted, inventory updated, accounting journal created', id });
          });
        } catch (e) {
          logger.error('Error posting receipt:', e);
          res.status(500).json({ error: 'Failed to post receipt' });
        }
      }
    );
  });
});

// Export receipt as PDF for signatures
router.get('/receipts/:id/export/pdf', exportLimiter, auditMiddleware('receipts', 'read'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get(`SELECT r.*, po.* FROM receipts r LEFT JOIN purchase_orders po ON r.po_id = po.id WHERE r.id = ?`, [id], (err, receipt) => {
    if (err) { db.close(); return res.status(500).json({ error: 'Failed to fetch receipt' }); }
    if (!receipt) { db.close(); return res.status(404).json({ error: 'Receipt not found' }); }
    db.all(
      `SELECT ri.*, m.name as material_name, m.consumption_unit as material_unit
       FROM receipt_items ri
       LEFT JOIN materials m ON ri.material_id = m.id
       WHERE ri.receipt_id = ?
       ORDER BY ri.id ASC`,
      [id],
      (err2, items) => {
        db.close();
        if (err2) return res.status(500).json({ error: 'Failed to fetch receipt items' });
        try {
          const doc = new jsPDF();
          const company = process.env.COMPANY_NAME || 'BOM System';
          doc.setFontSize(16);
          doc.text('Goods Receipt', 20, 20);
          doc.setFontSize(11);
          const createdDate = receipt.created_at ? new Date(receipt.created_at).toLocaleString() : new Date().toLocaleString();
          const metaLeft = [
            `Receipt No: ${receipt.receipt_no || id}`,
            `PO No: ${receipt.po_no || receipt.po_id}`,
            `Status: ${receipt.status || ''}`,
          ];
          const metaRight = [
            `Received By: ${receipt.received_by || ''}`,
            `Date: ${createdDate}`,
            receipt.notes ? `Notes: ${receipt.notes}` : null,
          ].filter(Boolean);
          let yL = 28; metaLeft.forEach(line => { doc.text(String(line), 20, yL); yL += 6; });
          let yR = 28; metaRight.forEach(line => { doc.text(String(line), 120, yR); yR += 6; });

          const head = [['Material', 'Received Qty', 'Unit', 'Remarks']];
          const body = (items || []).map(it => [
            it.material_name || String(it.material_id || ''),
            String(it.received_qty ?? ''),
            String(it.material_unit || it.unit || ''),
            String(it.remarks || ''),
          ]);
          autoTable(doc, { startY: Math.max(yL, yR) + 8, head, body, styles: { fontSize: 10 }, headStyles: { fillColor: [240, 240, 240] } });

          // Signature area
          const ySig = doc.lastAutoTable.finalY + 12;
          doc.setFontSize(12);
          doc.text('Signatures', 20, ySig);
          doc.setFontSize(10);
          doc.text('Received By:', 20, ySig + 10);
          doc.line(50, ySig + 10, 100, ySig + 10);
          doc.text('Stores/Inventory:', 20, ySig + 20);
          doc.line(55, ySig + 20, 100, ySig + 20);
          doc.text('Date:', 120, ySig + 10);
          doc.line(135, ySig + 10, 190, ySig + 10);
          doc.text('Signature:', 120, ySig + 20);
          doc.line(140, ySig + 20, 190, ySig + 20);

          const pageCount = doc.internal.getNumberOfPages();
          for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(9);
            doc.text(`Page ${i} of ${pageCount}`, 200, 290, { align: 'right' });
            doc.text(`${company} — ${new Date().toLocaleDateString()}`, 20, 290);
          }
          const pdfBuf = Buffer.from(doc.output('arraybuffer'));
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `inline; filename="receipt_${receipt.receipt_no || id}.pdf"`);
          res.send(pdfBuf);
        } catch (e) {
          logger.error('Failed generating receipt PDF:', e);
          res.status(500).json({ error: 'Failed to generate PDF' });
        }
      }
    );
  });
});

// DELETE /purchase/receipts/:id - delete a receipt (reverse inventory if posted)
router.delete('/receipts/:id', authenticateToken, auditMiddleware('receipts', 'delete'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;

  db.get(`SELECT status FROM receipts WHERE id = ?`, [id], (errRec, receipt) => {
    if (errRec) return res.status(500).json({ error: 'Failed to load receipt' });
    if (!receipt) return res.status(404).json({ error: 'Receipt not found' });

    const status = String(receipt.status || '').toUpperCase();
    if (status === 'POSTED') {
      db.all(
        `SELECT ri.*, poi.ordered_qty, COALESCE(poi.received_qty, 0) as po_received_qty
         FROM receipt_items ri
         LEFT JOIN purchase_order_items poi ON ri.po_item_id = poi.id
         WHERE ri.receipt_id = ?
         ORDER BY ri.id ASC`,
        [id],
        async (errItems, items) => {
          if (errItems) return res.status(500).json({ error: 'Failed to load receipt items' });
          db.run('BEGIN TRANSACTION');
          try {
            for (const item of items) {
              const qty = Math.abs(Number(item.received_qty || 0));
              if (qty > 0 && item.material_id) {
                await recordMovement(db, item.material_id, 'OUT', qty, id, 'RECEIPT', 'Reversal due to receipt deletion');
                await new Promise((resolve, reject) => {
                  db.run(
                    `UPDATE purchase_order_items
                     SET received_qty = MAX(0, COALESCE(received_qty, 0) - ?),
                         item_status = CASE 
                           WHEN (COALESCE(received_qty, 0) - ?) >= ordered_qty THEN 'RECEIVED'
                           WHEN (COALESCE(received_qty, 0) - ?) > 0 THEN 'PARTLY_RECEIVED'
                           ELSE 'PENDING'
                         END,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE id = ?`,
                    [qty, qty, qty, item.po_item_id],
                    function(err2) { if (err2) return reject(err2); resolve(); }
                  );
                });
              }
            }
            await new Promise((resolve, reject) => {
              db.run(`DELETE FROM receipt_items WHERE receipt_id = ?`, [id], function(errDel) { if (errDel) return reject(errDel); resolve(); });
            });
            await new Promise((resolve, reject) => {
              db.run(`DELETE FROM receipts WHERE id = ?`, [id], function(errDel2) { if (errDel2) return reject(errDel2); resolve(); });
            });
            try {
              await reverseReceiptJournal(db, id);
            } catch (je) {
              console.error('Receipt reversal journal failed:', je);
              // Continue commit even if accounting fails, but return error
              db.run('COMMIT');
              return res.status(500).json({ error: 'Receipt deleted but accounting reversal failed' });
            }
            db.run('COMMIT');
            res.json({ message: 'Receipt deleted, inventory/PO updated, accounting reversal created' });
          } catch (e) {
            logger.error('Error deleting posted receipt:', e);
            db.run('ROLLBACK');
            res.status(500).json({ error: 'Failed to delete posted receipt' });
          }
        }
      );
    } else {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        db.run(`DELETE FROM receipt_items WHERE receipt_id = ?`, [id], function(err1) {
          if (err1) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to delete receipt items' });
          }
          db.run(`DELETE FROM receipts WHERE id = ?`, [id], function(err2) {
            if (err2) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Failed to delete receipt' });
            }
            db.run('COMMIT');
            res.json({ message: 'Receipt deleted successfully' });
            db.close();
          });
        });
      });
    }
  });
});

module.exports = router;
// Saved email templates
router.get('/email-templates', auditMiddleware('purchase_orders', 'read'), async (req, res) => {
  try {
    const tplPath = path.join(__dirname, '..', 'templates', 'email_templates.json');
    let templates = [];
    try {
      const raw = fs.readFileSync(tplPath, 'utf-8');
      templates = JSON.parse(raw);
    } catch (e) {
      templates = [
        {
          id: 'default',
          name: 'Standard PO Email',
          subject: 'Purchase Order {{po.number}}',
          html: '<p>Dear {{supplier.name}},</p><p>Please find Purchase Order <strong>{{po.number}}</strong>.</p><p>Regards,<br/>{{company.name}}</p>'
        }
      ];
    }
    res.json({ templates });
  } catch (error) {
    logger.warn('Failed to load email templates:', error);
    res.status(500).json({ error: 'Failed to load email templates' });
  }
});

// Get PO detail with items
router.get('/orders/:id', auditMiddleware('purchase_orders', 'read'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get(`SELECT po.*, s.name as supplier_name, s.email as supplier_email FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id WHERE po.id = ?`, [id], (err, po) => {
    if (err) return res.status(500).json({ error: 'Failed to fetch PO' });
    if (!po) return res.status(404).json({ error: 'PO not found' });
    db.all(
      `SELECT poi.*, m.name as material_name
       FROM purchase_order_items poi
       LEFT JOIN materials m ON poi.material_id = m.id
       WHERE poi.purchase_order_id = ?
       ORDER BY poi.id ASC`,
      [id],
      (err2, items) => {
        if (err2) return res.status(500).json({ error: 'Failed to fetch PO items' });
        res.json({ ...po, items: items || [] });
        db.close();
      }
    );
  });
});
