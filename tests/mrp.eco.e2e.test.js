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

function createTestToken(userId = 1, role = 'admin') {
  return jwt.sign(
    { id: userId, role, permissions: ['mrp:read', 'mrp:run', 'mrp:confirm', 'eco:read', 'eco:update', 'eco:approve'] },
    process.env.JWT_SECRET || 'test-secret',
    { expiresIn: '1h' }
  );
}

async function createTestMaterial(name, cost = 1.0, unit = 'pcs') {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO materials (name, current_cost, consumption_unit) VALUES (?,?,?)`,
      [name, cost, unit],
      function (err) {
        if (err) return reject(err);
        resolve(this.lastID);
      }
    );
  });
}

async function createTestBOM(name, revision = 'A') {
  const res = await request(base)
    .post('/api/boms')
    .set('Authorization', `Bearer ${createTestToken()}`)
    .send({ name, revision, description: 'Test BOM' });
  return res.body.id;
}

async function createTestOrder(materialId, qty = 100) {
  const res = await request(base)
    .post('/api/orders')
    .set('Authorization', `Bearer ${createTestToken()}`)
    .send({
      material_id: materialId,
      qty,
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      customer_info: 'Test Customer'
    });
  return res.body.id;
}

async function createTestSupplier(name) {
  const res = await request(base)
    .post('/api/suppliers')
    .set('Authorization', `Bearer ${createTestToken()}`)
    .send({ name, email: 'supplier@test.local' });
  return res.body.id;
}

async function createLeadTime(materialId, supplierId, leadTime = 14) {
  const db = await getDatabase();
  return new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO lead_times (material_id, supplier_id, lead_time_days) VALUES (?,?,?)`,
      [materialId, supplierId, leadTime],
      function (err) {
        if (err) return reject(err);
        resolve(this.lastID);
      }
    );
  });
}

describe('MRP Flow E2E Tests', () => {
  beforeAll(async () => {
    await waitForServer();
  });

  describe('MRP Run', () => {
    test('should run MRP calculation and create recommendations', async () => {
      // Setup test data
      const materialId = await createTestMaterial('Test Material A', 5.0);
      const supplierId = await createTestSupplier('Test Supplier');
      await createLeadTime(materialId, supplierId, 7);
      await createTestOrder(materialId, 200);

      // Run MRP
      const res = await request(base)
        .post('/api/mrp/run')
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({ horizon_days: 30 });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('created');
      expect(res.body.created).toBeGreaterThan(0);
    });

    test('should require horizon_days parameter', async () => {
      const res = await request(base)
        .post('/api/mrp/run')
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    test('should require mrp:run permission', async () => {
      const res = await request(base)
        .post('/api/mrp/run')
        .set('Authorization', `Bearer ${createTestToken(1, 'user')}`)
        .send({ horizon_days: 30 });

      expect(res.status).toBe(403);
    });
  });

  describe('MRP Recommendations', () => {
    test('should list draft recommendations', async () => {
      const res = await request(base)
        .get('/api/mrp/recommendations')
        .set('Authorization', `Bearer ${createTestToken()}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    test('should filter recommendations by status', async () => {
      const res = await request(base)
        .get('/api/mrp/recommendations?status=draft')
        .set('Authorization', `Bearer ${createTestToken()}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    test('should require mrp:read permission', async () => {
      const res = await request(base)
        .get('/api/mrp/recommendations')
        .set('Authorization', `Bearer ${createTestToken(1, 'user')}`);

      expect(res.status).toBe(403);
    });
  });

  describe('MRP Confirm', () => {
    test('should confirm selected recommendations', async () => {
      // First run MRP to create recommendations
      const materialId = await createTestMaterial('Test Material B', 3.0);
      const supplierId = await createTestSupplier('Supplier B');
      await createLeadTime(materialId, supplierId, 10);
      await createTestOrder(materialId, 150);

      await request(base)
        .post('/api/mrp/run')
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({ horizon_days: 30 });

      // Get recommendations
      const listRes = await request(base)
        .get('/api/mrp/recommendations')
        .set('Authorization', `Bearer ${createTestToken()}`);

      const recommendationIds = listRes.body.slice(0, 2).map(r => r.id);

      // Confirm recommendations
      const confirmRes = await request(base)
        .post('/api/mrp/confirm')
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({ recommendation_ids: recommendationIds.join(',') });

      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body).toHaveProperty('created');
    });

    test('should require recommendation_ids', async () => {
      const res = await request(base)
        .post('/api/mrp/confirm')
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({});

      expect(res.status).toBe(400);
    });

    test('should require mrp:confirm permission', async () => {
      const res = await request(base)
        .post('/api/mrp/confirm')
        .set('Authorization', `Bearer ${createTestToken(1, 'user')}`)
        .send({ recommendation_ids: '1,2' });

      expect(res.status).toBe(403);
    });
  });
});

describe('ECO Flow E2E Tests', () => {
  beforeAll(async () => {
    await waitForServer();
  });

  describe('ECO Propose', () => {
    test('should propose ECO with changes', async () => {
      const bomId = await createTestBOM('Test BOM for ECO', 'A');

      const res = await request(base)
        .post(`/api/boms/${bomId}/eco/propose`)
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({
          bom_id: bomId,
          description: 'Test ECO Description',
          reason: 'Testing ECO workflow',
          changes: [
            {
              material_name: 'New Material',
              qty: 10,
              unit: 'pcs',
              ref_des: 'R1',
              action: 'add'
            }
          ]
        });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
    });

    test('should validate required fields', async () => {
      const bomId = await createTestBOM('Test BOM 2', 'B');

      const res = await request(base)
        .post(`/api/boms/${bomId}/eco/propose`)
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    test('should require eco:update permission', async () => {
      const bomId = await createTestBOM('Test BOM 3', 'C');

      const res = await request(base)
        .post(`/api/boms/${bomId}/eco/propose`)
        .set('Authorization', `Bearer ${createTestToken(1, 'user')}`)
        .send({
          bom_id: bomId,
          description: 'Test',
          reason: 'Test reason',
          changes: []
        });

      expect(res.status).toBe(403);
    });
  });

  describe('ECO Compare', () => {
    test('should compare BOM versions', async () => {
      const bomId = await createTestBOM('Test BOM for Compare', 'A');

      // Propose an ECO first
      await request(base)
        .post(`/api/boms/${bomId}/eco/propose`)
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({
          bom_id: bomId,
          description: 'Comparison test',
          reason: 'Testing comparison',
          changes: []
        });

      const res = await request(base)
        .get(`/api/boms/${bomId}/eco/compare`)
        .set('Authorization', `Bearer ${createTestToken()}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('current_version');
      expect(res.body).toHaveProperty('proposed_version');
    });

    test('should require eco:read permission', async () => {
      const bomId = await createTestBOM('Test BOM 4', 'D');

      const res = await request(base)
        .get(`/api/boms/${bomId}/eco/compare`)
        .set('Authorization', `Bearer ${createTestToken(1, 'user')}`);

      expect(res.status).toBe(403);
    });
  });

  describe('ECO Approve/Reject', () => {
    test('should approve proposed ECO', async () => {
      const bomId = await createTestBOM('Test BOM for Approval', 'A');

      // Propose ECO
      const proposeRes = await request(base)
        .post(`/api/boms/${bomId}/eco/propose`)
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({
          bom_id: bomId,
          description: 'Approval test',
          reason: 'Testing approval',
          changes: []
        });

      const ecoId = proposeRes.body.id;

      // Approve ECO
      const approveRes = await request(base)
        .post(`/api/boms/${bomId}/eco/${ecoId}/approve`)
        .set('Authorization', `Bearer ${createTestToken()}`);

      expect(approveRes.status).toBe(200);
    });

    test('should reject proposed ECO', async () => {
      const bomId = await createTestBOM('Test BOM for Rejection', 'B');

      // Propose ECO
      const proposeRes = await request(base)
        .post(`/api/boms/${bomId}/eco/propose`)
        .set('Authorization', `Bearer ${createTestToken()}`)
        .send({
          bom_id: bomId,
          description: 'Rejection test',
          reason: 'Testing rejection',
          changes: []
        });

      const ecoId = proposeRes.body.id;

      // Reject ECO
      const rejectRes = await request(base)
        .post(`/api/boms/${bomId}/eco/${ecoId}/reject`)
        .set('Authorization', `Bearer ${createTestToken()}`);

      expect(rejectRes.status).toBe(200);
    });

    test('should require eco:approve permission', async () => {
      const bomId = await createTestBOM('Test BOM 5', 'E');

      const res = await request(base)
        .post(`/api/boms/${bomId}/eco/999/approve`)
        .set('Authorization', `Bearer ${createTestToken(1, 'user')}`);

      expect(res.status).toBe(403);
    });
  });

  describe('ECO History', () => {
    test('should retrieve ECO history for BOM', async () => {
      const bomId = await createTestBOM('Test BOM for History', 'A');

      const res = await request(base)
        .get(`/api/boms/${bomId}/eco/history`)
        .set('Authorization', `Bearer ${createTestToken()}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });
  });
});