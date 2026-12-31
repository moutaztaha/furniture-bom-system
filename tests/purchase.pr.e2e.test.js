const request = require('supertest');
const { PORT } = require('../config');
const { getDatabase } = require('../database/init');

// Server is started in Jest globalSetup; no per-file require to avoid port conflicts

const base = `http://localhost:${PORT}`;

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  // ping health until server responds
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await request(base).get('/api/health');
      if (res.status === 200) return;
    } catch (_) {}
    await wait(300);
  }
  throw new Error('Server did not become healthy in time');
}

function insertMaterial(name, cost = 1.23, unit = 'pcs') {
  return new Promise(async (resolve, reject) => {
    const db = await getDatabase();
    db.run(
      `INSERT INTO materials (name, current_cost, consumption_unit) VALUES (?,?,?)`,
      [name, cost, unit],
      function (err) {
        db.close();
        if (err) return reject(err);
        resolve(this.lastID);
      }
    );
  });
}

function getOnePRItem(prId) {
  return new Promise(async (resolve, reject) => {
    const db = await getDatabase();
    db.get(
      `SELECT id, requested_qty FROM purchase_request_items WHERE purchase_request_id = ? ORDER BY id LIMIT 1`,
      [prId],
      (err, row) => {
        db.close();
        if (err) return reject(err);
        resolve(row);
      }
    );
  });
}

describe('Purchase Request submit/approve flow', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('Submit only allowed from DRAFT; approve only when SUBMITTED', async () => {
    const matName = `AutoTest Material ${Date.now()}`;
    const materialId = await insertMaterial(matName);

    // Create DRAFT PR
    const createRes = await request(base)
      .post('/api/purchase/requests')
      .send({
        requester_id: 1,
        items: [{ material_id: materialId, requested_qty: 5 }],
        notes: 'Automated test PR',
      });
    expect([200, 201]).toContain(createRes.status);
    const prId = createRes.body.id || createRes.body.pr_id || createRes.body?.request?.id;
    expect(prId).toBeTruthy();

    // Approving while DRAFT should be forbidden
    const itemRow = await getOnePRItem(prId);
    expect(itemRow).toBeTruthy();
    const approveDraftRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals: [{ item_id: itemRow.id, approved_qty: 1 }] });
    expect(approveDraftRes.status).toBe(403);
    expect(String(approveDraftRes.body.error || '')).toContain('Only SUBMITTED PR');

    // Submit DRAFT → SUBMITTED
    const submitRes = await request(base).post(`/api/purchase/requests/${prId}/submit`).send({});
    expect(submitRes.status).toBe(200);

    // Re-submit should be forbidden
    const resubmitRes = await request(base).post(`/api/purchase/requests/${prId}/submit`).send({});
    expect(resubmitRes.status).toBe(403);
  });

  test('Approve validations: wrong item, negative qty, exceeding qty, then valid', async () => {
    const matName = `AutoTest Material ${Date.now() + 1}`;
    const materialId = await insertMaterial(matName);

    // Create PR
    const createRes = await request(base)
      .post('/api/purchase/requests')
      .send({
        items: [{ material_id: materialId, requested_qty: 3 }],
        notes: 'Approval validations test',
      });
    expect([200, 201]).toContain(createRes.status);
    const prId = createRes.body.id || createRes.body.pr_id || createRes.body?.request?.id;
    expect(prId).toBeTruthy();

    const itemRow = await getOnePRItem(prId);
    expect(itemRow).toBeTruthy();
    const itemId = itemRow.id;
    const requestedQty = Number(itemRow.requested_qty || 0);

    // Submit PR to allow approvals
    const submitRes = await request(base).post(`/api/purchase/requests/${prId}/submit`).send({});
    expect(submitRes.status).toBe(200);

    // Approve with non-belonging item
    const wrongItemRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals: [{ item_id: 99999999, approved_qty: 1 }] });
    expect(wrongItemRes.status).toBe(400);
    expect(String(wrongItemRes.body.error || '')).toContain('does not belong to PR');

    // Approve with negative qty
    const negativeRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals: [{ item_id: itemId, approved_qty: -1 }] });
    expect(negativeRes.status).toBe(400);
    expect(String(negativeRes.body.error || '')).toContain('Invalid approved_qty');

    // Approve exceeding requested qty
    const exceedRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals: [{ item_id: itemId, approved_qty: requestedQty + 5 }] });
    expect(exceedRes.status).toBe(400);
    expect(String(exceedRes.body.error || '')).toContain('Approved quantity exceeds requested');

    // Approve valid
    const validRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals: [{ item_id: itemId, approved_qty: requestedQty }] });
    expect(validRes.status).toBe(200);
    expect(['APPROVED', 'PARTLY_APPROVED']).toContain(String(validRes.body.status || '').toUpperCase());

    // Confirm PR status via GET
    const getRes = await request(base).get(`/api/purchase/requests/${prId}`);
    expect(getRes.status).toBe(200);
    const statusUpper = String(getRes.body.status || getRes.body?.request?.status || '').toUpperCase();
    expect(['APPROVED', 'PARTLY_APPROVED']).toContain(statusUpper);
  });

  test('Create validations: missing items and invalid item fields', async () => {
    // Missing items array
    const resMissingItems = await request(base)
      .post('/api/purchase/requests')
      .send({ notes: 'Invalid PR no items' });
    expect(resMissingItems.status).toBe(400);
    const details1 = JSON.stringify(resMissingItems.body.details || []);
    expect(details1).toContain('items must be a non-empty array');

    // Invalid item: missing material_id, negative qty
    const resInvalidItem = await request(base)
      .post('/api/purchase/requests')
      .send({ items: [{ requested_qty: -5 }] });
    expect(resInvalidItem.status).toBe(400);
    const details2 = JSON.stringify(resInvalidItem.body.details || []);
    expect(details2).toContain('material_id must be a positive integer');
    expect(details2).toContain('requested_qty must be a positive number');
  });

  test('Create validations: unknown material and supplier references', async () => {
    const materialId = await insertMaterial(`PR Validation Material ${Date.now()}`);

    // Unknown material
    const unknownMatId = 99999999;
    const resUnknownMat = await request(base)
      .post('/api/purchase/requests')
      .send({ items: [{ material_id: unknownMatId, requested_qty: 2 }] });
    expect(resUnknownMat.status).toBe(400);
    expect(String(resUnknownMat.body.error || '')).toContain('Unknown materials referenced');
    const missingMaterials = JSON.stringify(resUnknownMat.body.missing_material_ids || []);
    expect(missingMaterials).toContain(String(unknownMatId));

    // Unknown supplier with valid material
    const unknownSupplierId = 99999999;
    const resUnknownSupplier = await request(base)
      .post('/api/purchase/requests')
      .send({ items: [{ material_id: materialId, requested_qty: 2, supplier_id: unknownSupplierId }] });
    expect(resUnknownSupplier.status).toBe(400);
    expect(String(resUnknownSupplier.body.error || '')).toContain('Unknown suppliers referenced');
    const missingSuppliers = JSON.stringify(resUnknownSupplier.body.missing_supplier_ids || []);
    expect(missingSuppliers).toContain(String(unknownSupplierId));
  });
});