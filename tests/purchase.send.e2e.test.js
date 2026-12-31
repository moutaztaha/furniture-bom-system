const request = require('supertest');
const fs = require('fs');
const path = require('path');
const { PORT } = require('../config');
const { getDatabase } = require('../database/init');

// Server is started in Jest globalSetup; no per-file require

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

function insertMaterial(name, cost = 1.5, unit = 'pcs') {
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

async function getPO(poId) {
  const res = await request(base).get(`/api/purchase/orders/${poId}`);
  if (res.status !== 200) throw new Error(`Failed to fetch PO ${poId}: ${res.status}`);
  return res.body;
}

describe('PO send and email templates', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('Send PO marks status SENT and returns attachment or link', async () => {
    const supplierId = await createSupplier(`Send Supplier ${Date.now()}`);
    const materialId = await insertMaterial(`Send Test Material ${Date.now()}`);

    // Create PO
    const createRes = await request(base)
      .post('/api/purchase/orders')
      .send({
        supplier_id: supplierId,
        items: [{ material_id: materialId, ordered_qty: 2, unit: 'pcs', price: 2.25, currency: 'USD' }],
        notes: 'PO for send test',
      });
    expect(createRes.status).toBe(201);
    const poId = createRes.body.id;
    expect(poId).toBeTruthy();

    // Send PO with explicit email override (best-effort; failure is tolerated)
    const sendRes = await request(base)
      .post(`/api/purchase/orders/${poId}/send`)
      .send({ to: 'supplier@example.com', subject: 'PO Test', body: '<p>Test</p>' });
    expect(sendRes.status).toBe(200);
    expect(String(sendRes.body.message || '')).toContain('SENT');
    // Attachment filename may be present if PDF generation succeeded
    if (sendRes.body.attachment) {
      expect(String(sendRes.body.attachment)).toMatch(/po-.*\.pdf/);
    }

    // Verify PO status updated to SENT
    const po = await getPO(poId);
    expect(String(po.status).toUpperCase()).toBe('SENT');
  });

  test('Email templates endpoint returns templates including default', async () => {
    const tplRes = await request(base).get('/api/purchase/email-templates');
    expect(tplRes.status).toBe(200);
    const templates = tplRes.body.templates || [];
    expect(Array.isArray(templates)).toBe(true);
    const ids = templates.map((t) => t.id);
    expect(ids).toContain('default');
  });

  test('Send PO generates a PDF file in uploads', async () => {
    const supplierId = await createSupplier(`Send Supplier File ${Date.now()}`);
    const materialId = await insertMaterial(`Send File Material ${Date.now()}`);

    // Create PO
    const createRes = await request(base)
      .post('/api/purchase/orders')
      .send({
        supplier_id: supplierId,
        items: [{ material_id: materialId, ordered_qty: 1, unit: 'pcs', price: 1.0, currency: 'USD' }],
        notes: 'PO for file gen test',
      });
    expect(createRes.status).toBe(201);
    const poId = createRes.body.id;

    // Send PO
    const sendRes = await request(base)
      .post(`/api/purchase/orders/${poId}/send`)
      .send({ to: 'supplier@example.com', subject: 'PO File Test', body: '<p>File Test</p>' });
    expect(sendRes.status).toBe(200);

    // Compute expected filename(s)
    const po = await getPO(poId);
    const candidates = [po.po_no, po.po_number, poId].filter(Boolean).map((n) => `po-${n}.pdf`);
    const uploadsDir = path.resolve(__dirname, '..', 'uploads');
    const found = candidates.some((fname) => {
      const fp = path.join(uploadsDir, fname);
      return fs.existsSync(fp) && fs.statSync(fp).size > 0;
    });
    expect(found).toBe(true);
  });
});