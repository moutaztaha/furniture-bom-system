/**
 * Advanced Export Routes
 * Handles export functionality with templates, scheduling, and custom formats
 */

const express = require('express');
const router = express.Router();
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const fs = require('fs').promises;
const fscore = require('fs');
const path = require('path');
let sharp;
let imageSize;
try {
  imageSize = require('image-size');
} catch (_) {
  imageSize = null;
}
try {
  sharp = require('sharp');
} catch (_) {
  sharp = null;
}
const { templateManager } = require('../utils/exportTemplates');
const { exportScheduler } = require('../utils/exportScheduler');
// Re-enable audit imports now that server is restarted
const { auditLog } = require('../middleware/auditMiddleware');
const { AUDIT_EVENTS, ENTITY_TYPES } = require('../utils/auditLogger');
const { getDatabase } = require('../database/init');
const { convertUnits, formatUnitName } = require('../utils/unitConversion');
const { getFunctionalCurrency, getSetting } = require('../utils/accounting');



// Initialize template manager and scheduler
templateManager.initialize();
exportScheduler.initialize();

/**
 * Get all available export templates
 */
router.get('/templates', async (req, res) => {
  try {
    const templates = templateManager.getAllTemplates();

    res.json({
      success: true,
      templates
    });
  } catch (error) {
    console.error('Error fetching templates:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch export templates',
      error: error.message
    });
  }
});

/**
 * Get template preview
 */
router.get('/templates/:type/:format/preview', async (req, res) => {
  try {
    const { type, format } = req.params;
    const preview = templateManager.getTemplatePreview(type, format);

    if (!preview) {
      return res.status(404).json({
        success: false,
        message: 'Template not found'
      });
    }

    // Skip audit logging for now to avoid errors
    // await auditLog.view(req, res, ENTITY_TYPES.EXPORT_TEMPLATE, `${type}_${format}`);

    res.json({
      success: true,
      preview
    });
  } catch (error) {
    console.error('Error fetching template preview:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch template preview',
      error: error.message
    });
  }
});

/**
 * Download template as Excel with headers only
 * GET /api/exports/templates/:type/:format/download
 */
router.get('/templates/:type/:format/download', async (req, res) => {
  try {
    const { type, format } = req.params;

    if (format !== 'excel') {
      return res.status(400).json({
        success: false,
        message: 'Only excel format is supported for template download'
      });
    }

    const template = templateManager.getTemplate(type, format);
    if (!template) {
      return res.status(404).json({
        success: false,
        message: 'Template not found'
      });
    }

    // Generate workbook with headers only
    const result = await generateExcelExport([], template, { templateOnly: true });

    const filename = `${type}_template.xlsx`;
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(result.buffer));
  } catch (error) {
    console.error('Error downloading template:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate template download',
      error: error.message
    });
  }
});

/**
 * Create custom template
 */
router.post('/templates/:type/:format', async (req, res) => {
  try {
    const { type, format } = req.params;
    const template = req.body;

    // Validate template
    const validation = templateManager.validateTemplate(template, format);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: validation.error
      });
    }

    // Save template
    const success = await templateManager.saveTemplate(type, format, template);
    if (!success) {
      return res.status(500).json({
        success: false,
        message: 'Failed to save template'
      });
    }

    // Note: auditLog.create would need additional parameters, using view for now
    // Skip audit logging for now to avoid errors
    // await auditLog.view(req, res, ENTITY_TYPES.EXPORT_TEMPLATE, `${type}_${format}`);

    res.json({
      success: true,
      message: 'Template created successfully',
      templateId: `${type}_${format}`
    });
  } catch (error) {
    console.error('Error creating template:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create template',
      error: error.message
    });
  }
});

/**
 * Clone existing template
 */
router.post('/templates/:type/:format/clone', async (req, res) => {
  try {
    const { type, format } = req.params;
    const { newName, newType, newFormat } = req.body;

    if (!newName) {
      return res.status(400).json({
        success: false,
        message: 'New template name is required'
      });
    }

    // Clone the template
    const clonedTemplate = templateManager.cloneTemplate(type, format, newName);
    if (!clonedTemplate) {
      return res.status(404).json({
        success: false,
        message: 'Source template not found'
      });
    }

    // Use provided type/format or default to source
    const targetType = newType || type;
    const targetFormat = newFormat || format;

    // Save cloned template
    const success = await templateManager.saveTemplate(targetType, targetFormat, clonedTemplate);
    if (!success) {
      return res.status(500).json({
        success: false,
        message: 'Failed to save cloned template'
      });
    }

    res.json({
      success: true,
      message: 'Template cloned successfully',
      templateId: `${targetType}_${targetFormat}`,
      template: clonedTemplate
    });
  } catch (error) {
    console.error('Error cloning template:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to clone template',
      error: error.message
    });
  }
});

/**
 * Export data with custom template
 */
router.post('/generate/:type/:format', async (req, res) => {
  try {
    const { type, format } = req.params;
    const { templateId, filters = {}, options = {} } = req.body;

    // Get template
    const template = templateId
      ? templateManager.getTemplate(...templateId.split('_'))
      : templateManager.getTemplate(type, format);

    if (!template) {
      return res.status(404).json({
        success: false,
        message: 'Template not found'
      });
    }

    // Fetch data based on type and filters
    const data = await fetchExportData(type, filters);

    // Generate export based on format
    let result;
    switch (format) {
      case 'csv':
        result = await generateCSVExport(data, template, options);
        break;
      case 'excel':
        result = await generateExcelExport(data, template, options);
        break;
      case 'pdf':
        // Pass type and filters to PDF generator for contextual header/summary
        result = await generatePDFExport(data, template, { ...options, type, filters });
        break;
      default:
        return res.status(400).json({
          success: false,
          message: 'Unsupported export format'
        });
    }

    // Skip audit logging for now to avoid errors
    // await auditLog.export(req, res, ENTITY_TYPES.REPORT, format);

    // Set appropriate headers
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);

    if (result.buffer) {
      res.send(result.buffer);
    } else {
      res.download(result.filepath);
    }

  } catch (error) {
    console.error('Error generating export:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate export',
      error: error.message
    });
  }
});

/**
 * Get all export schedules
 */
router.get('/schedules', async (req, res) => {
  try {
    const schedules = exportScheduler.getAllSchedules();
    const stats = exportScheduler.getScheduleStats();

    // Skip audit logging for now to avoid errors
    // await auditLog.view(req, res, ENTITY_TYPES.EXPORT_SCHEDULE, null);

    res.json({
      success: true,
      schedules,
      stats
    });
  } catch (error) {
    console.error('Error fetching schedules:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch export schedules',
      error: error.message
    });
  }
});

/**
 * Create export schedule
 */
router.post('/schedules', async (req, res) => {
  try {
    const scheduleConfig = {
      ...req.body,
      createdBy: req.user?.id || 'system'
    };

    const schedule = await exportScheduler.createSchedule(scheduleConfig);

    res.json({
      success: true,
      message: 'Export schedule created successfully',
      schedule
    });
  } catch (error) {
    console.error('Error creating schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create export schedule',
      error: error.message
    });
  }
});

/**
 * Update export schedule
 */
router.put('/schedules/:scheduleId', async (req, res) => {
  try {
    const { scheduleId } = req.params;
    const updates = {
      ...req.body,
      updatedBy: req.user?.id || 'system'
    };

    const schedule = await exportScheduler.updateSchedule(scheduleId, updates);

    res.json({
      success: true,
      message: 'Export schedule updated successfully',
      schedule
    });
  } catch (error) {
    console.error('Error updating schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update export schedule',
      error: error.message
    });
  }
});

/**
 * Delete export schedule
 */
router.delete('/schedules/:scheduleId', async (req, res) => {
  try {
    const { scheduleId } = req.params;
    const deletedBy = req.user?.id || 'system';

    await exportScheduler.deleteSchedule(scheduleId, deletedBy);

    res.json({
      success: true,
      message: 'Export schedule deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete export schedule',
      error: error.message
    });
  }
});

/**
 * Test export schedule
 */
router.post('/schedules/:scheduleId/test', async (req, res) => {
  try {
    const { scheduleId } = req.params;
    const userId = req.user?.id || 'system';

    const result = await exportScheduler.testSchedule(scheduleId, userId);

    res.json({
      success: result.success,
      message: result.message,
      result: result.result,
      error: result.error
    });
  } catch (error) {
    console.error('Error testing schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to test export schedule',
      error: error.message
    });
  }
});

/**
 * Get export history
 */
router.get('/history', async (req, res) => {
  try {
    const { page = 1, limit = 50, type, format, dateFrom, dateTo } = req.query;

    // This would query your audit logs for export events
    // For now, return mock data
    const history = {
      exports: [],
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: 0,
        pages: 0
      }
    };

    // Skip audit logging for now to avoid errors
    // await auditLog.view(req, res, ENTITY_TYPES.EXPORT_HISTORY, null);

    res.json({
      success: true,
      ...history
    });
  } catch (error) {
    console.error('Error fetching export history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch export history',
      error: error.message
    });
  }
});

/**
 * Fetch data for export based on type and filters
 */
async function fetchExportData(type, filters = {}) {
  let query;
  let params = [];

  switch (type) {
    case 'trial_balance': {
      const mode = String(filters.mode || 'functional').toLowerCase();
      const useFunctional = mode !== 'txn';
      const currency = String(filters.currency || 'EGP');
      const from = filters.from || (Array.isArray(filters.dateRange) && filters.dateRange[0]) || '1970-01-01T00:00:00.000Z';
      const to = filters.to || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || new Date().toISOString();
      return new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          const accounts = await new Promise((resolve2, reject2) => {
            db.all(`SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 ORDER BY code ASC`, [], (err, rows) => (err ? reject2(err) : resolve2(rows || [])));
          });

          const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
          const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
          const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';

          const rows = [];
          const resolvedCurrency = useFunctional ? (await getFunctionalCurrency(db).catch(() => currency)) : currency;
          for (const acc of accounts) {
            const sums = await new Promise((resolve2, reject2) => {
              db.get(
                `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
                 FROM accounting_journal_lines jl
                 JOIN accounting_journal_entries je ON jl.entry_id = je.id
                 WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)`,
                [acc.code, currency, from, to],
                (err, row) => (err ? reject2(err) : resolve2(row || { debit: 0, credit: 0 }))
              );
            });
            const t = String(acc.type).toUpperCase();
            const side = (t === 'ASSET' || t === 'EXPENSE') ? 'DEBIT' : 'CREDIT';
            const closing = side === 'DEBIT'
              ? (Number(sums.debit) - Number(sums.credit))
              : (Number(sums.credit) - Number(sums.debit));
            rows.push({
              code: acc.code,
              name: acc.name,
              type: acc.type,
              normal_side: side,
              total_debit: Math.round(Number(sums.debit || 0) * 100) / 100,
              total_credit: Math.round(Number(sums.credit || 0) * 100) / 100,
              closing_balance: Math.round(Number(closing || 0) * 100) / 100,
              currency: resolvedCurrency,
              mode: useFunctional ? 'functional' : 'transaction',
              from,
              to
            });
          }
          db.close();
          resolve(rows);
        } catch (error) {
          reject(error);
        }
      });
    }
    case 'balance_sheet': {
      const mode = String(filters.mode || 'functional').toLowerCase();
      const useFunctional = mode !== 'txn';
      const currency = String(filters.currency || 'EGP');
      // Accept either explicit as_of or use filters.to/dateRange end
      const asOf = filters.as_of || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || filters.to || new Date().toISOString();
      return new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          const accounts = await new Promise((resolve2, reject2) => {
            db.all(
              `SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 ORDER BY code ASC`,
              [],
              (err, rows) => (err ? reject2(err) : resolve2(rows || []))
            );
          });

          const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
          const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
          const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';

          const rows = [];
          for (const acc of accounts) {
            const sums = await new Promise((resolve2, reject2) => {
              db.get(
                `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
                 FROM accounting_journal_lines jl
                 JOIN accounting_journal_entries je ON jl.entry_id = je.id
                 WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) <= datetime(?)`,
                [acc.code, currency, asOf],
                (err, row) => (err ? reject2(err) : resolve2(row || { debit: 0, credit: 0 }))
              );
            });
            const t = String(acc.type).toUpperCase();
            const side = (t === 'ASSET' || t === 'EXPENSE') ? 'DEBIT' : 'CREDIT';
            const closing = side === 'DEBIT'
              ? (Number(sums.debit) - Number(sums.credit))
              : (Number(sums.credit) - Number(sums.debit));
            rows.push({
              section: t,
              code: acc.code,
              name: acc.name,
              closing_balance: Math.round(Number(closing || 0) * 100) / 100,
              currency: useFunctional ? (await getFunctionalCurrency(db).catch(() => currency)) : currency,
              mode: useFunctional ? 'functional' : 'transaction',
              as_of: asOf
            });
          }
          db.close();
          resolve(rows);
        } catch (error) {
          reject(error);
        }
      });
    }

    case 'profit_loss': {
      const mode = String(filters.mode || 'functional').toLowerCase();
      const useFunctional = mode !== 'txn';
      const currency = String(filters.currency || 'EGP');
      const from = filters.from || (Array.isArray(filters.dateRange) && filters.dateRange[0]) || '1970-01-01T00:00:00.000Z';
      const to = filters.to || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || new Date().toISOString();
      return new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          const accounts = await new Promise((resolve2, reject2) => {
            db.all(
              `SELECT code, name, type FROM accounting_accounts WHERE is_active = 1 ORDER BY code ASC`,
              [],
              (err, rows) => (err ? reject2(err) : resolve2(rows || []))
            );
          });

          const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
          const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
          const currencyCol = useFunctional ? 'je.functional_currency' : 'je.currency';

          const rows = [];
          for (const acc of accounts) {
            const t = String(acc.type).toUpperCase();
            if (t !== 'REVENUE' && t !== 'EXPENSE') continue;
            const sums = await new Promise((resolve2, reject2) => {
              db.get(
                `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
                 FROM accounting_journal_lines jl
                 JOIN accounting_journal_entries je ON jl.entry_id = je.id
                 WHERE jl.account_code = ? AND ${currencyCol} = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)`,
                [acc.code, currency, from, to],
                (err, row) => (err ? reject2(err) : resolve2(row || { debit: 0, credit: 0 }))
              );
            });
            const side = (t === 'EXPENSE' || t === 'ASSET') ? 'DEBIT' : 'CREDIT';
            const periodTotal = side === 'DEBIT'
              ? (Number(sums.debit) - Number(sums.credit))
              : (Number(sums.credit) - Number(sums.debit));
            rows.push({
              type: t,
              code: acc.code,
              name: acc.name,
              period_total: Math.round(Number(periodTotal || 0) * 100) / 100,
              currency: useFunctional ? (await getFunctionalCurrency(db).catch(() => currency)) : currency,
              mode: useFunctional ? 'functional' : 'transaction',
              from,
              to
            });
          }
          db.close();
          resolve(rows);
        } catch (error) {
          reject(error);
        }
      });
    }

    case 'cash_flow': {
      const currency = String(filters.currency || 'EGP');
      const from = filters.from || (Array.isArray(filters.dateRange) && filters.dateRange[0]) || '1970-01-01T00:00:00.000Z';
      const to = filters.to || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || new Date().toISOString();
      return new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          const bankAccountRow = await new Promise((resolve2, reject2) => {
            db.get(`SELECT value FROM accounting_settings WHERE key = 'bank_account'`, [], (err, row) => (err ? reject2(err) : resolve2(row || null)));
          });
          const bankAccount = bankAccountRow?.value;
          if (!bankAccount) { db.close(); return reject(new Error('Accounting settings missing (bank_account)')); }

          const movements = await new Promise((resolve2, reject2) => {
            db.all(
              `SELECT je.id AS entry_id, je.source_type, je.source_id, je.description, je.posting_date,
                      jl.debit, jl.credit
               FROM accounting_journal_lines jl
               JOIN accounting_journal_entries je ON jl.entry_id = je.id
               WHERE jl.account_code = ? AND je.currency = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?)
               ORDER BY datetime(je.posting_date) ASC, je.id ASC`,
              [bankAccount, currency, from, to],
              (err, rows) => (err ? reject2(err) : resolve2(rows || []))
            );
          });

          let operatingInflows = 0, operatingOutflows = 0, otherInflows = 0, otherOutflows = 0;
          const details = [];
          for (const m of movements) {
            const amount = Number(m.debit || 0) - Number(m.credit || 0);
            let category = 'OTHER';
            let subtype = null;
            if (String(m.source_type || '').toUpperCase() === 'PAYMENT') {
              const pay = await new Promise((resolve2, reject2) => {
                db.get(`SELECT type FROM accounting_payments WHERE id = ?`, [m.source_id], (err, row) => (err ? reject2(err) : resolve2(row || null)));
              });
              const ptype = String(pay?.type || '').toUpperCase();
              category = 'OPERATING';
              subtype = ptype;
              if (amount >= 0) { operatingInflows += amount; } else { operatingOutflows += -amount; }
            } else {
              if (amount >= 0) { otherInflows += amount; } else { otherOutflows += -amount; }
            }
            details.push({
              entry_id: m.entry_id,
              date: m.posting_date,
              description: m.description,
              source_type: m.source_type,
              source_id: m.source_id,
              category,
              subtype,
              inflow: amount >= 0 ? amount : 0,
              outflow: amount < 0 ? -amount : 0,
              currency,
              from,
              to
            });
          }
          db.close();
          resolve(details);
        } catch (error) {
          reject(error);
        }
      });
    }
    case 'subledger_ap': {
      const supplierId = Number(filters.supplierId || filters.supplier_id);
      if (!Number.isFinite(supplierId) || supplierId <= 0) {
        throw new Error('supplier_id is required for subledger_ap export');
      }
      const from = filters.from || '1970-01-01T00:00:00.000Z';
      const to = filters.to || new Date().toISOString();
      const mode = String(filters.mode || 'functional').toLowerCase(); // 'functional' or 'txn'
      const currencyFilter = filters.currency ? String(filters.currency) : null;

      return new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          const apAccount = await getSetting(db, 'ap_account');
          if (!apAccount) { db.close(); return reject(new Error('Accounting setting ap_account missing')); }

          const useFunctional = mode !== 'txn';
          const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
          const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
          const curFilter = (!useFunctional && currencyFilter) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
          const curParam = (!useFunctional && currencyFilter) ? [currencyFilter] : [];

          const opening = await new Promise((resolve2, reject2) => {
            db.get(
              `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
               FROM accounting_journal_lines jl
               JOIN accounting_journal_entries je ON jl.entry_id = je.id
               WHERE jl.account_code = ? AND je.party_id = ? AND datetime(je.posting_date) < datetime(?) ${curFilter}`,
              [apAccount, supplierId, from, ...curParam],
              (err, row) => (err ? reject2(err) : resolve2(row || { debit: 0, credit: 0 }))
            );
          });

          const rows = await new Promise((resolve2, reject2) => {
            db.all(
              `SELECT je.id AS entry_id, je.posting_date, je.currency, je.functional_currency, je.source_type, je.source_id, je.description,
                      ${debitCol} AS debit, ${creditCol} AS credit
               FROM accounting_journal_lines jl
               JOIN accounting_journal_entries je ON jl.entry_id = je.id
               WHERE jl.account_code = ? AND je.party_id = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}
               ORDER BY datetime(je.posting_date) ASC, je.id ASC, jl.id ASC`,
              [apAccount, supplierId, from, to, ...curParam],
              (err, r) => (err ? reject2(err) : resolve2(r || []))
            );
          });

          // Compute running balance (AP liability: credit increases balance)
          const openingBalance = Number(opening.credit || 0) - Number(opening.debit || 0);
          let running = openingBalance;
          const data = rows.map(m => {
            const delta = Number(m.credit || 0) - Number(m.debit || 0);
            running += delta;
            return {
              entry_id: m.entry_id,
              posting_date: m.posting_date,
              currency: useFunctional ? (m.functional_currency || (currencyFilter || '')) : m.currency,
              source_type: m.source_type,
              source_id: m.source_id,
              description: m.description,
              debit: Number(m.debit || 0),
              credit: Number(m.credit || 0),
              running_balance: Math.round(running * 100) / 100
            };
          });

          db.close();
          resolve(data);
        } catch (error) {
          reject(error);
        }
      });
    }

    case 'subledger_ar': {
      const customerName = String(filters.customerName || filters.customer_name || '').trim();
      if (!customerName) {
        throw new Error('customer_name is required for subledger_ar export');
      }
      const from = filters.from || '1970-01-01T00:00:00.000Z';
      const to = filters.to || new Date().toISOString();
      const mode = String(filters.mode || 'functional').toLowerCase();
      const currencyFilter = filters.currency ? String(filters.currency) : null;

      return new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          const arAccount = await getSetting(db, 'ar_account');
          if (!arAccount) { db.close(); return reject(new Error('Accounting setting ar_account missing')); }

          const useFunctional = mode !== 'txn';
          const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
          const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
          const curFilter = (!useFunctional && currencyFilter) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
          const curParam = (!useFunctional && currencyFilter) ? [currencyFilter] : [];

          const opening = await new Promise((resolve2, reject2) => {
            db.get(
              `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
               FROM accounting_journal_lines jl
               JOIN accounting_journal_entries je ON jl.entry_id = je.id
               LEFT JOIN accounting_sales_invoices si ON (je.source_type = 'SALES_INVOICE' AND je.source_id = si.id)
               LEFT JOIN accounting_payments p ON (je.source_type = 'PAYMENT' AND je.source_id = p.id)
               WHERE jl.account_code = ? AND datetime(je.posting_date) < datetime(?) ${curFilter}
                 AND (
                   (je.source_type = 'SALES_INVOICE' AND si.customer_name = ?)
                   OR (je.source_type = 'PAYMENT' AND UPPER(p.type) = 'CLIENT' AND p.customer_name = ?)
                 )`,
              [arAccount, from, ...curParam, customerName, customerName],
              (err, row) => (err ? reject2(err) : resolve2(row || { debit: 0, credit: 0 }))
            );
          });

          const rows = await new Promise((resolve2, reject2) => {
            db.all(
              `SELECT je.id AS entry_id, je.posting_date, je.currency, je.functional_currency, je.source_type, je.source_id, je.description,
                      COALESCE(si.customer_name, p.customer_name) AS customer_name,
                      ${debitCol} AS debit, ${creditCol} AS credit
               FROM accounting_journal_lines jl
               JOIN accounting_journal_entries je ON jl.entry_id = je.id
               LEFT JOIN accounting_sales_invoices si ON (je.source_type = 'SALES_INVOICE' AND je.source_id = si.id)
               LEFT JOIN accounting_payments p ON (je.source_type = 'PAYMENT' AND je.source_id = p.id)
               WHERE jl.account_code = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilter}
                 AND (
                   (je.source_type = 'SALES_INVOICE' AND si.customer_name = ?)
                   OR (je.source_type = 'PAYMENT' AND UPPER(p.type) = 'CLIENT' AND p.customer_name = ?)
                 )
               ORDER BY datetime(je.posting_date) ASC, je.id ASC, jl.id ASC`,
              [arAccount, from, to, ...curParam, customerName, customerName],
              (err, r) => (err ? reject2(err) : resolve2(r || []))
            );
          });

          // Compute running balance (AR asset: debit increases balance)
          const openingBalance = Number(opening.debit || 0) - Number(opening.credit || 0);
          let running = openingBalance;
          const data = rows.map(m => {
            const delta = Number(m.debit || 0) - Number(m.credit || 0);
            running += delta;
            return {
              entry_id: m.entry_id,
              posting_date: m.posting_date,
              currency: useFunctional ? (m.functional_currency || (currencyFilter || '')) : m.currency,
              customer_name: m.customer_name,
              source_type: m.source_type,
              source_id: m.source_id,
              description: m.description,
              debit: Number(m.debit || 0),
              credit: Number(m.credit || 0),
              running_balance: Math.round(running * 100) / 100
            };
          });

          db.close();
          resolve(data);
        } catch (error) {
          reject(error);
        }
      });
    }

    case 'materials':
      query = `
        SELECT m.*, c.name as category_name, sc.name as subcategory_name
        FROM materials m
        LEFT JOIN categories c ON m.category_id = c.id
        LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
        WHERE 1=1
      `;

      if (filters.categoryId) {
        query += ' AND m.category_id = ?';
        params.push(filters.categoryId);
      }

      if (filters.subcategoryId) {
        query += ' AND m.subcategory_id = ?';
        params.push(filters.subcategoryId);
      }

      if (filters.minCost) {
        query += ' AND m.current_cost >= ?';
        params.push(filters.minCost);
      }

      if (filters.maxCost) {
        query += ' AND m.current_cost <= ?';
        params.push(filters.maxCost);
      }

      query += ' ORDER BY m.name';
      break;

    case 'boms':
      query = `
        SELECT b.*, bi.*, m.name as material_name, m.current_cost as unit_cost,
               (bi.quantity * m.current_cost) as total_cost
        FROM bom_models b
        LEFT JOIN bom_items bi ON b.id = bi.bom_id
        LEFT JOIN materials m ON bi.material_id = m.id
        WHERE 1=1
      `;

      if (filters.bomId) {
        query += ' AND b.id = ?';
        params.push(filters.bomId);
      }

      query += ' ORDER BY b.name, bi.id';
      break;

    case 'orders':
      query = `
        SELECT o.*, oi.*, m.name as material_name
        FROM orders o
        LEFT JOIN order_items oi ON o.id = oi.order_id
        LEFT JOIN materials m ON oi.material_id = m.id
        WHERE 1=1
      `;

      if (filters.status) {
        query += ' AND o.status = ?';
        params.push(filters.status);
      }

      if (filters.dateFrom) {
        query += ' AND o.order_date >= ?';
        params.push(filters.dateFrom);
      }

      if (filters.dateTo) {
        query += ' AND o.order_date <= ?';
        params.push(filters.dateTo);
      }

      query += ' ORDER BY o.order_date DESC';
      break;

    default:
      throw new Error(`Unsupported export type: ${type}`);
  }

  return new Promise(async (resolve, reject) => {
    try {
      const db = await getDatabase();
      db.all(query, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows || []);
        }
        db.close();
      });
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * Generate CSV export
 */
async function generateCSVExport(data, template, options) {
  const formattedData = templateManager.applyFormatting(data, template, 'csv');

  let csv = template.headers.join(',') + '\n';

  formattedData.forEach(row => {
    const values = template.fields.map(field => {
      const value = row[field] || '';
      // Escape commas and quotes in CSV
      return typeof value === 'string' && (value.includes(',') || value.includes('"'))
        ? `"${value.replace(/"/g, '""')}"`
        : value;
    });
    csv += values.join(',') + '\n';
  });

  const buffer = Buffer.from(csv, 'utf8');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  return {
    buffer,
    filename: `${template.name.replace(/\s+/g, '_')}_${timestamp}.csv`,
    contentType: 'text/csv',
    size: buffer.length
  };
}

/**
 * Generate Excel export
 */
async function generateExcelExport(data, template, options) {
  const workbook = new ExcelJS.Workbook();

  // Set workbook properties
  workbook.creator = 'BOM System';
  workbook.created = new Date();

  // For Excel, keep raw data types to allow proper numFmt/date handling
  const formattedData = Array.isArray(data) ? data : [];

  // Create sheets based on template
  template.sheets.forEach(sheetConfig => {
    const worksheet = workbook.addWorksheet(sheetConfig.name);

    // Add headers
    worksheet.addRow(sheetConfig.headers);

    // Style headers if formatting is specified
    if (template.formatting?.styles?.header) {
      const headerRow = worksheet.getRow(1);
      const headerStyle = template.formatting.styles.header;
      // Convert simple style to ExcelJS font/fill
      const bgHex = (headerStyle.backgroundColor || '#4472C4').replace('#', '').toUpperCase();
      const fontHex = (headerStyle.fontColor || '#FFFFFF').replace('#', '').toUpperCase();
      const bgArgb = bgHex.length === 6 ? `FF${bgHex}` : bgHex;
      const fontArgb = fontHex.length === 6 ? `FF${fontHex}` : fontHex;
      headerRow.eachCell(cell => {
        cell.font = { bold: true, color: { argb: fontArgb } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });
    }

    // Add data rows
    formattedData.forEach(row => {
      const values = sheetConfig.fields.map(field => {
        const v = row[field];
        return v === null || v === undefined ? '' : v;
      });
      worksheet.addRow(values);
    });

    // Apply numeric formatting per column based on template formatting
    const currencyFields = Array.isArray(template.formatting?.currency) ? template.formatting.currency : [];
    const numberFormatCurrency = template.formatting?.styles?.currency?.numberFormat || '$#,##0.00';
    const dateFields = Array.isArray(template.formatting?.date) ? template.formatting.date : [];
    const dateNumberFormat = template.formatting?.styles?.date?.numberFormat || 'mm/dd/yyyy';
    // Map fields to columns
    sheetConfig.fields.forEach((field, idx) => {
      const col = worksheet.getColumn(idx + 1);
      if (currencyFields.includes(field)) {
        col.numFmt = numberFormatCurrency;
      }
      if (dateFields.includes(field)) {
        col.numFmt = dateNumberFormat;
      }
    });
    // Attempt to coerce date strings to Date objects for date columns
    if (dateFields.length > 0) {
      worksheet.eachRow((rowObj, rowNumber) => {
        if (rowNumber === 1) return; // skip header
        sheetConfig.fields.forEach((field, idx) => {
          if (dateFields.includes(field)) {
            const cell = rowObj.getCell(idx + 1);
            const val = cell.value;
            if (typeof val === 'string' && val) {
              const parsed = new Date(val);
              if (!isNaN(parsed.getTime())) {
                cell.value = parsed;
              }
            }
          }
        });
      });
    }

    // Auto-fit columns
    worksheet.columns.forEach(column => {
      column.width = Math.max(column.width || 10, 15);
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  return {
    buffer,
    filename: `${template.name.replace(/\s+/g, '_')}_${timestamp}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: buffer.length
  };
}

/**
 * Generate PDF export
 */
async function generatePDFExport(data, template, options) {
  const type = options?.type;
  const filters = options?.filters || {};
  const context = { type, filters, meta: {} };
  if (type === 'subledger_ap' || type === 'subledger_ar') {
    try {
      context.meta = await computeLedgerMeta(type, filters, data);
    } catch (_) {
      context.meta = {};
    }
  } else if (type === 'balance_sheet' || type === 'profit_loss' || type === 'cash_flow' || type === 'trial_balance') {
    try {
      context.meta = await computeStatementMeta(type, filters, data);
    } catch (_) {
      context.meta = {};
    }
  }
  const doc = new PDFDocument({
    layout: template.layout || 'portrait',
    margin: 50
  });

  const buffers = [];
  doc.on('data', buffers.push.bind(buffers));

  // Process template sections
  template.sections.forEach(section => {
    switch (section.type) {
      case 'header':
        addPDFHeader(doc, section, data, context);
        break;
      case 'summary':
        addPDFSummary(doc, section, data, context);
        break;
      case 'table':
        addPDFTable(doc, section, data);
        break;
      case 'ledger_table':
        addPDFLedgerTable(doc, section, data, context);
        break;
      case 'chart':
        addPDFChart(doc, section, data);
        break;
    }

    if (section.pageBreak) {
      doc.addPage();
    }
  });

  doc.end();

  return new Promise((resolve) => {
    doc.on('end', () => {
      const buffer = Buffer.concat(buffers);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

      resolve({
        buffer,
        filename: `${template.name.replace(/\s+/g, '_')}_${timestamp}.pdf`,
        contentType: 'application/pdf',
        size: buffer.length
      });
    });
  });
}

/**
 * GET /api/exports/materials/excel-with-images
 * Export materials list to Excel with embedded images
 */
router.get('/materials/excel-with-images', async (req, res) => {
  try {
    const maxWidthPx = Math.max(24, parseInt(req.query.maxWidth, 10) || 120);
    const maxHeightPx = Math.max(24, parseInt(req.query.maxHeight, 10) || 120);

    const db = await getDatabase();
    const query = `
      SELECT 
        m.id, m.name, m.brand, m.description, m.current_cost, m.purchase_unit, m.consumption_unit,
        m.stock_unit, m.issue_unit, m.bom_unit,
        m.purchase_pack_size, m.purchase_to_stock, m.issue_to_stock, m.bom_to_stock,
        m.unit_category, m.material_category, m.image_path, m.custom_conversions,
        c.name AS category_name, sc.name AS subcategory_name
      FROM materials m
      LEFT JOIN categories c ON m.category_id = c.id
      LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
      ORDER BY LOWER(m.name) ASC
    `;

    db.all(query, [], async (err, rows) => {
      if (err) {
        console.error('Error fetching materials for export:', err);
        db.close();
        return res.status(500).json({ error: 'Failed to fetch materials' });
      }

      try {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'BOM System';
        workbook.created = new Date();
        const ws = workbook.addWorksheet('Materials');

        const headers = [
          'ID', 'Name', 'Brand', 'Category', 'Subcategory', 'Current Cost (per purchase unit)',
          'Stock Unit', 'Purchase Unit', 'Issue Unit', 'BOM Unit',
          'Purchase to Stock', 'Issue to Stock', 'BOM to Stock',
          'Purchase Pack Size', 'Unit Category', 'Material Type',
          'Description', 'Custom Conversions (JSON)', 'Image'
        ];
        ws.addRow(headers);

        // Header styling
        const headerRow = ws.getRow(1);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } };
        headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

        // Column widths
        ws.columns = [
          { width: 8 },   // ID
          { width: 40 },  // Name
          { width: 20 },  // Brand
          { width: 20 },  // Category
          { width: 22 },  // Subcategory
          { width: 18 },  // Current Cost
          { width: 14 },  // Stock Unit
          { width: 14 },  // Purchase Unit
          { width: 14 },  // Issue Unit
          { width: 14 },  // BOM Unit
          { width: 16 },  // Purchase to Stock
          { width: 16 },  // Issue to Stock
          { width: 14 },  // BOM to Stock
          { width: 16 },  // Purchase Pack Size
          { width: 16 },  // Unit Category
          { width: 18 },  // Material Type
          { width: 50 },  // Description
          { width: 32 },  // Custom Conversions (JSON)
          { width: 25 },  // Image
        ];

        const uploadsDir = path.join(__dirname, '..', 'uploads');
        const imageColIndex = 19; // 1-based column index for Image (shifted +1 for Material Type)

        // Start adding data rows from row 2
        for (const [idx, row] of rows.entries()) {
          // Parse custom conversions if present
          let customConversions = {};
          try {
            customConversions = row.custom_conversions ? JSON.parse(row.custom_conversions) : {};
          } catch (_) {
            customConversions = {};
          }

          const excelRow = ws.addRow([
            row.id,
            row.name || '',
            row.brand || '',
            row.category_name || '',
            row.subcategory_name || '',
            row.current_cost != null ? Number(row.current_cost) : '',
            row.stock_unit || row.consumption_unit || '',
            formatUnitName(row.purchase_unit || '', customConversions),
            row.issue_unit || '',
            row.bom_unit || '',
            row.purchase_to_stock != null ? Number(row.purchase_to_stock) : 1,
            row.issue_to_stock != null ? Number(row.issue_to_stock) : 1,
            row.bom_to_stock != null ? Number(row.bom_to_stock) : 1,
            row.purchase_pack_size != null ? Number(row.purchase_pack_size) : '',
            row.unit_category || '',
            row.material_category || 'PRODUCTION',
            row.description || '',
            row.custom_conversions || '',
            '' // Image placeholder
          ]);

          // Currency format for Current Cost (now column 6)
          excelRow.getCell(6).numFmt = '$#,##0.00';
          // Give space for image thumbnail (points). We will adjust per image below.
          excelRow.height = Math.max(excelRow.height || 0, 80);

          // Try to embed image if available and supported (png/jpeg)
          const rel = (row.image_path || '').trim();
          if (rel && rel.startsWith('/uploads/')) {
            const filename = path.basename(rel);
            const full = path.join(uploadsDir, filename);
            const ext = path.extname(filename).toLowerCase();
            const supported = ext === '.png' || ext === '.jpg' || ext === '.jpeg';

            if (supported && fscore.existsSync(full)) {
              try {
                const imageId = workbook.addImage({
                  filename: full,
                  extension: ext.replace('.', '')
                });

                // If image-size is available, preserve aspect ratio within maxWidth/maxHeight in pixels
                if (imageSize) {
                  try {
                    const size = imageSize(full);
                    if (size && size.width && size.height) {
                      const scale = Math.min(maxWidthPx / size.width, maxHeightPx / size.height, 1);
                      const drawW = Math.max(1, Math.floor(size.width * scale));
                      const drawH = Math.max(1, Math.floor(size.height * scale));

                      // Convert pixel height to Excel row height (points). 1 pt ≈ 1.333 px at 96 DPI => points = px * 0.75
                      const rowPoints = Math.ceil(drawH * 0.75) + 6; // small padding
                      excelRow.height = Math.max(excelRow.height || 0, rowPoints);

                      // Anchor at top-left of the image cell with pixel extents
                      const currentRowZero = excelRow.number - 1;
                      const tl = { col: imageColIndex - 1 + 0.15, row: currentRowZero + 0.15 };
                      ws.addImage(imageId, { tl, ext: { width: drawW, height: drawH } });
                    } else {
                      // Fallback to cell-fit if dimensions unavailable
                      const currentRowZero = excelRow.number - 1;
                      const tl = { col: imageColIndex - 1 + 0.1, row: currentRowZero + 0.1 };
                      const br = { col: imageColIndex - 1 + 0.9, row: currentRowZero + 0.9 };
                      ws.addImage(imageId, { tl, br });
                    }
                  } catch (dimErr) {
                    // Fallback to cell-fit if sizing fails
                    const currentRowZero = excelRow.number - 1;
                    const tl = { col: imageColIndex - 1 + 0.1, row: currentRowZero + 0.1 };
                    const br = { col: imageColIndex - 1 + 0.9, row: currentRowZero + 0.9 };
                    ws.addImage(imageId, { tl, br });
                  }
                } else {
                  // Fallback when image-size module isn't available
                  const currentRowZero = excelRow.number - 1;
                  const tl = { col: imageColIndex - 1 + 0.1, row: currentRowZero + 0.1 };
                  const br = { col: imageColIndex - 1 + 0.9, row: currentRowZero + 0.9 };
                  ws.addImage(imageId, { tl, br });
                }
              } catch (e) {
                console.warn('Failed to embed image for material', row.id, e.message);
                // Fallback: write the image path as text
                excelRow.getCell(imageColIndex).value = rel;
              }
            } else if (ext === '.webp' && fscore.existsSync(full) && sharp) {
              // Convert WebP to PNG in-memory and embed
              try {
                const pngBuffer = await sharp(full).png().toBuffer();
                const metadata = await sharp(full).metadata();
                const imageId = workbook.addImage({ buffer: pngBuffer, extension: 'png' });

                const size = metadata && metadata.width && metadata.height
                  ? { width: metadata.width, height: metadata.height }
                  : null;

                if (size) {
                  const scale = Math.min(maxWidthPx / size.width, maxHeightPx / size.height, 1);
                  const drawW = Math.max(1, Math.floor(size.width * scale));
                  const drawH = Math.max(1, Math.floor(size.height * scale));
                  const rowPoints = Math.ceil(drawH * 0.75) + 6;
                  excelRow.height = Math.max(excelRow.height || 0, rowPoints);
                  const currentRowZero = excelRow.number - 1;
                  const tl = { col: imageColIndex - 1 + 0.15, row: currentRowZero + 0.15 };
                  ws.addImage(imageId, { tl, ext: { width: drawW, height: drawH } });
                } else {
                  const currentRowZero = excelRow.number - 1;
                  const tl = { col: imageColIndex - 1 + 0.1, row: currentRowZero + 0.1 };
                  const br = { col: imageColIndex - 1 + 0.9, row: currentRowZero + 0.9 };
                  ws.addImage(imageId, { tl, br });
                }
              } catch (convErr) {
                console.warn('WebP conversion failed for material', row.id, convErr.message);
                excelRow.getCell(imageColIndex).value = rel || '';
              }
            } else {
              // Unsupported format or missing file: write path
              excelRow.getCell(imageColIndex).value = rel || '';
            }
          }
        }

        // Freeze header row
        ws.views = [{ state: 'frozen', ySplit: 1 }];

        const buffer = await workbook.xlsx.writeBuffer();
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `materials_with_images_${ts}.xlsx`;

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(Buffer.from(buffer));
      } catch (e) {
        console.error('Error generating materials Excel with images:', e);
        res.status(500).json({ error: 'Failed to generate Excel' });
      } finally {
        db.close();
      }
    });
  } catch (error) {
    console.error('Export route error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * Add header section to PDF
 */
function addPDFHeader(doc, section, data, context) {
  doc.fontSize(20).text(section.title, { align: 'center' });

  if (section.subtitle) {
    let subtitle = section.subtitle.replace('{date}', new Date().toLocaleDateString());

    if (context && context.meta) {
      const tokens = {
        '{from}': context.meta.from || '',
        '{to}': context.meta.to || '',
        '{as_of}': context.meta.as_of || '',
        '{counterparty_label}': context.meta.counterparty_label || '',
        '{counterparty}': context.meta.counterparty || '',
        '{currency}': context.meta.currency || '',
        '{mode}': context.meta.mode || ''
      };
      Object.entries(tokens).forEach(([k, v]) => {
        subtitle = subtitle.replace(new RegExp(k, 'g'), String(v));
      });
    }

    doc.fontSize(12).text(subtitle, { align: 'center' });
  }

  doc.moveDown(2);
}

/**
 * Add summary section to PDF
 */
function addPDFSummary(doc, section, data, context) {
  doc.fontSize(16).text(section.title);
  doc.moveDown();

  const metrics = Array.isArray(section.metrics) ? section.metrics : [];
  const meta = context?.meta || {};
  const hasContextMetrics = metrics.some(m => meta[m] !== undefined);

  if (hasContextMetrics) {
    const amountKeys = new Set([
      'opening_balance', 'closing_balance', 'total_debit', 'total_credit',
      'assets_total', 'liabilities_total', 'equity_total', 'liabilities_equity_total',
      'revenue_total', 'expense_total', 'net_income',
      'operating_inflows', 'operating_outflows', 'other_inflows', 'other_outflows', 'net_change'
    ]);
    metrics.forEach(metric => {
      let value = meta[metric];
      if (value === undefined) value = '';
      const isAmount = amountKeys.has(metric) || /(_total|_amount)$/i.test(metric);
      const formatted = typeof value === 'number' && isAmount ? Number(value || 0).toFixed(2) : String(value);
      const label = metric.replace(/_/g, ' ').toUpperCase();
      doc.fontSize(12).text(`${label}: ${formatted}`);
    });
  } else {
    // Fallback: generic materials summary
    const materialsMetrics = {
      total_materials: data.length,
      total_categories: new Set(data.map(item => item.category_name)).size,
      average_cost: data.length ? data.reduce((sum, item) => sum + (item.current_cost || 0), 0) / data.length : 0,
      total_value: data.reduce((sum, item) => sum + (item.current_cost || 0), 0)
    };

    metrics.forEach(metric => {
      const value = materialsMetrics[metric] || 0;
      const formattedValue = metric.includes('cost') || metric.includes('value')
        ? `$${value.toFixed(2)}`
        : value.toString();

      doc.fontSize(12).text(`${metric.replace(/_/g, ' ').toUpperCase()}: ${formattedValue}`);
    });
  }

  doc.moveDown(2);
}

/**
 * Add table section to PDF
 */
function addPDFTable(doc, section, data) {
  doc.fontSize(14).text(section.title);
  doc.moveDown();

  // Simple table implementation
  let tableData = Array.isArray(data) ? data.slice(0, 20) : [];
  // Allow section.filter to select a property from data object
  if (!Array.isArray(data) && data && typeof data === 'object' && section.filter && Array.isArray(data[section.filter])) {
    tableData = data[section.filter].slice(0, 20);
  }

  tableData.forEach(row => {
    const line = section.columns.map(col => row[col] || '').join(' | ');
    doc.fontSize(10).text(line);
  });

  doc.moveDown(2);
}

/**
 * Add ledger table section to PDF with pagination
 */
function addPDFLedgerTable(doc, section, data, context) {
  doc.fontSize(14).text(section.title);
  doc.moveDown();

  const columns = Array.isArray(section.columns) ? section.columns : [];
  const lineHeight = 12;

  const printHeader = () => {
    doc.fontSize(10).text(columns.join(' | '));
    doc.moveDown(0.5);
  };

  printHeader();

  data.forEach(row => {
    const values = columns.map(col => {
      let v = row[col];
      if (col === 'posting_date' && v) {
        try { v = new Date(v).toISOString().slice(0, 10); } catch (_) { }
      }
      if (['debit', 'credit', 'running_balance'].includes(col)) {
        v = (Number(v || 0)).toFixed(2);
      }
      return v ?? '';
    });
    const text = values.join(' | ');

    if (doc.y > doc.page.height - doc.page.margins.bottom - lineHeight) {
      doc.addPage();
      printHeader();
    }
    doc.fontSize(9).text(text);
  });

  doc.moveDown(2);
}

/**
 * Add chart section to PDF
 */
function addPDFChart(doc, section, data) {
  doc.fontSize(14).text(section.title);
  doc.moveDown();

  try {
    // Generate chart data based on section configuration
    const chartData = generateChartData(data, section);

    if (!chartData || chartData.length === 0) {
      doc.fontSize(10).text('No data available for chart');
      doc.moveDown(2);
      return;
    }

    // Create a simple text-based chart for PDF
    switch (section.chartType) {
      case 'pie':
        addPieChartText(doc, chartData, section);
        break;
      case 'bar':
        addBarChartText(doc, chartData, section);
        break;
      case 'line':
        addLineChartText(doc, chartData, section);
        break;
      default:
        addBarChartText(doc, chartData, section);
    }
  } catch (error) {
    console.error('Error generating chart:', error);
    doc.fontSize(10).text('Error generating chart data');
  }

  doc.moveDown(2);
}

/**
 * Compute ledger meta information for AP/AR subledger reports
 */
async function computeLedgerMeta(type, filters, dataRows) {
  const db = await getDatabase();
  const mode = String(filters.mode || 'functional').toLowerCase();
  const useFunctional = mode !== 'txn';
  const currencyFilter = filters.currency ? String(filters.currency) : null;

  let opening_balance = 0;
  let closing_balance = 0;
  let total_debit = 0;
  let total_credit = 0;
  const movements_count = Array.isArray(dataRows) ? dataRows.length : 0;
  let currency = useFunctional ? (await getFunctionalCurrency(db).catch(() => null)) || '' : (currencyFilter || (dataRows[0]?.currency || ''));
  let counterparty_label = type === 'subledger_ap' ? 'Supplier' : 'Customer';
  let counterparty = '';
  const from = filters.from || '1970-01-01';
  const to = filters.to || new Date().toISOString().slice(0, 10);

  if (type === 'subledger_ap') {
    const supplierId = Number(filters.supplierId || filters.supplier_id);
    counterparty = String(supplierId || '').trim();
    try {
      const s = await new Promise((resolve, reject) => {
        db.get('SELECT name FROM suppliers WHERE id = ?', [supplierId], (err, row) => err ? reject(err) : resolve(row || null));
      });
      if (s && s.name) counterparty = s.name;
    } catch (_) { }

    const apAccount = await getSetting(db, 'ap_account');
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
    const curFilterSql = (!useFunctional && currencyFilter) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
    const curParam = (!useFunctional && currencyFilter) ? [currencyFilter] : [];

    const opening = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND je.party_id = ? AND datetime(je.posting_date) < datetime(?) ${curFilterSql}`,
        [apAccount, supplierId, filters.from || '1970-01-01T00:00:00.000Z', ...curParam],
        (err, row) => err ? reject(err) : resolve(row || { debit: 0, credit: 0 })
      );
    });
    opening_balance = Number(opening.credit || 0) - Number(opening.debit || 0);

    const period = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         WHERE jl.account_code = ? AND je.party_id = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilterSql}`,
        [apAccount, supplierId, filters.from || '1970-01-01T00:00:00.000Z', filters.to || new Date().toISOString(), ...curParam],
        (err, row) => err ? reject(err) : resolve(row || { debit: 0, credit: 0 })
      );
    });

    total_debit = Number(period.debit || 0);
    total_credit = Number(period.credit || 0);
    closing_balance = Math.round((opening_balance + (total_credit - total_debit)) * 100) / 100;
  } else {
    const customerName = String(filters.customerName || filters.customer_name || '').trim();
    counterparty = customerName;

    const arAccount = await getSetting(db, 'ar_account');
    const debitCol = useFunctional ? 'jl.functional_debit' : 'jl.debit';
    const creditCol = useFunctional ? 'jl.functional_credit' : 'jl.credit';
    const curFilterSql = (!useFunctional && currencyFilter) ? 'AND UPPER(je.currency) = UPPER(?)' : '';
    const curParam = (!useFunctional && currencyFilter) ? [currencyFilter] : [];

    const opening = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         LEFT JOIN accounting_sales_invoices si ON (je.source_type = 'SALES_INVOICE' AND je.source_id = si.id)
         LEFT JOIN accounting_payments p ON (je.source_type = 'PAYMENT' AND je.source_id = p.id)
         WHERE jl.account_code = ? AND datetime(je.posting_date) < datetime(?) ${curFilterSql}
           AND (
             (je.source_type = 'SALES_INVOICE' AND si.customer_name = ?)
             OR (je.source_type = 'PAYMENT' AND UPPER(p.type) = 'CLIENT' AND p.customer_name = ?)
           )`,
        [arAccount, filters.from || '1970-01-01T00:00:00.000Z', ...curParam, customerName, customerName],
        (err, row) => err ? reject(err) : resolve(row || { debit: 0, credit: 0 })
      );
    });
    opening_balance = Number(opening.debit || 0) - Number(opening.credit || 0);

    const period = await new Promise((resolve, reject) => {
      db.get(
        `SELECT COALESCE(SUM(${debitCol}),0) AS debit, COALESCE(SUM(${creditCol}),0) AS credit
         FROM accounting_journal_lines jl
         JOIN accounting_journal_entries je ON jl.entry_id = je.id
         LEFT JOIN accounting_sales_invoices si ON (je.source_type = 'SALES_INVOICE' AND je.source_id = si.id)
         LEFT JOIN accounting_payments p ON (je.source_type = 'PAYMENT' AND je.source_id = p.id)
         WHERE jl.account_code = ? AND datetime(je.posting_date) BETWEEN datetime(?) AND datetime(?) ${curFilterSql}
           AND (
             (je.source_type = 'SALES_INVOICE' AND si.customer_name = ?)
             OR (je.source_type = 'PAYMENT' AND UPPER(p.type) = 'CLIENT' AND p.customer_name = ?)
           )`,
        [arAccount, filters.from || '1970-01-01T00:00:00.000Z', filters.to || new Date().toISOString(), ...curParam, customerName, customerName],
        (err, row) => err ? reject(err) : resolve(row || { debit: 0, credit: 0 })
      );
    });

    total_debit = Number(period.debit || 0);
    total_credit = Number(period.credit || 0);
    closing_balance = Math.round((opening_balance + (total_debit - total_credit)) * 100) / 100;
  }

  db.close();

  return {
    opening_balance: Math.round(opening_balance * 100) / 100,
    closing_balance: Math.round(closing_balance * 100) / 100,
    total_debit: Math.round(total_debit * 100) / 100,
    total_credit: Math.round(total_credit * 100) / 100,
    movements_count,
    currency: currency || '',
    mode: useFunctional ? 'functional' : 'transaction',
    counterparty_label,
    counterparty,
    from: typeof from === 'string' ? from : '',
    to: typeof to === 'string' ? to : ''
  };
}

// Compute summary meta for financial statements
async function computeStatementMeta(type, filters, dataRows) {
  const meta = {};
  if (type === 'balance_sheet') {
    const as_of = filters.as_of || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || filters.to || new Date().toISOString().slice(0, 10);
    let assets_total = 0, liabilities_total = 0, equity_total = 0;
    let currency = '', mode = '';
    for (const r of (Array.isArray(dataRows) ? dataRows : [])) {
      if (!currency) currency = r.currency || '';
      if (!mode) mode = r.mode || '';
      const t = String(r.section || '').toUpperCase();
      const val = Number(r.closing_balance || 0);
      if (t === 'ASSET') assets_total += val;
      else if (t === 'LIABILITY') liabilities_total += val;
      else if (t === 'EQUITY') equity_total += val;
    }
    meta.assets_total = Math.round(assets_total * 100) / 100;
    meta.liabilities_total = Math.round(liabilities_total * 100) / 100;
    meta.equity_total = Math.round(equity_total * 100) / 100;
    meta.liabilities_equity_total = Math.round((liabilities_total + equity_total) * 100) / 100;
    meta.balanced = Math.abs(meta.assets_total - meta.liabilities_equity_total) < 0.005;
    meta.currency = currency;
    meta.mode = mode || (String(filters.mode || 'functional').toLowerCase() !== 'txn' ? 'functional' : 'transaction');
    meta.as_of = as_of;
  } else if (type === 'profit_loss') {
    const from = filters.from || (Array.isArray(filters.dateRange) && filters.dateRange[0]) || '1970-01-01';
    const to = filters.to || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || new Date().toISOString().slice(0, 10);
    let revenue_total = 0, expense_total = 0;
    let currency = '', mode = '';
    for (const r of (Array.isArray(dataRows) ? dataRows : [])) {
      if (!currency) currency = r.currency || '';
      if (!mode) mode = r.mode || '';
      const t = String(r.type || '').toUpperCase();
      const val = Number(r.period_total || 0);
      if (t === 'REVENUE') revenue_total += val;
      else if (t === 'EXPENSE') expense_total += val;
    }
    meta.revenue_total = Math.round(revenue_total * 100) / 100;
    meta.expense_total = Math.round(expense_total * 100) / 100;
    meta.net_income = Math.round((revenue_total - expense_total) * 100) / 100;
    meta.currency = currency;
    meta.mode = mode || (String(filters.mode || 'functional').toLowerCase() !== 'txn' ? 'functional' : 'transaction');
    meta.from = from;
    meta.to = to;
  } else if (type === 'cash_flow') {
    const from = filters.from || (Array.isArray(filters.dateRange) && filters.dateRange[0]) || '1970-01-01';
    const to = filters.to || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || new Date().toISOString().slice(0, 10);
    let operating_inflows = 0, operating_outflows = 0, other_inflows = 0, other_outflows = 0;
    let currency = '';
    for (const r of (Array.isArray(dataRows) ? dataRows : [])) {
      if (!currency) currency = r.currency || '';
      operating_inflows += Number(r.category === 'OPERATING' ? r.inflow || 0 : 0);
      operating_outflows += Number(r.category === 'OPERATING' ? r.outflow || 0 : 0);
      other_inflows += Number(r.category !== 'OPERATING' ? r.inflow || 0 : 0);
      other_outflows += Number(r.category !== 'OPERATING' ? r.outflow || 0 : 0);
    }
    meta.operating_inflows = Math.round(operating_inflows * 100) / 100;
    meta.operating_outflows = Math.round(operating_outflows * 100) / 100;
    meta.other_inflows = Math.round(other_inflows * 100) / 100;
    meta.other_outflows = Math.round(other_outflows * 100) / 100;
    meta.net_change = Math.round(((operating_inflows + other_inflows) - (operating_outflows + other_outflows)) * 100) / 100;
    meta.currency = currency;
    meta.from = from;
    meta.to = to;
  } else if (type === 'trial_balance') {
    const from = filters.from || (Array.isArray(filters.dateRange) && filters.dateRange[0]) || '1970-01-01';
    const to = filters.to || (Array.isArray(filters.dateRange) && filters.dateRange[1]) || new Date().toISOString().slice(0, 10);
    let total_debit = 0, total_credit = 0;
    let currency = '', mode = '';
    for (const r of (Array.isArray(dataRows) ? dataRows : [])) {
      if (!currency) currency = r.currency || '';
      if (!mode) mode = r.mode || '';
      total_debit += Number(r.total_debit || 0);
      total_credit += Number(r.total_credit || 0);
    }
    meta.total_debit = Math.round(total_debit * 100) / 100;
    meta.total_credit = Math.round(total_credit * 100) / 100;
    meta.difference = Math.round(Math.abs(total_debit - total_credit) * 100) / 100;
    meta.balanced = Math.abs(total_debit - total_credit) < 0.005;
    meta.currency = currency;
    meta.mode = mode || (String(filters.mode || 'functional').toLowerCase() !== 'txn' ? 'functional' : 'transaction');
    meta.from = from;
    meta.to = to;
  }
  return meta;
}
/**
 * Generate chart data based on section configuration
 */
function generateChartData(data, section) {
  if (!data || data.length === 0) return [];

  switch (section.data) {
    case 'cost_by_category':
      return generateCostByCategoryData(data);
    case 'value_by_category':
      return generateValueByCategoryData(data);
    case 'quantity_by_supplier':
      return generateQuantityBySupplierData(data);
    case 'orders_by_status':
      return generateOrdersByStatusData(data);
    default:
      return generateCostByCategoryData(data);
  }
}

/**
 * Generate cost by category data
 */
function generateCostByCategoryData(data) {
  const categoryTotals = {};

  data.forEach(item => {
    const category = item.category_name || 'Unknown';
    const cost = parseFloat(item.current_cost) || 0;
    categoryTotals[category] = (categoryTotals[category] || 0) + cost;
  });

  return Object.entries(categoryTotals)
    .map(([category, total]) => ({ label: category, value: total }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10); // Top 10 categories
}

/**
 * Generate value by category data
 */
function generateValueByCategoryData(data) {
  const categoryTotals = {};

  data.forEach(item => {
    const category = item.category_name || 'Unknown';
    const value = parseFloat(item.total_value || item.current_cost) || 0;
    categoryTotals[category] = (categoryTotals[category] || 0) + value;
  });

  return Object.entries(categoryTotals)
    .map(([category, total]) => ({ label: category, value: total }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
}

/**
 * Generate quantity by supplier data
 */
function generateQuantityBySupplierData(data) {
  const supplierTotals = {};

  data.forEach(item => {
    const supplier = item.supplier || 'Unknown';
    const quantity = parseFloat(item.quantity) || 1;
    supplierTotals[supplier] = (supplierTotals[supplier] || 0) + quantity;
  });

  return Object.entries(supplierTotals)
    .map(([supplier, total]) => ({ label: supplier, value: total }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
}

/**
 * Generate orders by status data
 */
function generateOrdersByStatusData(data) {
  const statusCounts = {};

  data.forEach(item => {
    const status = item.status || 'Unknown';
    statusCounts[status] = (statusCounts[status] || 0) + 1;
  });

  return Object.entries(statusCounts)
    .map(([status, count]) => ({ label: status, value: count }));
}

/**
 * Add pie chart as text representation
 */
function addPieChartText(doc, chartData, section) {
  const total = chartData.reduce((sum, item) => sum + item.value, 0);

  doc.fontSize(12).text('Distribution:');
  doc.moveDown(0.5);

  chartData.forEach((item, index) => {
    const percentage = ((item.value / total) * 100).toFixed(1);
    const bar = '█'.repeat(Math.max(1, Math.floor(percentage / 5)));

    doc.fontSize(10).text(
      `${item.label.padEnd(20)} ${bar} ${percentage}% ($${item.value.toFixed(2)})`,
      { continued: false }
    );
  });
}

/**
 * Add bar chart as text representation
 */
function addBarChartText(doc, chartData, section) {
  const maxValue = Math.max(...chartData.map(item => item.value));

  doc.fontSize(12).text('Values:');
  doc.moveDown(0.5);

  chartData.forEach((item, index) => {
    const barLength = Math.max(1, Math.floor((item.value / maxValue) * 30));
    const bar = '█'.repeat(barLength);

    doc.fontSize(10).text(
      `${item.label.padEnd(20)} ${bar} ${item.value.toFixed(2)}`,
      { continued: false }
    );
  });
}

/**
 * Add line chart as text representation
 */
function addLineChartText(doc, chartData, section) {
  doc.fontSize(12).text('Trend Data:');
  doc.moveDown(0.5);

  chartData.forEach((item, index) => {
    const trend = index > 0 && chartData[index - 1]
      ? (item.value > chartData[index - 1].value ? '↗' : item.value < chartData[index - 1].value ? '↘' : '→')
      : '→';

    doc.fontSize(10).text(
      `${item.label.padEnd(20)} ${trend} ${item.value.toFixed(2)}`,
      { continued: false }
    );
  });
}

module.exports = router;

