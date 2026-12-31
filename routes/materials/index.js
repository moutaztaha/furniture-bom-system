/**
 * Materials Routes Index
 * Combines all materials sub-modules
 * 
 * Sub-modules:
 * - pricing.js: Price history, supplier pricing
 */

const express = require('express');
const router = express.Router();

// Import sub-modules
const pricingRouter = require('./pricing');

// Mount sub-routes
router.use('/', pricingRouter);

module.exports = {
    router,
    pricingRouter
};

