/**
 * Bulk Operations API Routes
 * Provides endpoints for batch operations on materials, orders, and BOMs
 */

const express = require('express');
const router = express.Router();
const bulkOperationsService = require('../services/bulkOperationsService');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');

// Bulk update materials
router.post('/materials/update',
    checkPermission('materials', 'update'),
    auditMiddleware('materials', 'bulk_update'),
    async (req, res) => {
        try {
            const { ids, updates } = req.body;

            if (!ids || !Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ error: 'ids array required' });
            }
            if (!updates || typeof updates !== 'object') {
                return res.status(400).json({ error: 'updates object required' });
            }

            const result = await bulkOperationsService.updateMaterials(ids, updates);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Bulk delete materials
router.post('/materials/delete',
    checkPermission('materials', 'delete'),
    auditMiddleware('materials', 'bulk_delete'),
    async (req, res) => {
        try {
            const { ids } = req.body;

            if (!ids || !Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ error: 'ids array required' });
            }

            const result = await bulkOperationsService.deleteMaterials(ids);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Bulk adjust inventory
router.post('/inventory/adjust',
    checkPermission('inventory', 'update'),
    auditMiddleware('inventory', 'bulk_adjust'),
    async (req, res) => {
        try {
            const { adjustments } = req.body;

            if (!adjustments || !Array.isArray(adjustments) || adjustments.length === 0) {
                return res.status(400).json({ error: 'adjustments array required' });
            }

            const result = await bulkOperationsService.adjustInventory(adjustments);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Bulk update order status
router.post('/orders/status',
    checkPermission('orders', 'update'),
    auditMiddleware('orders', 'bulk_status_update'),
    async (req, res) => {
        try {
            const { ids, status } = req.body;

            if (!ids || !Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ error: 'ids array required' });
            }
            if (!status) {
                return res.status(400).json({ error: 'status required' });
            }

            const result = await bulkOperationsService.updateOrderStatus(ids, status);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Bulk assign category
router.post('/category/assign',
    checkPermission('materials', 'update'),
    auditMiddleware('materials', 'bulk_category_assign'),
    async (req, res) => {
        try {
            const { entityType, ids, categoryId } = req.body;

            if (!entityType || !ids || !Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ error: 'entityType and ids array required' });
            }

            const result = await bulkOperationsService.assignCategory(entityType, ids, categoryId);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

// Get items for export
router.post('/export',
    async (req, res) => {
        try {
            const { entityType, ids } = req.body;

            if (!entityType || !ids || !Array.isArray(ids) || ids.length === 0) {
                return res.status(400).json({ error: 'entityType and ids array required' });
            }

            const result = await bulkOperationsService.getItemsForExport(entityType, ids);
            res.json(result);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
);

module.exports = router;

