const { getDatabase } = require('../database/init');

async function getSetting(db, key) {
  return new Promise((resolve, reject) => {
    db.get(`SELECT value FROM accounting_settings WHERE key = ?`, [key], (err, row) => {
      if (err) return reject(err);
      resolve(row ? row.value : null);
    });
  });
}

async function isDateInClosedPeriod(db, isoDate) {
  const date = new Date(isoDate || new Date()).toISOString();
  return await new Promise((resolve, reject) => {
    db.get(
      `SELECT id FROM accounting_periods WHERE status = 'CLOSED' AND start_date <= ? AND end_date >= ? LIMIT 1`,
      [date, date],
      (err, row) => (err ? reject(err) : resolve(!!row))
    );
  });
}

// Functional currency and FX helpers
async function getFunctionalCurrency(db) {
  const fc = await getSetting(db, 'functional_currency');
  return fc || 'EGP';
}

async function getExchangeRate(db, fromCurrency, toCurrency, isoDate) {
  const from = String(fromCurrency || '').toUpperCase() || 'EGP';
  const to = String(toCurrency || '').toUpperCase() || 'EGP';
  if (from === to) return 1;
  const date = new Date(isoDate || new Date()).toISOString();
  return await new Promise((resolve, reject) => {
    db.get(
      `SELECT rate FROM exchange_rates
       WHERE UPPER(from_currency) = UPPER(?) AND UPPER(to_currency) = UPPER(?) AND datetime(rate_date) <= datetime(?)
       ORDER BY datetime(rate_date) DESC LIMIT 1`,
      [from, to, date],
      (err, row) => {
        if (err) return reject(err);
        if (!row) return reject(new Error(`Missing exchange rate ${from}->${to} for date ${date}`));
        resolve(Number(row.rate || 0) || 0);
      }
    );
  });
}

async function createJournalEntry(db, { source_type, source_id, party_id = null, description = '', currency = 'USD', lines = [], posting_date = null }) {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new Error('Journal lines required');
  }
  const totals = lines.reduce((acc, l) => {
    acc.debit += Number(l.debit || 0);
    acc.credit += Number(l.credit || 0);
    return acc;
  }, { debit: 0, credit: 0 });
  const balanced = Math.abs(totals.debit - totals.credit) < 0.005; // allow tiny float tolerance
  if (!balanced) throw new Error(`Unbalanced journal: debit ${totals.debit} vs credit ${totals.credit}`);

  const effectiveDate = posting_date ? new Date(posting_date).toISOString() : new Date().toISOString();
  const closed = await isDateInClosedPeriod(db, effectiveDate);
  if (closed) {
    throw new Error('Posting date falls inside a CLOSED accounting period');
  }

  const functionalCurrency = await getFunctionalCurrency(db);
  const entryId = await new Promise((resolve, reject) => {
    db.run(
      `INSERT INTO accounting_journal_entries (source_type, source_id, party_id, description, currency, functional_currency, posting_date) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [source_type, source_id, party_id, description, currency, functionalCurrency, effectiveDate],
      function(err) { if (err) return reject(err); resolve(this.lastID); }
    );
  });

  // Insert lines
  for (const l of lines) {
    const { account_code, debit = 0, credit = 0, material_id = null, qty = null, unit = null, remarks = '' } = l;
    const fxRate = await getExchangeRate(db, currency, functionalCurrency, effectiveDate);
    const fDebit = (Number(debit) || 0) * fxRate;
    const fCredit = (Number(credit) || 0) * fxRate;
    await new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO accounting_journal_lines (entry_id, account_code, debit, credit, functional_debit, functional_credit, fx_rate, fx_rate_date, material_id, qty, unit, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entryId,
          account_code,
          Number(debit) || 0,
          Number(credit) || 0,
          fDebit || 0,
          fCredit || 0,
          fxRate || 1,
          effectiveDate,
          material_id || null,
          qty || null,
          unit || null,
          remarks || ''
        ],
        (err) => (err ? reject(err) : resolve())
      );
    });
  }

  return entryId;
}

async function postReceiptJournal(db, receiptId) {
  // Load receipt with supplier
  const receipt = await new Promise((resolve, reject) => {
    db.get(`SELECT r.*, po.supplier_id FROM receipts r LEFT JOIN purchase_orders po ON r.po_id = po.id WHERE r.id = ?`, [receiptId], (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
  if (!receipt) throw new Error('Receipt not found for journal');

  const inventoryAccount = await getSetting(db, 'inventory_account');
  const grniAccount = await getSetting(db, 'grni_account');
  if (!inventoryAccount || !grniAccount) throw new Error('Accounting settings missing (inventory/grni)');

  const items = await new Promise((resolve, reject) => {
    db.all(
      `SELECT ri.*, poi.price, poi.currency
       FROM receipt_items ri
       LEFT JOIN purchase_order_items poi ON ri.po_item_id = poi.id
       WHERE ri.receipt_id = ?`,
      [receiptId],
      (err, rows) => (err ? reject(err) : resolve(rows || []))
    );
  });
  if (!items.length) throw new Error('No receipt items for journal');

  const currency = items.find(i => i.currency)?.currency || 'USD';
  const lines = [];
  for (const it of items) {
    const qty = Math.abs(Number(it.received_qty || 0));
    const price = Number(it.price || 0);
    const amount = qty * price;
    if (amount <= 0) continue;
    // Debit Inventory
    lines.push({ account_code: inventoryAccount, debit: amount, credit: 0, material_id: it.material_id, qty, unit: it.unit, remarks: 'Receipt IN' });
    // Credit GRNI
    lines.push({ account_code: grniAccount, debit: 0, credit: amount, material_id: it.material_id, qty, unit: it.unit, remarks: 'Receipt IN' });
  }
  if (!lines.length) throw new Error('No positive amounts for receipt journal');

  return await createJournalEntry(db, {
    source_type: 'RECEIPT',
    source_id: receiptId,
    party_id: receipt.supplier_id || null,
    description: `Receipt #${receipt.receipt_no || receiptId}`,
    currency,
    lines,
    posting_date: new Date().toISOString()
  });
}

async function reverseReceiptJournal(db, receiptId) {
  const receipt = await new Promise((resolve, reject) => {
    db.get(`SELECT r.*, po.supplier_id FROM receipts r LEFT JOIN purchase_orders po ON r.po_id = po.id WHERE r.id = ?`, [receiptId], (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
  if (!receipt) throw new Error('Receipt not found for reversal journal');

  const inventoryAccount = await getSetting(db, 'inventory_account');
  const grniAccount = await getSetting(db, 'grni_account');
  if (!inventoryAccount || !grniAccount) throw new Error('Accounting settings missing (inventory/grni)');

  const items = await new Promise((resolve, reject) => {
    db.all(
      `SELECT ri.*, poi.price, poi.currency
       FROM receipt_items ri
       LEFT JOIN purchase_order_items poi ON ri.po_item_id = poi.id
       WHERE ri.receipt_id = ?`,
      [receiptId],
      (err, rows) => (err ? reject(err) : resolve(rows || []))
    );
  });
  if (!items.length) return null;
  const currency = items.find(i => i.currency)?.currency || 'USD';
  const lines = [];
  for (const it of items) {
    const qty = Math.abs(Number(it.received_qty || 0));
    const price = Number(it.price || 0);
    const amount = qty * price;
    if (amount <= 0) continue;
    // Credit Inventory (reverse)
    lines.push({ account_code: inventoryAccount, debit: 0, credit: amount, material_id: it.material_id, qty, unit: it.unit, remarks: 'Receipt delete reversal' });
    // Debit GRNI (reverse)
    lines.push({ account_code: grniAccount, debit: amount, credit: 0, material_id: it.material_id, qty, unit: it.unit, remarks: 'Receipt delete reversal' });
  }
  if (!lines.length) return null;
  return await createJournalEntry(db, {
    source_type: 'RECEIPT_REVERSAL',
    source_id: receiptId,
    party_id: receipt.supplier_id || null,
    description: `Receipt reversal #${receipt.receipt_no || receiptId}`,
    currency,
    lines,
    posting_date: new Date().toISOString()
  });
}

async function postRequisitionIssueJournal(db, requisitionId, movements = []) {
  if (!Array.isArray(movements) || movements.length === 0) return null;
  const inventoryAccount = await getSetting(db, 'inventory_account');
  const issueExpenseAccount = await getSetting(db, 'issue_expense_account');
  if (!inventoryAccount || !issueExpenseAccount) throw new Error('Accounting settings missing (inventory/issue_expense)');

  // Load material costs
  const lines = [];
  for (const mv of movements) {
    const { material_id, qty = 0, unit = null } = mv;
    if (!material_id || !Number.isFinite(qty) || qty <= 0) continue;
    const mat = await new Promise((resolve, reject) => {
      db.get(`SELECT id, current_cost FROM materials WHERE id = ?`, [material_id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    const unitCost = Number(mat?.current_cost || 0);
    const amount = qty * unitCost;
    if (amount <= 0) continue;
    // Debit Issue Expense
    lines.push({ account_code: issueExpenseAccount, debit: amount, credit: 0, material_id, qty, unit, remarks: 'Requisition issue' });
    // Credit Inventory
    lines.push({ account_code: inventoryAccount, debit: 0, credit: amount, material_id, qty, unit, remarks: 'Requisition issue' });
  }
  if (!lines.length) return null;
  return await createJournalEntry(db, {
    source_type: 'REQUISITION',
    source_id: requisitionId,
    description: `Requisition issue #${requisitionId}`,
    currency: 'USD',
    lines,
    posting_date: new Date().toISOString()
  });
}

async function reverseRequisitionJournal(db, requisitionId) {
  const inventoryAccount = await getSetting(db, 'inventory_account');
  const issueExpenseAccount = await getSetting(db, 'issue_expense_account');
  if (!inventoryAccount || !issueExpenseAccount) throw new Error('Accounting settings missing (inventory/issue_expense)');

  const items = await new Promise((resolve, reject) => {
    db.all(`SELECT material_id, issued_qty, unit FROM requisition_items WHERE requisition_id = ?`, [requisitionId], (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
  const lines = [];
  for (const it of items) {
    const qty = Math.abs(Number(it.issued_qty || 0));
    if (!qty) continue;
    const mat = await new Promise((resolve, reject) => {
      db.get(`SELECT id, current_cost FROM materials WHERE id = ?`, [it.material_id], (err, row) => (err ? reject(err) : resolve(row)));
    });
    const unitCost = Number(mat?.current_cost || 0);
    const amount = qty * unitCost;
    if (amount <= 0) continue;
    // Debit Inventory (reverse)
    lines.push({ account_code: inventoryAccount, debit: amount, credit: 0, material_id: it.material_id, qty, unit: it.unit, remarks: 'Requisition delete reversal' });
    // Credit Issue Expense (reverse)
    lines.push({ account_code: issueExpenseAccount, debit: 0, credit: amount, material_id: it.material_id, qty, unit: it.unit, remarks: 'Requisition delete reversal' });
  }
  if (!lines.length) return null;
  return await createJournalEntry(db, {
    source_type: 'REQUISITION_REVERSAL',
    source_id: requisitionId,
    description: `Requisition reversal #${requisitionId}`,
    currency: 'USD',
    lines,
    posting_date: new Date().toISOString()
  });
}

// Reclass GRNI to AP upon supplier invoice receipt
async function postInvoiceJournal(db, receiptId) {
  const receipt = await new Promise((resolve, reject) => {
    db.get(`SELECT r.*, po.supplier_id FROM receipts r LEFT JOIN purchase_orders po ON r.po_id = po.id WHERE r.id = ?`, [receiptId], (err, row) => (err ? reject(err) : resolve(row)));
  });
  if (!receipt) throw new Error('Receipt not found for invoice journal');

  const grniAccount = await getSetting(db, 'grni_account');
  const apAccount = await getSetting(db, 'ap_account');
  if (!grniAccount || !apAccount) throw new Error('Accounting settings missing (grni/ap)');

  const items = await new Promise((resolve, reject) => {
    db.all(
      `SELECT ri.*, poi.price, poi.currency
       FROM receipt_items ri
       LEFT JOIN purchase_order_items poi ON ri.po_item_id = poi.id
       WHERE ri.receipt_id = ?`,
      [receiptId],
      (err, rows) => (err ? reject(err) : resolve(rows || []))
    );
  });
  if (!items.length) throw new Error('No receipt items for invoice journal');
  const currency = items.find(i => i.currency)?.currency || 'USD';

  const lines = [];
  for (const it of items) {
    const qty = Math.abs(Number(it.received_qty || 0));
    const price = Number(it.price || 0);
    const amount = qty * price;
    if (amount <= 0) continue;
    // Debit GRNI (clear the goods-in-transit liability)
    lines.push({ account_code: grniAccount, debit: amount, credit: 0, material_id: it.material_id, qty, unit: it.unit, remarks: 'Invoice posting' });
    // Credit AP (recognize the payable)
    lines.push({ account_code: apAccount, debit: 0, credit: amount, material_id: it.material_id, qty, unit: it.unit, remarks: 'Invoice posting' });
  }
  if (!lines.length) throw new Error('No positive amounts for invoice journal');

  return await createJournalEntry(db, {
    source_type: 'INVOICE',
    source_id: receiptId,
    party_id: receipt.supplier_id || null,
    description: `Invoice for receipt #${receipt.receipt_no || receiptId}`,
    currency,
    lines,
    posting_date: new Date().toISOString()
  });
}

// Post invoice journal based on an invoice record (header-level)
async function postInvoiceJournalFromInvoice(db, invoiceId) {
  const inv = await new Promise((resolve, reject) => {
    db.get(`SELECT * FROM accounting_invoices WHERE id = ?`, [invoiceId], (err, row) => (err ? reject(err) : resolve(row)));
  });
  if (!inv) throw new Error('Invoice not found');
  if (String(inv.status || '').toUpperCase() === 'POSTED') throw new Error('Invoice already posted');
  if (String(inv.status || '').toUpperCase() === 'VOID') throw new Error('Invoice is void');

  const grniAccount = await getSetting(db, 'grni_account');
  const apAccount = await getSetting(db, 'ap_account');
  const taxInputAccount = await getSetting(db, 'tax_input_account');
  if (!grniAccount || !apAccount) throw new Error('Accounting settings missing (grni/ap)');

  const totalAmount = Number(inv.total_amount || 0);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) throw new Error('Invalid invoice amount');
  const currency = inv.currency || 'USD';

  // Determine tax amounts
  const isInclusive = Number(inv.is_tax_inclusive || 0) ? 1 : 0;
  let taxRate = Number(inv.tax_rate || 0);
  if (!Number.isFinite(taxRate) || taxRate < 0) taxRate = 0;
  // Fallback to settings if not provided
  if (taxRate === 0) {
    const settingsRate = Number(await getSetting(db, 'tax_rate_percent'));
    if (Number.isFinite(settingsRate) && settingsRate > 0) taxRate = settingsRate;
  }
  const rate = taxRate / 100;

  let taxAmount = Number(inv.tax_amount || 0);
  let subtotal = Number(inv.subtotal_amount || 0);
  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    subtotal = isInclusive ? (totalAmount / (1 + rate)) : totalAmount;
  }
  if (!Number.isFinite(taxAmount) || taxAmount < 0) {
    taxAmount = isInclusive ? (totalAmount - subtotal) : (subtotal * rate);
  }
  // Round to cents
  subtotal = Math.round(subtotal * 100) / 100;
  taxAmount = Math.round(taxAmount * 100) / 100;
  const gross = Math.round((subtotal + taxAmount) * 100) / 100;

  const lines = [];
  // Debit GRNI for net goods/services
  lines.push({ account_code: grniAccount, debit: subtotal, credit: 0, remarks: `Invoice ${inv.invoice_no || inv.id}` });
  // Debit Input Tax (if any)
  if (taxAmount > 0 && taxInputAccount) {
    lines.push({ account_code: taxInputAccount, debit: taxAmount, credit: 0, remarks: `Invoice tax ${inv.tax_code || ''}`.trim() });
  }
  // Credit AP for gross amount
  lines.push({ account_code: apAccount, debit: 0, credit: gross, remarks: `Invoice ${inv.invoice_no || inv.id}` });

  return await createJournalEntry(db, {
    source_type: 'INVOICE',
    source_id: inv.id,
    party_id: inv.supplier_id || null,
    description: `Supplier Invoice ${inv.invoice_no || inv.id}`,
    currency,
    lines,
    posting_date: (inv.invoice_date ? new Date(inv.invoice_date).toISOString() : new Date().toISOString())
  });
}

// Post payment journal (supplier payment or client receipt)
async function postPaymentJournal(db, paymentId) {
  const pay = await new Promise((resolve, reject) => {
    db.get(`SELECT * FROM accounting_payments WHERE id = ?`, [paymentId], (err, row) => (err ? reject(err) : resolve(row)));
  });
  if (!pay) throw new Error('Payment not found');
  const status = String(pay.status || '').toUpperCase();
  if (status === 'POSTED') throw new Error('Payment already posted');
  if (status === 'VOID') throw new Error('Payment is void');

  const t = String(pay.type || '').toUpperCase();
  const amount = Number(pay.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid payment amount');
  const currency = pay.currency || 'USD';

  const bankAccount = await getSetting(db, 'bank_account');
  if (!bankAccount) throw new Error('Accounting settings missing (bank_account)');

  let lines = [];
  let description = '';
  if (t === 'SUPPLIER') {
    const apAccount = await getSetting(db, 'ap_account');
    if (!apAccount) throw new Error('Accounting settings missing (ap_account)');
    lines = [
      { account_code: apAccount, debit: amount, credit: 0, remarks: `Supplier payment ${pay.reference || pay.id}` },
      { account_code: bankAccount, debit: 0, credit: amount, remarks: `Supplier payment ${pay.reference || pay.id}` },
    ];
    description = `Supplier Payment ${pay.reference || pay.id}`;
  } else if (t === 'CLIENT') {
    const arAccount = await getSetting(db, 'ar_account');
    if (!arAccount) throw new Error('Accounting settings missing (ar_account)');
    lines = [
      { account_code: bankAccount, debit: amount, credit: 0, remarks: `Client receipt ${pay.reference || pay.id}` },
      { account_code: arAccount, debit: 0, credit: amount, remarks: `Client receipt ${pay.reference || pay.id}` },
    ];
    description = `Client Receipt ${pay.reference || pay.id}`;
  } else {
    throw new Error('Invalid payment type');
  }

  return await createJournalEntry(db, {
    source_type: 'PAYMENT',
    source_id: pay.id,
    party_id: pay.supplier_id || null,
    description,
    currency,
    lines,
    posting_date: (pay.payment_date ? new Date(pay.payment_date).toISOString() : new Date().toISOString())
  });
}

// Post sales invoice journal: Debit AR, Credit Revenue
async function postSalesInvoiceJournal(db, invoiceId) {
  const inv = await new Promise((resolve, reject) => {
    db.get(`SELECT * FROM accounting_sales_invoices WHERE id = ?`, [invoiceId], (err, row) => (err ? reject(err) : resolve(row)));
  });
  if (!inv) throw new Error('Sales invoice not found');
  const status = String(inv.status || '').toUpperCase();
  if (status === 'POSTED') throw new Error('Sales invoice already posted');
  if (status === 'VOID') throw new Error('Sales invoice is void');

  const totalAmount = Number(inv.total_amount || 0);
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) throw new Error('Invalid sales invoice amount');
  const currency = inv.currency || 'USD';

  const arAccount = await getSetting(db, 'ar_account');
  if (!arAccount) throw new Error('Accounting settings missing (ar_account)');

  let revenueAccount = await getSetting(db, 'revenue_account');
  if (!revenueAccount) {
    revenueAccount = await new Promise((resolve, reject) => {
      db.get(
        `SELECT code FROM accounting_accounts WHERE UPPER(type) = 'REVENUE' ORDER BY code ASC LIMIT 1`,
        [],
        (err, row) => (err ? reject(err) : resolve(row ? row.code : null))
      );
    });
  }
  if (!revenueAccount) throw new Error('Revenue account not configured');

  const taxOutputAccount = await getSetting(db, 'tax_output_account');
  // Determine tax amounts
  const isInclusive = Number(inv.is_tax_inclusive || 0) ? 1 : 0;
  let taxRate = Number(inv.tax_rate || 0);
  if (!Number.isFinite(taxRate) || taxRate < 0) taxRate = 0;
  if (taxRate === 0) {
    const settingsRate = Number(await getSetting(db, 'tax_rate_percent'));
    if (Number.isFinite(settingsRate) && settingsRate > 0) taxRate = settingsRate;
  }
  const rate = taxRate / 100;
  let taxAmount = Number(inv.tax_amount || 0);
  let subtotal = Number(inv.subtotal_amount || 0);
  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    subtotal = isInclusive ? (totalAmount / (1 + rate)) : totalAmount;
  }
  if (!Number.isFinite(taxAmount) || taxAmount < 0) {
    taxAmount = isInclusive ? (totalAmount - subtotal) : (subtotal * rate);
  }
  subtotal = Math.round(subtotal * 100) / 100;
  taxAmount = Math.round(taxAmount * 100) / 100;
  const gross = Math.round((subtotal + taxAmount) * 100) / 100;

  const lines = [];
  // Debit AR for gross
  lines.push({ account_code: arAccount, debit: gross, credit: 0, remarks: `Sales invoice ${inv.invoice_no || inv.id}` });
  // Credit Revenue for net
  lines.push({ account_code: revenueAccount, debit: 0, credit: subtotal, remarks: `Sales invoice ${inv.invoice_no || inv.id}` });
  // Credit Output Tax for tax amount
  if (taxOutputAccount && taxAmount > 0) {
    lines.push({ account_code: taxOutputAccount, debit: 0, credit: taxAmount, remarks: `Sales tax ${inv.tax_code || ''}`.trim() });
  }

  const descBase = `Sales Invoice ${inv.invoice_no || inv.id}`;
  const description = inv.customer_name ? `${descBase} - ${inv.customer_name}` : descBase;

  return await createJournalEntry(db, {
    source_type: 'SALES_INVOICE',
    source_id: inv.id,
    party_id: null,
    description,
    currency,
    lines,
    posting_date: (inv.invoice_date ? new Date(inv.invoice_date).toISOString() : new Date().toISOString())
  });
}

module.exports = {
  getSetting,
  isDateInClosedPeriod,
  getFunctionalCurrency,
  getExchangeRate,
  createJournalEntry,
  postReceiptJournal,
  reverseReceiptJournal,
  postRequisitionIssueJournal,
  reverseRequisitionJournal,
  postInvoiceJournal,
  postInvoiceJournalFromInvoice,
  postPaymentJournal,
  postSalesInvoiceJournal,
};