/**
 * Accounting Routes Index
 * Combines all accounting sub-modules into a single router
 * 
 * Sub-modules:
 * - accounts.js: Chart of accounts management
 * - exchangeRates.js: Currency exchange rates
 * - invoices.js: Invoice management
 * - journalEntries.js: Journal entries and posting
 * 
 * The original accounting.js (135KB) is preserved for backward compatibility
 * but new features should be added to sub-modules.
 */

const express = require('express');
const router = express.Router();

// Import sub-modules
const accountsRouter = require('./accounts');
const exchangeRatesRouter = require('./exchangeRates');
const invoicesRouter = require('./invoices');
const journalEntriesRouter = require('./journalEntries');

// Mount sub-routes (using v2 prefix for gradual migration)
router.use('/accounts-v2', accountsRouter);
router.use('/exchange-rates-v2', exchangeRatesRouter);
router.use('/invoices-v2', invoicesRouter);
router.use('/journal-entries-v2', journalEntriesRouter);

// Re-export for gradual migration
module.exports = {
    router,
    accountsRouter,
    exchangeRatesRouter,
    invoicesRouter,
    journalEntriesRouter
};

