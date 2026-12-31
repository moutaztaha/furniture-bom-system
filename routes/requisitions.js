const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { authenticateToken, checkPermission } = require('./auth');
const { logger } = require('../utils/logger');
const { sendEmail } = require('../utils/email');
const { invalidateInventoryCache } = require('../middleware/cache');
const { postRequisitionIssueJournal, reverseRequisitionJournal } = require('../utils/accounting');
const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable').default || require('jspdf-autotable');

function generateRequisitionNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const t = String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
  return `REQ-${y}${m}${d}-${t}`;
}

async function recordMovement(db, materialId, type, qty, referenceId, referenceType, notes = '') {
  return new Promise((resolve, reject) => {
    // Transaction is managed by the caller (e.g., issue route)
    db.run(
      `INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_id, reference_type, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [materialId, type, Math.abs(Number(qty)), referenceId, referenceType, notes],
      function(err) {
        if (err) return reject(err);
        const movementId = this.lastID;
        const stockChange = type === 'IN' ? Math.abs(Number(qty)) : -Math.abs(Number(qty));

        // Ensure an inventory record exists; create if missing, then update stock
        db.get('SELECT id FROM inventory WHERE material_id = ?', [materialId], function(getErr, row) {
          if (getErr) return reject(getErr);

          const applyUpdate = () => {
            db.run(
              `UPDATE inventory SET current_stock = current_stock + ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
              [stockChange, materialId],
              function(upErr) {
                if (upErr) return reject(upErr);
                try { invalidateInventoryCache(); } catch (e) { /* no-op */ }
                resolve(movementId);
              }
            );
          };

          if (row) {
            // Inventory exists, just update
            applyUpdate();
          } else {
            // Create minimal inventory record (defaults) before applying stock change
            db.run(
              `INSERT INTO inventory (material_id, current_stock, minimum_stock, reorder_point, maximum_stock, location, created_at, updated_at)
               VALUES (?, 0, 0, 0, 0, '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
              [materialId],
              function(insErr) {
                if (insErr) return reject(insErr);
                applyUpdate();
              }
            );
          }
        });
      }
    );
  });
}

// List requisitions with basic info
router.get('/', auditMiddleware('requisitions', 'read'), async (req, res) => {
  const db = await getDatabase();
  const query = `
    SELECT r.*, 
           COALESCE(SUM(ri.requested_qty), 0) as total_requested,
           COALESCE(SUM(ri.approved_qty), 0) as total_approved,
           COALESCE(SUM(ri.issued_qty), 0) as total_issued
    FROM requisitions r
    LEFT JOIN requisition_items ri ON r.id = ri.requisition_id
    GROUP BY r.id
    ORDER BY r.created_at DESC`;
  db.all(query, [], (err, rows) => {
    if (err) {
      logger.error('Error listing requisitions:', err);
      res.status(500).json({ error: 'Failed to list requisitions' });
      db.close();
      return;
    }
    res.json(rows);
    db.close();
  });
});

// Get single requisition with items
router.get('/:id', auditMiddleware('requisitions', 'read'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get('SELECT * FROM requisitions WHERE id = ?', [id], (err, requisition) => {
    if (err) {
      logger.error('Error fetching requisition:', err);
      db.close();
      return res.status(500).json({ error: 'Failed to fetch requisition' });
    }
    if (!requisition) {
      db.close();
      return res.status(404).json({ error: 'Requisition not found' });
    }
    db.all(
      `SELECT ri.*, m.name as material_name FROM requisition_items ri
       LEFT JOIN materials m ON ri.material_id = m.id
       WHERE ri.requisition_id = ?`,
      [id],
      (err2, items) => {
        db.close();
        if (err2) return res.status(500).json({ error: 'Failed to fetch items' });
        res.json({ requisition, items });
      }
    );
  });
});

// Create requisition with items
router.post('/', authenticateToken, checkPermission('requisitions', 'create'), auditMiddleware('requisitions', 'create'), async (req, res) => {
  const db = await getDatabase();
  const { requester_id, department, notes, items = [] } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one item is required' });
  }

  const requestNo = generateRequisitionNumber();
  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    db.run(
      `INSERT INTO requisitions (request_no, requester_id, department, status, notes)
       VALUES (?, ?, ?, 'DRAFT', ?)`,
      [requestNo, requester_id || null, department || '', notes || ''],
      function(err) {
        if (err) {
          db.run('ROLLBACK');
          logger.error('Error creating requisition:', err);
          return res.status(500).json({ error: 'Failed to create requisition' });
        }
        const requisitionId = this.lastID;

        const stmt = db.prepare(
          `INSERT INTO requisition_items (requisition_id, material_id, requested_qty, unit, remarks)
           VALUES (?, ?, ?, ?, ?)`
        );
        for (const item of items) {
          if (item.material_id == null || !Number.isFinite(Number(item.requested_qty)) || Number(item.requested_qty) <= 0) {
            db.run('ROLLBACK');
            return res.status(400).json({ error: 'Invalid item: material_id and positive requested_qty are required' });
          }
          stmt.run(
            [requisitionId, item.material_id, Math.abs(Number(item.requested_qty)), item.unit || null, item.remarks || ''],
            (err2) => {
              if (err2) {
                db.run('ROLLBACK');
                logger.error('Error inserting requisition item:', err2);
                return res.status(500).json({ error: 'Failed to insert requisition item' });
              }
            }
          );
        }
        stmt.finalize((finalizeErr) => {
          if (finalizeErr) {
            db.run('ROLLBACK');
            logger.error('Finalize error:', finalizeErr);
            return res.status(500).json({ error: 'Failed to finalize items' });
          }
          db.run('COMMIT');
          res.status(201).json({ id: requisitionId, request_no: requestNo });
        });
      }
    );
  });
});

// Edit requisition (DRAFT only)
router.patch('/:id', auditMiddleware('requisitions', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { department, notes, requester_id, items } = req.body;

  db.get('SELECT * FROM requisitions WHERE id = ?', [id], (err, reqRow) => {
    if (err) return res.status(500).json({ error: 'Failed to fetch requisition' });
    if (!reqRow) return res.status(404).json({ error: 'Requisition not found' });
    // Editing allowed for all statuses

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      db.run(
        `UPDATE requisitions SET department = COALESCE(?, department), notes = COALESCE(?, notes), requester_id = COALESCE(?, requester_id), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [department || null, notes || null, requester_id || null, id],
        function(upErr) {
          if (upErr) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to update requisition' });
          }

          const replaceItems = Array.isArray(items);
          if (!replaceItems) {
            db.run('COMMIT');
            return res.json({ message: 'Requisition updated', id });
          }

          // Replace items if provided
          db.run(`DELETE FROM requisition_items WHERE requisition_id = ?`, [id], function(delErr) {
            if (delErr) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Failed to clear existing items' });
            }
            const stmt = db.prepare(
              `INSERT INTO requisition_items (requisition_id, material_id, requested_qty, unit, remarks)
               VALUES (?, ?, ?, ?, ?)`
            );
            for (const item of items) {
              if (item.material_id == null || !Number.isFinite(Number(item.requested_qty)) || Number(item.requested_qty) <= 0) {
                db.run('ROLLBACK');
                return res.status(400).json({ error: 'Invalid item: material_id and positive requested_qty are required' });
              }
              stmt.run([id, item.material_id, Math.abs(Number(item.requested_qty)), item.unit || null, item.remarks || '']);
            }
            stmt.finalize((finErr) => {
              if (finErr) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Failed to finalize new items' });
              }
              db.run('COMMIT');
              res.json({ message: 'Requisition updated', id });
            });
          });
        }
      );
    });
  });
});

// Submit requisition
router.post('/:id/submit', authenticateToken, checkPermission('requisitions', 'update'), auditMiddleware('requisitions', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.run(
    `UPDATE requisitions SET status = 'SUBMITTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [id],
    async function(err) {
      if (err) {
        logger.error('Error submitting requisition:', err);
        return res.status(500).json({ error: 'Failed to submit requisition' });
      }
      if (this.changes === 0) return res.status(404).json({ error: 'Requisition not found' });
      try {
        const to = process.env.NOTIFY_REQUISITION_APPROVER_EMAIL;
        if (to) {
          await sendEmail(to, `Requisition Submitted #${id}`, `<p>Requisition #${id} has been submitted.</p>`);
        }
      } catch (e) {
        logger.warn('Submit requisition email failed:', e);
      }
      res.json({ message: 'Requisition submitted', id });
    }
  );
});

// Approve requisition (partial supported)
router.post('/:id/approve', authenticateToken, checkPermission('requisitions', 'update'), auditMiddleware('requisitions', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { approvals = [], approved_by } = req.body;

  if (!Array.isArray(approvals) || approvals.length === 0) {
    return res.status(400).json({ error: 'Approvals array is required' });
  }

  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    const updateItem = db.prepare(
      `UPDATE requisition_items SET approved_qty = ?, item_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND requisition_id = ?`
    );

    for (const a of approvals) {
      const qty = Math.max(0, Number(a.approved_qty || 0));
      const status = qty > 0 ? 'APPROVED' : 'PENDING';
      updateItem.run([qty, status, a.item_id, id]);
    }

    updateItem.finalize(async (err) => {
      if (err) {
        db.run('ROLLBACK');
        logger.error('Error approving items:', err);
        return res.status(500).json({ error: 'Failed to approve items' });
      }
      // Determine requisition status
      db.get(
        `SELECT SUM(requested_qty) as rq, SUM(approved_qty) as aq FROM requisition_items WHERE requisition_id = ?`,
        [id],
        (err2, totals) => {
          if (err2) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to compute approval totals' });
          }
          const status = totals.aq >= totals.rq ? 'APPROVED' : 'PARTLY_APPROVED';
          db.run(
            `UPDATE requisitions SET status = ?, approved_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [status, approved_by || null, id],
            async function(err3) {
              if (err3) {
                db.run('ROLLBACK');
                return res.status(500).json({ error: 'Failed to update requisition status' });
              }
              try {
                const to = process.env.NOTIFY_STORES_EMAIL || process.env.NOTIFY_INVENTORY_EMAIL;
                if (to) {
                  await sendEmail(to, `Requisition Approved #${id}`, `<p>Requisition #${id} has been ${status}.</p>`);
                }
              } catch (e) {
                logger.warn('Approve requisition email failed:', e);
              }
              db.run('COMMIT');
              res.json({ message: 'Requisition approved', id, status });
            }
          );
        }
      );
    });
  });
});

// Delete requisition (DRAFT only)
router.delete('/:id', authenticateToken, checkPermission('requisitions', 'delete'), auditMiddleware('requisitions', 'delete'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get('SELECT status FROM requisitions WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Failed to fetch requisition' });
    if (!row) return res.status(404).json({ error: 'Requisition not found' });
    // Deletion allowed for all statuses

    db.serialize(() => {
      db.run('BEGIN TRANSACTION');

      // Before deletion, reverse any issued quantities back into inventory
      db.all('SELECT material_id, issued_qty FROM requisition_items WHERE requisition_id = ?', [id], async (listErr, items) => {
        if (listErr) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Failed to fetch requisition items for reversal' });
        }

        try {
          for (const it of items || []) {
            const issued = Math.max(0, Number(it.issued_qty || 0));
            if (issued > 0) {
              // Record an IN movement to restore stock
              await recordMovement(db, it.material_id, 'IN', issued, id, 'REQUISITION', 'Reversal due to requisition deletion');
            }
          }
          // Post accounting reversal journal for issued quantities
          await reverseRequisitionJournal(db, id);
        } catch (mvErr) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: 'Failed to reverse stock movements' });
        }

        // Proceed with deletion of items and requisition
        db.run('DELETE FROM requisition_items WHERE requisition_id = ?', [id], function(err2) {
          if (err2) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to delete requisition items' });
          }
          db.run('DELETE FROM requisitions WHERE id = ?', [id], function(err3) {
            if (err3) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Failed to delete requisition' });
            }
            db.run('COMMIT');
            res.json({ message: 'Requisition deleted and inventory restored', id });
          });
        });
      });
    });
  });
});

// Issue requisition (partial supported) – performs inventory OUT
router.post('/:id/issue', authenticateToken, checkPermission('requisitions', 'update'), auditMiddleware('requisitions', 'update'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  const { issues = [], issued_by, notes = '' } = req.body;

  if (!Array.isArray(issues) || issues.length === 0) {
    return res.status(400).json({ error: 'Issues array is required' });
  }

  db.serialize(() => {
    db.run('BEGIN TRANSACTION');
    const getItemSQL = `SELECT id, material_id, approved_qty, issued_qty FROM requisition_items WHERE id = ? AND requisition_id = ?`;
    const updateItemSQL = `UPDATE requisition_items SET issued_qty = ?, item_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const journalMovements = [];

    const processNext = (index) => {
      if (index >= issues.length) {
        // Update requisition overall status
        db.get(
          `SELECT SUM(approved_qty) as aq, SUM(issued_qty) as iq FROM requisition_items WHERE requisition_id = ?`,
          [id],
          (err2, totals) => {
            if (err2) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: 'Failed to compute issuing totals' });
            }
            const status = totals.iq >= totals.aq && totals.aq > 0 ? 'ISSUED' : 'PARTLY_ISSUED';
            db.run(
              `UPDATE requisitions SET status = ?, issued_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [status, issued_by || null, id],
              async function(err3) {
                if (err3) {
                  db.run('ROLLBACK');
                  return res.status(500).json({ error: 'Failed to update requisition status' });
                }
                // Post accounting journal for OUT movements before committing
                try {
                  await postRequisitionIssueJournal(db, id, journalMovements);
                } catch (jErr) {
                  db.run('ROLLBACK');
                  logger.error('Issue journal error:', jErr);
                  return res.status(500).json({ error: 'Failed to post issue journal' });
                }
                db.run('COMMIT');
                try {
                  const to = process.env.NOTIFY_REQUESTER_EMAIL;
                  if (to) {
                    await sendEmail(to, `Requisition Issued #${id}`, `<p>Requisition #${id} has been updated to ${status}.</p>`);
                  }
                } catch (e) {
                  logger.warn('Issue requisition email failed:', e);
                }
                res.json({ message: 'Requisition issued', id, status });
              }
            );
          }
        );
        return;
      }

      const issue = issues[index];
      const issueQty = Math.max(0, Number(issue.issue_qty || 0));
      if (issueQty <= 0) {
        return processNext(index + 1);
      }

      db.get(getItemSQL, [issue.item_id, id], async (err, row) => {
        if (err || !row) {
          db.run('ROLLBACK');
          return res.status(404).json({ error: 'Requisition item not found' });
        }
        const maxIssuable = Math.max(0, Number(row.approved_qty) - Math.max(0, Number(row.issued_qty)));
        const finalQty = Math.min(issueQty, maxIssuable);

        if (finalQty > 0) {
          try {
            await recordMovement(db, row.material_id, 'OUT', finalQty, id, 'REQUISITION', notes);
            journalMovements.push({ material_id: row.material_id, qty: finalQty });
          } catch (mvErr) {
            db.run('ROLLBACK');
            logger.error('Movement error:', mvErr);
            return res.status(500).json({ error: 'Failed to record stock movement' });
          }
        }

        const newIssued = Math.max(0, Number(row.issued_qty)) + finalQty;
        const itemStatus = newIssued >= Number(row.approved_qty) ? 'ISSUED' : 'PARTLY_ISSUED';
        db.run(updateItemSQL, [newIssued, itemStatus, row.id], (upErr) => {
          if (upErr) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: 'Failed to update item issuing' });
          }
          processNext(index + 1);
        });
      });
    };

    processNext(0);
  });
});

// Export issue slip as PDF for signatures
router.get('/:id/export/issue-pdf', auditMiddleware('requisitions', 'read'), async (req, res) => {
  const db = await getDatabase();
  const id = req.params.id;
  db.get('SELECT * FROM requisitions WHERE id = ?', [id], (err, requisition) => {
    if (err) {
      logger.error('Error fetching requisition for PDF:', err);
      db.close();
      return res.status(500).json({ error: 'Failed to fetch requisition' });
    }
    if (!requisition) {
      db.close();
      return res.status(404).json({ error: 'Requisition not found' });
    }
    db.all(
      `SELECT ri.*, m.name as material_name, COALESCE(ri.unit, m.consumption_unit) as unit
       FROM requisition_items ri
       LEFT JOIN materials m ON ri.material_id = m.id
       WHERE ri.requisition_id = ?
       ORDER BY ri.id ASC`,
      [id],
      (err2, items) => {
        db.close();
        if (err2) {
          logger.error('Error fetching requisition items for PDF:', err2);
          return res.status(500).json({ error: 'Failed to fetch requisition items' });
        }

        try {
          const doc = new jsPDF();
          const company = process.env.COMPANY_NAME || 'BOM System';
          doc.setFontSize(16);
          doc.text('Material Issue Slip', 20, 20);
          doc.setFontSize(11);
          const createdDate = requisition.created_at ? new Date(requisition.created_at).toLocaleString() : new Date().toLocaleString();
          const metaLeft = [
            `Requisition No: ${requisition.request_no || requisition.id}`,
            `Department: ${requisition.department || ''}`,
            `Status: ${requisition.status || ''}`,
          ];
          const metaRight = [
            `Created: ${createdDate}`,
            `Approved By: ${requisition.approved_by || ''}`,
            `Issued By: ${requisition.issued_by || ''}`,
          ];
          let yL = 28; metaLeft.forEach(line => { doc.text(String(line), 20, yL); yL += 6; });
          let yR = 28; metaRight.forEach(line => { doc.text(String(line), 120, yR); yR += 6; });

          const head = [['Material', 'Requested', 'Approved', 'Issued', 'Unit', 'Remarks']];
          const body = (items || []).map(it => [
            it.material_name || String(it.material_id || ''),
            String(it.requested_qty ?? ''),
            String(it.approved_qty ?? ''),
            String(it.issued_qty ?? ''),
            String(it.unit || ''),
            String(it.remarks || ''),
          ]);
          autoTable(doc, {
            startY: Math.max(yL, yR) + 8,
            head,
            body,
            styles: { fontSize: 10 },
            headStyles: { fillColor: [240, 240, 240] },
          });

          // Notes
          const tableFinalY = (doc.lastAutoTable && doc.lastAutoTable.finalY) || (Math.max(yL, yR) + 8);
          const yNotes = tableFinalY + 10;
          if (requisition.notes) {
            doc.setFontSize(11);
            doc.text('Notes:', 20, yNotes);
            const split = doc.splitTextToSize(String(requisition.notes), 170);
            doc.text(split, 20, yNotes + 6);
          }

          // Signature area
          const ySig = (requisition.notes ? tableFinalY + 26 : tableFinalY + 10);
          doc.setFontSize(12);
          doc.text('Signatures', 20, ySig);
          doc.setFontSize(10);
          doc.text('Issued By:', 20, ySig + 10);
          doc.line(45, ySig + 10, 100, ySig + 10);
          doc.text('Received By:', 20, ySig + 20);
          doc.line(50, ySig + 20, 100, ySig + 20);
          doc.text('Date:', 120, ySig + 10);
          doc.line(135, ySig + 10, 190, ySig + 10);
          doc.text('Signature:', 120, ySig + 20);
          doc.line(140, ySig + 20, 190, ySig + 20);

          // Footer
          const pageCount = doc.internal.getNumberOfPages();
          for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(9);
            doc.text(`Page ${i} of ${pageCount}`, 200, 290, { align: 'right' });
            doc.text(`${company} — ${new Date().toLocaleDateString()}`, 20, 290);
          }

          const pdfBuf = Buffer.from(doc.output('arraybuffer'));
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `inline; filename="requisition_issue_${requisition.request_no || id}.pdf"`);
          res.send(pdfBuf);
        } catch (e) {
          logger.error('Failed generating requisition issue PDF:', e);
          res.status(500).json({ error: 'Failed to generate PDF' });
        }
      }
    );
  });
});

module.exports = router;
