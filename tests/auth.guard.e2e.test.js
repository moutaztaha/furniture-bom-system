const request = require('supertest');
const jwt = require('jsonwebtoken');
const { PORT } = require('../config');
const { getDatabase } = require('../database/init');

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

function insertMaterial(name, cost = 1.0, unit = 'pcs') {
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
  const res = await request(base).post('/api/suppliers').send({ name, email: 'auth@test.local' });
  if (![200, 201].includes(res.status)) {
    throw new Error(`Failed to create supplier: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.id;
}

async function createPO(supplierId, materialId, qty) {
  const res = await request(base)
    .post('/api/purchase/orders')
    .send({ supplier_id: supplierId, items: [{ material_id: materialId, ordered_qty: qty, price: 2.25, unit: 'pcs', currency: 'USD' }], notes: 'initial' });
  if (res.status !== 201) throw new Error(`PO create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

describe('Auth guard on protected routes', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('PATCH /api/purchase/orders/:id without token returns 401', async () => {
    const supplierId = await createSupplier(`Auth Supplier ${Date.now()}`);
    const materialId = await insertMaterial(`Auth Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 1);

    const res = await request(base)
      .patch(`/api/purchase/orders/${poId}`)
      .send({ notes: 'unauthorized edit attempt' });
    expect(res.status).toBe(401);
    expect(String(res.body.error || '')).toMatch(/access token required/i);
  });

  test('PATCH /api/purchase/orders/:id with valid JWT updates notes', async () => {
    const supplierId = await createSupplier(`Auth Supplier ${Date.now()}-OK`);
    const materialId = await insertMaterial(`Auth Material ${Date.now()}-OK`);
    const poId = await createPO(supplierId, materialId, 2);

    // Use the same secret as authenticateToken in routes/auth.js
    const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';
    const token = jwt.sign({ id: 999, username: 'testuser', email: 'test@example.com', role: 'admin', fullName: 'Test User' }, JWT_SECRET, { expiresIn: '24h' });

    const res = await request(base)
      .patch(`/api/purchase/orders/${poId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ notes: 'authorized edit by test' });
    expect(res.status).toBe(200);
    expect(String(res.body.notes || '')).toBe('authorized edit by test');
  });
});