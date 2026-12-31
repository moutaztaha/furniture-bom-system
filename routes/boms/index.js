/**
 * BOMs Routes Index
 * Combines all BOM sub-modules into a single router
 * 
 * Sub-modules:
 * - versioning.js: Version control, comparison, history
 * - costing.js: Cost calculations, rollup, breakdown
 */

const express = require('express');
const router = express.Router();

// Import sub-modules
const versioningRouter = require('./versioning');
const costingRouter = require('./costing');

// Mount sub-routes
router.use('/', versioningRouter);  // Versioning routes (/:bomId/versions, etc.)
router.use('/', costingRouter);      // Costing routes (/:bomId/cost, etc.)

module.exports = {
    router,
    versioningRouter,
    costingRouter
};

