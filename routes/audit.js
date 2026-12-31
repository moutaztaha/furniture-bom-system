/**
 * Audit API Routes
 * Provides access to audit logs and statistics
 */

const express = require('express');
const { auditLogger, AUDIT_EVENTS, ENTITY_TYPES } = require('../utils/auditLogger');

const router = express.Router();

/**
 * GET /api/audit/logs
 * Retrieve audit logs with filtering and pagination
 */
router.get('/logs', async (req, res) => {
    try {
        const {
            startDate,
            endDate,
            entityType,
            entityId,
            event,
            userId,
            limit = 50,
            offset = 0
        } = req.query;

        const filters = {
            startDate,
            endDate,
            entityType,
            entityId,
            event,
            userId,
            limit: parseInt(limit),
            offset: parseInt(offset)
        };

        const logs = await auditLogger.getAuditLogs(filters);
        
        res.json({
            logs,
            pagination: {
                limit: parseInt(limit),
                offset: parseInt(offset),
                hasMore: logs.length === parseInt(limit)
            },
            filters: filters
        });
    } catch (error) {
        console.error('Error retrieving audit logs:', error);
        res.status(500).json({ error: 'Failed to retrieve audit logs' });
    }
});

/**
 * GET /api/audit/stats
 * Get audit statistics and summary information
 */
router.get('/stats', async (req, res) => {
    try {
        const {
            startDate,
            endDate,
            entityType,
            userId
        } = req.query;

        const filters = {
            startDate,
            endDate,
            entityType,
            userId
        };

        const stats = await auditLogger.getAuditStats(filters);
        
        if (!stats) {
            return res.status(500).json({ error: 'Failed to calculate audit statistics' });
        }

        res.json({
            stats,
            filters,
            generated_at: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error retrieving audit stats:', error);
        res.status(500).json({ error: 'Failed to retrieve audit statistics' });
    }
});

/**
 * GET /api/audit/events
 * Get available audit event types
 */
router.get('/events', async (req, res) => {
    res.json({
        events: Object.values(AUDIT_EVENTS),
        entities: Object.values(ENTITY_TYPES)
    });
});

/**
 * GET /api/audit/entity/:entityType/:entityId
 * Get audit trail for a specific entity
 */
router.get('/entity/:entityType/:entityId', async (req, res) => {
    try {
        const { entityType, entityId } = req.params;
        const { limit = 100 } = req.query;

        const filters = {
            entityType,
            entityId,
            limit: parseInt(limit)
        };

        const logs = await auditLogger.getAuditLogs(filters);
        
        res.json({
            entityType,
            entityId,
            auditTrail: logs,
            totalEvents: logs.length
        });
    } catch (error) {
        console.error('Error retrieving entity audit trail:', error);
        res.status(500).json({ error: 'Failed to retrieve entity audit trail' });
    }
});

/**
 * GET /api/audit/user/:userId
 * Get audit logs for a specific user
 */
router.get('/user/:userId', async (req, res) => {
    try {
        const { userId } = req.params;
        const { 
            startDate,
            endDate,
            entityType,
            event,
            limit = 100,
            offset = 0
        } = req.query;

        const filters = {
            userId,
            startDate,
            endDate,
            entityType,
            event,
            limit: parseInt(limit),
            offset: parseInt(offset)
        };

        const logs = await auditLogger.getAuditLogs(filters);
        
        res.json({
            userId,
            userActivity: logs,
            pagination: {
                limit: parseInt(limit),
                offset: parseInt(offset),
                hasMore: logs.length === parseInt(limit)
            }
        });
    } catch (error) {
        console.error('Error retrieving user audit logs:', error);
        res.status(500).json({ error: 'Failed to retrieve user audit logs' });
    }
});

/**
 * GET /api/audit/recent
 * Get recent audit activity (last 24 hours)
 */
router.get('/recent', async (req, res) => {
    try {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        
        const filters = {
            startDate: yesterday.toISOString(),
            limit: 50
        };

        const logs = await auditLogger.getAuditLogs(filters);
        
        res.json({
            recentActivity: logs,
            timeRange: '24 hours',
            generated_at: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error retrieving recent audit activity:', error);
        res.status(500).json({ error: 'Failed to retrieve recent audit activity' });
    }
});

/**
 * POST /api/audit/export
 * Export audit logs to various formats
 */
router.post('/export', async (req, res) => {
    try {
        const {
            format = 'json',
            filters = {},
            filename
        } = req.body;

        const logs = await auditLogger.getAuditLogs({
            ...filters,
            limit: 10000 // Large limit for export
        });

        const exportFilename = filename || `audit-logs-${new Date().toISOString().split('T')[0]}.${format}`;

        switch (format.toLowerCase()) {
            case 'json':
                res.setHeader('Content-Type', 'application/json');
                res.setHeader('Content-Disposition', `attachment; filename="${exportFilename}"`);
                res.json({
                    exportInfo: {
                        generated_at: new Date().toISOString(),
                        total_records: logs.length,
                        filters
                    },
                    logs
                });
                break;

            case 'csv':
                res.setHeader('Content-Type', 'text/csv');
                res.setHeader('Content-Disposition', `attachment; filename="${exportFilename}"`);
                
                // Convert logs to CSV format
                const csvHeaders = ['Timestamp', 'Event', 'Entity Type', 'Entity ID', 'User ID', 'User IP', 'Details'];
                const csvRows = logs.map(log => [
                    log.timestamp,
                    log.event,
                    log.entityType,
                    log.entityId || '',
                    log.userId || '',
                    log.userIP || '',
                    JSON.stringify(log.details || {})
                ]);
                
                const csvContent = [csvHeaders, ...csvRows]
                    .map(row => row.map(field => `"${field}"`).join(','))
                    .join('\n');
                
                res.send(csvContent);
                break;

            default:
                res.status(400).json({ error: 'Unsupported export format. Use json or csv.' });
        }
    } catch (error) {
        console.error('Error exporting audit logs:', error);
        res.status(500).json({ error: 'Failed to export audit logs' });
    }
});

module.exports = router;

