const request = require('supertest');
const xlsx = require('xlsx');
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

// Helper to capture binary responses from supertest
function binaryParser(res, callback) {
  res.setEncoding('binary');
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => { callback(null, Buffer.from(data, 'binary')); });
}

function insertMaterial(name, cost = 2.0, unit = 'pcs') {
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
    .send({ supplier_id: supplierId, items: [{ material_id: materialId, ordered_qty: qty, price: 1.5, unit: 'pcs', currency: 'USD' }] });
  if (res.status !== 201) throw new Error(`PO create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function getPO(poId) {
  const res = await request(base).get(`/api/purchase/orders/${poId}`);
  if (res.status !== 200) throw new Error(`Failed to fetch PO ${poId}`);
  return res.body;
}

describe('Export PDFs', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('Export PO as PDF returns application/pdf with attachment header', async () => {
    const supplierId = await createSupplier(`Export Supplier ${Date.now()}`);
    const materialId = await insertMaterial(`Export PO Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 3);

    const res = await request(base).get(`/api/reports/purchase-orders/${poId}/export/pdf`);
    expect(res.status).toBe(200);
    const ct = String(res.headers['content-type'] || '');
    expect(ct.toLowerCase()).toContain('application/pdf');
    const cd = String(res.headers['content-disposition'] || '');
    expect(cd.toLowerCase()).toContain('attachment');
    expect(cd).toMatch(/PO_/);
    expect(Buffer.isBuffer(res.body) || typeof res.body === 'string').toBeTruthy();
  });

  test('Export Receipt as PDF returns application/pdf with inline header', async () => {
    const supplierId = await createSupplier(`Export Supplier ${Date.now()}-RCPT`);
    const materialId = await insertMaterial(`Export Receipt Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 2);
    const po = await getPO(poId);
    const poItem = po.items[0];

    // Create receipt with one line
    const createRes = await request(base)
      .post('/api/purchase/receipts')
      .send({
        po_id: poId,
        items: [{ po_item_id: poItem.id, material_id: materialId, received_qty: 1 }],
        notes: 'Receipt for export',
      });
    expect(createRes.status).toBe(201);
    const receiptId = createRes.body.id;
    expect(receiptId).toBeTruthy();

    const res = await request(base).get(`/api/purchase/receipts/${receiptId}/export/pdf`);
    expect(res.status).toBe(200);
    const ct = String(res.headers['content-type'] || '');
    expect(ct.toLowerCase()).toContain('application/pdf');
    const cd = String(res.headers['content-disposition'] || '');
    expect(cd.toLowerCase()).toContain('inline');
    expect(cd).toMatch(/receipt_/i);
    expect(Buffer.isBuffer(res.body) || typeof res.body === 'string').toBeTruthy();
  });
});

describe('Export Excel', () => {
  jest.setTimeout(30000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('Export PO as Excel returns xlsx attachment', async () => {
    const supplierId = await createSupplier(`Export Supplier ${Date.now()}-XLSX`);
    const materialId = await insertMaterial(`Export PO XLSX Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 4);

    const res = await request(base)
      .get(`/api/reports/purchase-orders/${poId}/export/excel`)
      .buffer(true)
      .parse(binaryParser);
    expect(res.status).toBe(200);
    const ct = String(res.headers['content-type'] || '').toLowerCase();
    expect(ct).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const cd = String(res.headers['content-disposition'] || '').toLowerCase();
    expect(cd).toContain('attachment');
    expect(cd).toContain('.xlsx');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  test('Exported Excel workbook contains expected sheet and headers', async () => {
    const supplierId = await createSupplier(`Export Supplier ${Date.now()}-XLSX-VERIFY`);
    const materialId = await insertMaterial(`Export PO XLSX Verify Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 5);

    const res = await request(base)
      .get(`/api/reports/purchase-orders/${poId}/export/excel`)
      .buffer(true)
      .parse(binaryParser);
    expect(res.status).toBe(200);
    expect(Buffer.isBuffer(res.body)).toBe(true);
    const wb = xlsx.read(res.body, { type: 'buffer' });
    expect(Array.isArray(wb.SheetNames)).toBe(true);
    expect(wb.SheetNames).toContain('Purchase Order');
    const ws = wb.Sheets['Purchase Order'];
    expect(ws).toBeTruthy();
    // Header title
    expect(ws['A1'] && ws['A1'].v).toBe('Purchase Order');
    // Column headers row should exist
    const headerRowCells = ['A8','B8','C8','D8','E8','F8'];
    const expectedHeaders = ['Material','Description','Quantity','Unit','Unit Cost','Total Cost'];
    for (let i = 0; i < headerRowCells.length; i++) {
      const cell = ws[headerRowCells[i]];
      expect(cell && cell.v).toBe(expectedHeaders[i]);
    }
  });
});

describe('Export rate limiting', () => {
  jest.setTimeout(60000);

  beforeAll(async () => {
    await waitForServer();
  });

  test('PDF export enforces rate limit with 429 after threshold', async () => {
    const supplierId = await createSupplier(`RateLimit Supplier ${Date.now()}`);
    const materialId = await insertMaterial(`RateLimit Material ${Date.now()}`);
    const poId = await createPO(supplierId, materialId, 1);

    const { RATE_LIMIT_EXPORT_MAX } = require('../config');
    const attempts = RATE_LIMIT_EXPORT_MAX + 10; // exceed by margin to avoid prior test leakage
    let saw429At = null;
    let saw200 = false;
    for (let i = 0; i < attempts; i++) {
      const res = await request(base).get(`/api/reports/purchase-orders/${poId}/export/pdf`);
      if (res.status === 200) saw200 = true;
      if (res.status === 429 && saw429At === null) {
        saw429At = i;
        break;
      }
    }
    expect(saw200).toBe(true);
    expect(saw429At).not.toBeNull();
  });
});