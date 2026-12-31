/**
 * Cost Variance API Routes
 * Endpoints for tracking estimated vs actual costs
 */

const express = require('express');
const router = express.Router();
const costVarianceService = require('../services/costVarianceService');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');

// Record an estimate
router.post('/estimate',
    checkPermission('accounting', 'update'),
    auditMiddleware('accounting', 'record_estimate'),
    async (req, res) => {
        try {
            const { entityType, entityId, estimatedCost, breakdown } = req.body;

            if (!entityType || !entityId || estimatedCost === undefined) {
                return res.status(400).json({ error: 'entityType, entityId, and estimatedCost required' });
            }

            const result = await costVarianceService.recordEstimate(entityType, entityId, estimatedCost, breakdown);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Record an actual cost
router.post('/actual',
    checkPermission('accounting', 'update'),
    auditMiddleware('accounting', 'record_actual_cost'),
    async (req, res) => {
        try {
            const { entityType, entityId, actualCost, category, description } = req.body;

            if (!entityType || !entityId || actualCost === undefined || !category) {
                return res.status(400).json({ error: 'entityType, entityId, actualCost, and category required' });
            }

            const result = await costVarianceService.recordActualCost(entityType, entityId, actualCost, category, description);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Get variance report for an entity
router.get('/report/:entityType/:entityId',
    auditMiddleware('accounting', 'read'),
    async (req, res) => {
        try {
            const { entityType, entityId } = req.params;
            const result = await costVarianceService.getVarianceReport(entityType, entityId);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Get variance summary
router.get('/summary/:entityType',
    auditMiddleware('accounting', 'read'),
    async (req, res) => {
        try {
            const { entityType } = req.params;
            const { dateFrom, dateTo } = req.query;
            const result = await costVarianceService.getVarianceSummary(entityType, dateFrom, dateTo);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

module.exports = router;

