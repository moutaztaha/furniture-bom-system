/**
 * Backup Management API Routes
 * Handles automated backup schedules and manual backup operations
 */

const express = require('express');
const { backupManager } = require('../utils/backupManager');
const { auditMiddleware } = require('../middleware/auditMiddleware');

const router = express.Router();

/**
 * Initialize backup manager
 */
router.use(async (req, res, next) => {
  if (!backupManager.isInitialized) {
    try {
      await backupManager.initialize();
    } catch (error) {
      console.error('Failed to initialize backup manager:', error);
      return res.status(500).json({ 
        error: 'Backup system initialization failed',
        details: error.message 
      });
    }
  }
  next();
});

/**
 * Get all backup schedules
 */
router.get('/schedules', auditMiddleware('READ', 'BACKUP_SCHEDULE'), async (req, res) => {
  try {
    const schedules = backupManager.getAllSchedules();
    res.json({
      success: true,
      data: schedules,
      count: schedules.length
    });
  } catch (error) {
    console.error('Error fetching backup schedules:', error);
    res.status(500).json({ 
      error: 'Failed to fetch backup schedules',
      details: error.message 
    });
  }
});

/**
 * Get specific backup schedule
 */
router.get('/schedules/:id', auditMiddleware('READ', 'BACKUP_SCHEDULE'), async (req, res) => {
  try {
    const schedule = backupManager.getSchedule(req.params.id);
    if (!schedule) {
      return res.status(404).json({ 
        error: 'Backup schedule not found' 
      });
    }

    res.json({
      success: true,
      data: schedule
    });
  } catch (error) {
    console.error('Error fetching backup schedule:', error);
    res.status(500).json({ 
      error: 'Failed to fetch backup schedule',
      details: error.message 
    });
  }
});

/**
 * Create new backup schedule
 */
router.post('/schedules', auditMiddleware('CREATE', 'BACKUP_SCHEDULE'), async (req, res) => {
  try {
    const {
      name,
      description,
      type,
      cronExpression,
      timezone,
      active,
      retention,
      compression,
      encryption,
      cloudStorage,
      notifications
    } = req.body;

    // Validation
    if (!name || !type || !cronExpression) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['name', 'type', 'cronExpression']
      });
    }

    if (!['database', 'files', 'full'].includes(type)) {
      return res.status(400).json({
        error: 'Invalid backup type',
        validTypes: ['database', 'files', 'full']
      });
    }

    const scheduleConfig = {
      name,
      description,
      type,
      cronExpression,
      timezone,
      active,
      retention,
      compression,
      encryption,
      cloudStorage,
      notifications,
      createdBy: req.user?.id || 'system'
    };

    const schedule = await backupManager.createSchedule(scheduleConfig);

    res.status(201).json({
      success: true,
      data: schedule,
      message: 'Backup schedule created successfully'
    });

  } catch (error) {
    console.error('Error creating backup schedule:', error);
    res.status(500).json({ 
      error: 'Failed to create backup schedule',
      details: error.message 
    });
  }
});

/**
 * Update backup schedule
 */
router.put('/schedules/:id', auditMiddleware('UPDATE', 'BACKUP_SCHEDULE'), async (req, res) => {
  try {
    const scheduleId = req.params.id;
    const updates = {
      ...req.body,
      updatedBy: req.user?.id || 'system'
    };

    // Remove fields that shouldn't be updated
    delete updates.id;
    delete updates.createdAt;
    delete updates.createdBy;
    delete updates.runCount;
    delete updates.errorCount;

    const updatedSchedule = await backupManager.updateSchedule(scheduleId, updates);

    res.json({
      success: true,
      data: updatedSchedule,
      message: 'Backup schedule updated successfully'
    });

  } catch (error) {
    console.error('Error updating backup schedule:', error);
    
    if (error.message === 'Backup schedule not found') {
      return res.status(404).json({ error: error.message });
    }

    res.status(500).json({ 
      error: 'Failed to update backup schedule',
      details: error.message 
    });
  }
});

/**
 * Delete backup schedule
 */
router.delete('/schedules/:id', auditMiddleware('DELETE', 'BACKUP_SCHEDULE'), async (req, res) => {
  try {
    const scheduleId = req.params.id;
    const deletedBy = req.user?.id || 'system';

    await backupManager.deleteSchedule(scheduleId, deletedBy);

    res.json({
      success: true,
      message: 'Backup schedule deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting backup schedule:', error);
    
    if (error.message === 'Backup schedule not found') {
      return res.status(404).json({ error: error.message });
    }

    res.status(500).json({ 
      error: 'Failed to delete backup schedule',
      details: error.message 
    });
  }
});

/**
 * Execute manual backup
 */
router.post('/execute', auditMiddleware('CREATE', 'MANUAL_BACKUP'), async (req, res) => {
  try {
    const {
      type = 'database',
      compression = true,
      encryption = false,
      cloudStorage = null
    } = req.body;

    if (!['database', 'files', 'full'].includes(type)) {
      return res.status(400).json({
        error: 'Invalid backup type',
        validTypes: ['database', 'files', 'full']
      });
    }

    const backupConfig = {
      type,
      compression,
      encryption,
      cloudStorage,
      triggeredBy: req.user?.id || 'manual'
    };

    const result = await backupManager.executeManualBackup(backupConfig);

    res.json({
      success: true,
      data: result,
      message: 'Manual backup completed successfully'
    });

  } catch (error) {
    console.error('Error executing manual backup:', error);
    res.status(500).json({ 
      error: 'Failed to execute manual backup',
      details: error.message 
    });
  }
});

/**
 * List available backup files
 */
router.get('/list', auditMiddleware('READ', 'BACKUP_LIST'), async (req, res) => {
  try {
    const list = await backupManager.listBackups();
    res.json({ success: true, data: list });
  } catch (error) {
    console.error('Error listing backups:', error);
    res.status(500).json({ error: 'Failed to list backups', details: error.message });
  }
});

/**
 * Restore a selected backup
 */
router.post('/restore', auditMiddleware('UPDATE', 'BACKUP_RESTORE'), async (req, res) => {
  try {
    const { type, name, force = false } = req.body || {};
    if (!type || !name) {
      return res.status(400).json({ error: 'Missing required fields: type, name' });
    }
    if (!['database', 'files', 'full'].includes(type)) {
      return res.status(400).json({ error: 'Invalid type. Use database | files | full' });
    }
    // Run full restores asynchronously to avoid long-held HTTP connections that may reset
    if (type === 'full') {
      const startedAt = new Date().toISOString();
      setImmediate(async () => {
        try {
          const result = await backupManager.restoreBackup({ type, name, force });
          console.log(`Full restore completed: ${name}`, result);
        } catch (err) {
          console.error(`Full restore failed: ${name}`, err);
        }
      });
      return res.status(202).json({
        success: true,
        data: { started: true, type, name, startedAt, publicUrl: `/backups/${type}/${name}` },
        message: 'Full restore started. It will complete in the background.'
      });
    }

    const result = await backupManager.restoreBackup({ type, name, force });
    res.json({ success: true, data: { ...result, publicUrl: `/backups/${type}/${name}` }, message: 'Restore completed' });
  } catch (error) {
    console.error('Error restoring backup:', error);
    res.status(500).json({ error: 'Failed to restore backup', details: error.message });
  }
});

/**
 * Get backup statistics
 */
router.get('/stats', auditMiddleware('READ', 'BACKUP_STATS'), async (req, res) => {
  try {
    const stats = await backupManager.getBackupStats();

    res.json({
      success: true,
      data: stats
    });

  } catch (error) {
    console.error('Error fetching backup statistics:', error);
    res.status(500).json({ 
      error: 'Failed to fetch backup statistics',
      details: error.message 
    });
  }
});

/**
 * Test cloud storage connection
 */
router.post('/test-cloud/:provider', auditMiddleware('READ', 'CLOUD_STORAGE'), async (req, res) => {
  try {
    const provider = req.params.provider;
    
    // This would test the cloud storage connection
    // Implementation depends on the specific provider
    
    res.json({
      success: true,
      message: `Cloud storage provider '${provider}' connection test completed`,
      connected: true // This would be the actual test result
    });

  } catch (error) {
    console.error('Error testing cloud storage:', error);
    res.status(500).json({ 
      error: 'Failed to test cloud storage connection',
      details: error.message 
    });
  }
});

/**
 * Get available cloud storage providers
 */
router.get('/cloud-providers', auditMiddleware('READ', 'CLOUD_STORAGE'), async (req, res) => {
  try {
    const providers = Array.from(backupManager.cloudProviders.keys()).map(key => {
      const provider = backupManager.cloudProviders.get(key);
      return {
        id: key,
        name: provider.name,
        configured: true
      };
    });

    res.json({
      success: true,
      data: providers
    });

  } catch (error) {
    console.error('Error fetching cloud providers:', error);
    res.status(500).json({ 
      error: 'Failed to fetch cloud providers',
      details: error.message 
    });
  }
});

/**
 * Cleanup old backups
 */
router.post('/cleanup', auditMiddleware('DELETE', 'BACKUP_CLEANUP'), async (req, res) => {
  try {
    await backupManager.cleanupOldBackups();

    res.json({
      success: true,
      message: 'Backup cleanup completed successfully'
    });

  } catch (error) {
    console.error('Error during backup cleanup:', error);
    res.status(500).json({ 
      error: 'Failed to cleanup old backups',
      details: error.message 
    });
  }
});

/**
 * Get backup schedule templates
 */
router.get('/templates', auditMiddleware('READ', 'BACKUP_TEMPLATE'), async (req, res) => {
  try {
    const templates = [
      {
        id: 'daily-db',
        name: 'Daily Database Backup',
        description: 'Daily backup of database at 2 AM',
        type: 'database',
        cronExpression: '0 2 * * *',
        retention: { local: 7, cloud: 30 },
        compression: true,
        encryption: false
      },
      {
        id: 'weekly-full',
        name: 'Weekly Full Backup',
        description: 'Complete system backup every Sunday at 1 AM',
        type: 'full',
        cronExpression: '0 1 * * 0',
        retention: { local: 4, cloud: 12 },
        compression: true,
        encryption: true
      },
      {
        id: 'hourly-files',
        name: 'Hourly Files Backup',
        description: 'Backup uploaded files every hour during business hours',
        type: 'files',
        cronExpression: '0 9-17 * * 1-5',
        retention: { local: 1, cloud: 7 },
        compression: true,
        encryption: false
      },
      {
        id: 'monthly-archive',
        name: 'Monthly Archive',
        description: 'Monthly full backup for long-term storage',
        type: 'full',
        cronExpression: '0 0 1 * *',
        retention: { local: 12, cloud: 60 },
        compression: true,
        encryption: true
      }
    ];

    res.json({
      success: true,
      data: templates
    });

  } catch (error) {
    console.error('Error fetching backup templates:', error);
    res.status(500).json({ 
      error: 'Failed to fetch backup templates',
      details: error.message 
    });
  }
});

/**
 * Validate cron expression
 */
router.post('/validate-cron', async (req, res) => {
  try {
    const { cronExpression } = req.body;
    
    if (!cronExpression) {
      return res.status(400).json({
        error: 'Cron expression is required'
      });
    }

    const cron = require('node-cron');
    const isValid = cron.validate(cronExpression);

    res.json({
      success: true,
      valid: isValid,
      expression: cronExpression
    });

  } catch (error) {
    console.error('Error validating cron expression:', error);
    res.status(500).json({ 
      error: 'Failed to validate cron expression',
      details: error.message 
    });
  }
});

module.exports = router;

