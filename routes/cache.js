const express = require('express');
const router = express.Router();
const { 
    getCacheStats, 
    clearAllCaches, 
    invalidateCache,
    invalidateMaterialsCache,
    invalidateInventoryCache,
    invalidateAnalyticsCache,
    invalidateSuppliersCache
} = require('../middleware/cache');

// Get cache statistics
router.get('/stats', async (req, res) => {
    try {
        const stats = getCacheStats();
        res.json({
            success: true,
            data: stats,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error getting cache stats:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get cache statistics'
        });
    }
});

// Clear all caches
router.post('/clear', async (req, res) => {
    try {
        clearAllCaches();
        res.json({
            success: true,
            message: 'All caches cleared successfully',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error clearing caches:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to clear caches'
        });
    }
});

// Invalidate specific cache pattern
router.post('/invalidate', async (req, res) => {
    try {
        const { pattern } = req.body;
        
        if (!pattern) {
            return res.status(400).json({
                success: false,
                error: 'Pattern is required'
            });
        }
        
        invalidateCache(pattern);
        res.json({
            success: true,
            message: `Cache entries matching pattern '${pattern}' invalidated`,
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error invalidating cache:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to invalidate cache'
        });
    }
});

// Invalidate materials cache
router.post('/invalidate/materials', async (req, res) => {
    try {
        invalidateMaterialsCache();
        res.json({
            success: true,
            message: 'Materials cache invalidated successfully',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error invalidating materials cache:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to invalidate materials cache'
        });
    }
});

// Invalidate inventory cache
router.post('/invalidate/inventory', async (req, res) => {
    try {
        invalidateInventoryCache();
        res.json({
            success: true,
            message: 'Inventory cache invalidated successfully',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error invalidating inventory cache:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to invalidate inventory cache'
        });
    }
});

// Invalidate analytics cache
router.post('/invalidate/analytics', async (req, res) => {
    try {
        invalidateAnalyticsCache();
        res.json({
            success: true,
            message: 'Analytics cache invalidated successfully',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error invalidating analytics cache:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to invalidate analytics cache'
        });
    }
});

// Invalidate suppliers cache
router.post('/invalidate/suppliers', async (req, res) => {
    try {
        invalidateSuppliersCache();
        res.json({
            success: true,
            message: 'Suppliers cache invalidated successfully',
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error invalidating suppliers cache:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to invalidate suppliers cache'
        });
    }
});

module.exports = router;

