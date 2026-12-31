const request = require('supertest');
const { PORT } = require('../config');
const { getDatabase } = require('../database/init');

// Server started once in globalSetup

const base = `http://localhost:${PORT}`;

async function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { if ((await request(base).get('/api/health')).status === 200) return; } catch (_) {}
    await wait(300);
  }
  throw new Error('Server did not become healthy in time');
}

function insertMaterial(name, cost = 3.1, unit = 'pcs') {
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

async function createPO(supplierId, materialId, qty) {
  const res = await request(base)
    .post('/api/purchase/orders')
    .send({ supplier_id: supplierId, items: [{ material_id: materialId, ordered_qty: qty, price: 2.2, unit: 'pcs', currency: 'USD' }] });
  if (res.status !== 201) throw new Error(`PO create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function getPO(poId) {
  const res = await request(base).get(`/api/purchase/orders/${poId}`);
  if (res.status !== 200) throw new Error(`Failed to fetch PO ${poId}`);
  return res.body;
}

describe('Receipts create and post', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('Create receipt: invalid then valid; Post overshoot then success', async () => {
    const supplierId = await createSupplier(`Auto Supplier ${Date.now()}-RCPT`);
    const materialId = await insertMaterial(`Receipt Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 5);
    const po = await getPO(poId);
    expect(Array.isArray(po.items)).toBe(true);
    const poItem = po.items[0];
    expect(poItem.material_id).toBe(materialId);

    // Invalid receipt payload
    const invalidRes = await request(base).post('/api/purchase/receipts').send({ po_id: poId, items: [] });
    expect(invalidRes.status).toBe(400);
    expect(String(invalidRes.body.error || '')).toContain('Invalid receipt payload');

    // Valid receipt creation (partial)
    const createReceipt1 = await request(base)
      .post('/api/purchase/receipts')
      .send({
        po_id: poId,
        items: [{ po_item_id: poItem.id, material_id: materialId, received_qty: 3 }],
        notes: 'First receipt',
      });
    expect(createReceipt1.status).toBe(201);
    const receipt1Id = createReceipt1.body.id;
    expect(receipt1Id).toBeTruthy();

    // Post first receipt
    const post1 = await request(base).post(`/api/purchase/receipts/${receipt1Id}/post`).send({});
    expect(post1.status).toBe(200);
    expect(String(post1.body.message || '')).toContain('Receipt posted');

    // Validate PO item received_qty updated
    const poAfter1 = await getPO(poId);
    const itemAfter1 = poAfter1.items.find((it) => it.id === poItem.id);
    expect(Number(itemAfter1.received_qty)).toBe(3);
    expect(String(itemAfter1.item_status).toUpperCase()).toBe('PARTLY_RECEIVED');

    // Second receipt with overshoot
    const createReceipt2 = await request(base)
      .post('/api/purchase/receipts')
      .send({
        po_id: poId,
        items: [{ po_item_id: poItem.id, material_id: materialId, received_qty: 3 }],
        notes: 'Second receipt overshoot',
      });
    expect(createReceipt2.status).toBe(201);
    const receipt2Id = createReceipt2.body.id;
    const post2 = await request(base).post(`/api/purchase/receipts/${receipt2Id}/post`).send({});
    expect(post2.status).toBe(400);
    expect(String(post2.body.error || '')).toContain('Invalid receipt post quantities');
    const detailsStr = JSON.stringify(post2.body.details || []);
    expect(detailsStr).toContain('exceeds remaining');

    // Third receipt with exact remaining
    const createReceipt3 = await request(base)
      .post('/api/purchase/receipts')
      .send({
        po_id: poId,
        items: [{ po_item_id: poItem.id, material_id: materialId, received_qty: 2 }],
        notes: 'Second receipt exact',
      });
    expect(createReceipt3.status).toBe(201);
    const receipt3Id = createReceipt3.body.id;
    const post3 = await request(base).post(`/api/purchase/receipts/${receipt3Id}/post`).send({});
    expect(post3.status).toBe(200);

    // Validate final PO item status
    const poAfter3 = await getPO(poId);
    const itemAfter3 = poAfter3.items.find((it) => it.id === poItem.id);
    expect(Number(itemAfter3.received_qty)).toBe(5);
    expect(String(itemAfter3.item_status).toUpperCase()).toBe('RECEIVED');
  });
});