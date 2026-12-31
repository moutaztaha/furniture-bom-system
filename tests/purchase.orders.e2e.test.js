const request = require('supertest');
const { PORT } = require('../config');
const { getDatabase } = require('../database/init');

// Server started once in globalSetup

const base = `http://localhost:${PORT}`;

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await request(base).get('/api/health');
      if (res.status === 200) return;
    } catch (_) {}
    await wait(300);
  }
  throw new Error('Server did not become healthy in time');
}

function insertMaterial(name, cost = 2.5, unit = 'pcs') {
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

async function createSupplier(name) {
  const res = await request(base).post('/api/suppliers').send({ name, email: 'auto@test.local' });
  if (![200, 201].includes(res.status)) {
    throw new Error(`Failed to create supplier: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.id;
}

async function getPOItems(poId) {
  const res = await request(base).get(`/api/purchase/orders/${poId}`);
  if (res.status !== 200) throw new Error(`Failed to fetch PO ${poId}: ${res.status}`);
  return res.body.items || [];
}

function getPRItems(prId) {
  return new Promise(async (resolve, reject) => {
    const db = await getDatabase();
    db.all(
      `SELECT id, requested_qty, supplier_id FROM purchase_request_items WHERE purchase_request_id = ? ORDER BY id ASC`,
      [prId],
      (err, rows) => {
        db.close();
        if (err) return reject(err);
        resolve(rows || []);
      }
    );
  });
}

describe('Purchase Orders', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('Create PO: validation errors then success and read back', async () => {
    const supplierId = await createSupplier(`Auto Supplier ${Date.now()}`);
    const materialId = await insertMaterial(`PO Test Material ${Date.now()}`);

    // Missing supplier_id
    const invalidNoSupplier = await request(base)
      .post('/api/purchase/orders')
      .send({ items: [{ material_id: materialId, ordered_qty: 5 }] });
    expect(invalidNoSupplier.status).toBe(400);
    expect(String(invalidNoSupplier.body.error || '')).toContain('Invalid payload');

    // Negative qty
    const invalidQty = await request(base)
      .post('/api/purchase/orders')
      .send({ supplier_id: supplierId, items: [{ material_id: materialId, ordered_qty: -2 }] });
    expect(invalidQty.status).toBe(400);
    expect(String(invalidQty.body.error || '')).toContain('Invalid payload');

    // Valid creation
    const createRes = await request(base)
      .post('/api/purchase/orders')
      .send({
        supplier_id: supplierId,
        notes: 'Automated PO',
        items: [{ material_id: materialId, ordered_qty: 4, price: 1.5, unit: 'pcs', currency: 'USD', remarks: 'Test line' }],
      });
    expect(createRes.status).toBe(201);
    const poId = createRes.body.id;
    expect(poId).toBeTruthy();
    expect(createRes.body.po_number || createRes.body.po_no).toBeTruthy();

    // Read back with items
    const getRes = await request(base).get(`/api/purchase/orders/${poId}`);
    expect(getRes.status).toBe(200);
    expect(Array.isArray(getRes.body.items)).toBe(true);
    expect(getRes.body.items.length).toBe(1);
    const item = getRes.body.items[0];
    expect(item.material_id).toBe(materialId);
    expect(Number(item.ordered_qty)).toBe(4);
  });

  test('Generate PO from PR with supplier override', async () => {
    // Arrange: supplier, material, PR
    const supplierId = await createSupplier(`Auto Supplier ${Date.now()}-PR`);
    const materialId = await insertMaterial(`PR→PO Material ${Date.now()}`);

    // Create PR
    const prCreate = await request(base)
      .post('/api/purchase/requests')
      .send({ items: [{ material_id: materialId, requested_qty: 3 }], notes: 'PR for generation' });
    expect([200, 201]).toContain(prCreate.status);
    const prId = prCreate.body.id || prCreate.body.pr_id || prCreate.body?.request?.id;
    expect(prId).toBeTruthy();

    // Submit and approve approved_qty=2
    const submitRes = await request(base).post(`/api/purchase/requests/${prId}/submit`).send({});
    expect(submitRes.status).toBe(200);
    const oneItem = await new Promise(async (resolve, reject) => {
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
    const approveRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals: [{ item_id: oneItem.id, approved_qty: 2 }] });
    expect(approveRes.status).toBe(200);

    // Generate PO from PR with supplier override
    const genRes = await request(base)
      .post(`/api/purchase/orders/generate-from-pr/${prId}`)
      .send({ supplier_id: supplierId });
    expect(genRes.status).toBe(200);
    expect(Array.isArray(genRes.body.created_pos)).toBe(true);
    expect(genRes.body.created_pos.length).toBe(1);
    const created = genRes.body.created_pos[0];
    expect(created.item_count).toBeGreaterThan(0);

    // Validate PO items reflect approved quantities
    const items = await getPOItems(created.id);
    expect(items.length).toBe(created.item_count);
    const totalOrdered = items.reduce((sum, it) => sum + Number(it.ordered_qty || 0), 0);
    expect(totalOrdered).toBe(2);
  });

  test('Generate POs from PR grouped by item suppliers (no override)', async () => {
    const supplierA = await createSupplier(`Auto Supplier A ${Date.now()}`);
    const supplierB = await createSupplier(`Auto Supplier B ${Date.now()}`);
    const materialA = await insertMaterial(`PR Group Material A ${Date.now()}`);
    const materialB = await insertMaterial(`PR Group Material B ${Date.now()}`);

    // Create PR with two items pointing to different suppliers
    const prCreate = await request(base)
      .post('/api/purchase/requests')
      .send({
        items: [
          { material_id: materialA, requested_qty: 2, supplier_id: supplierA },
          { material_id: materialB, requested_qty: 3, supplier_id: supplierB },
        ],
        notes: 'PR for grouped generation',
      });
    expect([200, 201]).toContain(prCreate.status);
    const prId = prCreate.body.id || prCreate.body.pr_id || prCreate.body?.request?.id;
    expect(prId).toBeTruthy();

    // Submit and approve one unit each
    const submitRes = await request(base).post(`/api/purchase/requests/${prId}/submit`).send({});
    expect(submitRes.status).toBe(200);
    const items = await getPRItems(prId);
    expect(items.length).toBe(2);
    const approvals = items.map((it) => ({ item_id: it.id, approved_qty: 1 }));
    const approveRes = await request(base)
      .post(`/api/purchase/requests/${prId}/approve`)
      .send({ approvals });
    expect(approveRes.status).toBe(200);

    // Generate POs without supplier override → two POs
    const genRes = await request(base).post(`/api/purchase/orders/generate-from-pr/${prId}`).send({});
    expect(genRes.status).toBe(200);
    expect(Array.isArray(genRes.body.created_pos)).toBe(true);
    expect(genRes.body.created_pos.length).toBe(2);
    const created = genRes.body.created_pos;
    const suppliersCreated = created.map((c) => Number(c.supplier_id)).sort();
    expect(suppliersCreated).toEqual([Number(supplierA), Number(supplierB)].sort());
    for (const po of created) {
      const poItems = await getPOItems(po.id);
      expect(poItems.length).toBe(1);
      const totalOrdered = poItems.reduce((sum, it) => sum + Number(it.ordered_qty || 0), 0);
      expect(totalOrdered).toBe(1);
    }
  });
});