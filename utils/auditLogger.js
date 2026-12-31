const fs = require('fs').promises;
const path = require('path');

// Audit log configuration
const AUDIT_CONFIG = {
  logDirectory: path.join(__dirname, '../logs'),
  maxFileSize: 10 * 1024 * 1024, // 10MB
  maxFiles: 30, // Keep 30 days of logs
  dateFormat: 'YYYY-MM-DD',
  timeFormat: 'YYYY-MM-DD HH:mm:ss'
};

// Audit event types
const AUDIT_EVENTS = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  VIEW: 'VIEW',
  EXPORT: 'EXPORT',
  IMPORT: 'IMPORT',
  LOGIN: 'LOGIN',
  LOGOUT: 'LOGOUT',
  SEARCH: 'SEARCH',
  FILTER: 'FILTER'
};

// Entity types
const ENTITY_TYPES = {
  MATERIAL: 'material',
  BOM: 'bom',
  ORDER: 'order',
  CATEGORY: 'category',
  SUBCATEGORY: 'subcategory',
  BUNDLE: 'bundle',
  USER: 'user',
  REPORT: 'report',
  EXPORT_TEMPLATE: 'export_template',
  EXPORT_SCHEDULE: 'export_schedule',
  EXPORT_HISTORY: 'export_history'
};

class AuditLogger {
  constructor() {
    this.ensureLogDirectory();
  }

  async ensureLogDirectory() {
    try {
      await fs.mkdir(AUDIT_CONFIG.logDirectory, { recursive: true });
    } catch (error) {
      console.error('Failed to create audit log directory:', error);
    }
  }

  getCurrentTimestamp() {
    return new Date().toISOString().replace('T', ' ').substring(0, 19);
  }

  getCurrentDate() {
    return new Date().toISOString().substring(0, 10);
  }

  getLogFileName(date = null) {
    const logDate = date || this.getCurrentDate();
    return path.join(AUDIT_CONFIG.logDirectory, `audit-${logDate}.log`);
  }

  async rotateLogsIfNeeded() {
    try {
      const files = await fs.readdir(AUDIT_CONFIG.logDirectory);
      const logFiles = files
        .filter(file => file.startsWith('audit-') && file.endsWith('.log'))
        .sort()
        .reverse();

      // Remove old log files if we exceed the maximum
      if (logFiles.length > AUDIT_CONFIG.maxFiles) {
        const filesToDelete = logFiles.slice(AUDIT_CONFIG.maxFiles);
        for (const file of filesToDelete) {
          await fs.unlink(path.join(AUDIT_CONFIG.logDirectory, file));
        }
      }

      // Check current log file size
      const currentLogFile = this.getLogFileName();
      try {
        const stats = await fs.stat(currentLogFile);
        if (stats.size > AUDIT_CONFIG.maxFileSize) {
          // Archive current log file
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const archiveName = `audit-${this.getCurrentDate()}-${timestamp}.log`;
          await fs.rename(currentLogFile, path.join(AUDIT_CONFIG.logDirectory, archiveName));
        }
      } catch (error) {
        // File doesn't exist yet, which is fine
      }
    } catch (error) {
      console.error('Failed to rotate audit logs:', error);
    }
  }

  async log(event, entityType, entityId, details = {}, userId = null, userIP = null) {
    try {
      await this.rotateLogsIfNeeded();

      const logEntry = {
        timestamp: this.getCurrentTimestamp(),
        event,
        entityType,
        entityId,
        userId,
        userIP,
        details,
        sessionId: details.sessionId || null
      };

      const logLine = JSON.stringify(logEntry) + '\n';
      const logFile = this.getLogFileName();

      await fs.appendFile(logFile, logLine, 'utf8');
    } catch (error) {
      console.error('Failed to write audit log:', error);
    }
  }

  // Generic event logger used by various subsystems
  async logEvent({ eventType, entityType, entityId, userId = null, userIP = null, details = {} }) {
    // Normalize field names to match internal log()
    const event = eventType;
    await this.log(event, entityType, entityId, details, userId, userIP);
  }

  // Specific logging methods for different operations
  async logCreate(entityType, entityId, newData, userId = null, userIP = null) {
    await this.log(AUDIT_EVENTS.CREATE, entityType, entityId, {
      action: 'created',
      newData: this.sanitizeData(newData)
    }, userId, userIP);
  }

  async logUpdate(entityType, entityId, oldData, newData, userId = null, userIP = null) {
    const changes = this.calculateChanges(oldData, newData);
    await this.log(AUDIT_EVENTS.UPDATE, entityType, entityId, {
      action: 'updated',
      changes,
      oldData: this.sanitizeData(oldData),
      newData: this.sanitizeData(newData)
    }, userId, userIP);
  }

  async logDelete(entityType, entityId, deletedData, userId = null, userIP = null) {
    await this.log(AUDIT_EVENTS.DELETE, entityType, entityId, {
      action: 'deleted',
      deletedData: this.sanitizeData(deletedData)
    }, userId, userIP);
  }

  async logView(entityType, entityId, userId = null, userIP = null) {
    await this.log(AUDIT_EVENTS.VIEW, entityType, entityId, {
      action: 'viewed'
    }, userId, userIP);
  }

  async logExport(entityType, exportType, filters, userId = null, userIP = null) {
    await this.log(AUDIT_EVENTS.EXPORT, entityType, null, {
      action: 'exported',
      exportType,
      filters: this.sanitizeData(filters)
    }, userId, userIP);
  }

  async logImport(entityType, importType, recordCount, userId = null, userIP = null) {
    await this.log(AUDIT_EVENTS.IMPORT, entityType, null, {
      action: 'imported',
      importType,
      recordCount
    }, userId, userIP);
  }

  async logSearch(entityType, searchQuery, resultCount, userId = null, userIP = null) {
    await this.log(AUDIT_EVENTS.SEARCH, entityType, null, {
      action: 'searched',
      query: searchQuery,
      resultCount
    }, userId, userIP);
  }

  // Helper methods
  sanitizeData(data) {
    if (!data) return data;
    
    const sanitized = { ...data };
    
    // Remove sensitive fields
    const sensitiveFields = ['password', 'token', 'secret', 'key', 'auth'];
    sensitiveFields.forEach(field => {
      if (sanitized[field]) {
        sanitized[field] = '[REDACTED]';
      }
    });

    return sanitized;
  }

  calculateChanges(oldData, newData) {
    const changes = {};
    
    if (!oldData || !newData) return changes;

    // Compare all fields
    const allKeys = new Set([...Object.keys(oldData), ...Object.keys(newData)]);
    
    for (const key of allKeys) {
      const oldValue = oldData[key];
      const newValue = newData[key];
      
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        changes[key] = {
          from: oldValue,
          to: newValue
        };
      }
    }

    return changes;
  }

  // Query methods for retrieving audit logs
  async getAuditLogs(filters = {}) {
    try {
      const {
        startDate,
        endDate,
        entityType,
        entityId,
        event,
        userId,
        limit = 100,
        offset = 0
      } = filters;

      const logs = [];
      const files = await fs.readdir(AUDIT_CONFIG.logDirectory);
      const logFiles = files
        .filter(file => file.startsWith('audit-') && file.endsWith('.log'))
        .sort()
        .reverse();

      for (const file of logFiles) {
        const filePath = path.join(AUDIT_CONFIG.logDirectory, file);
        const content = await fs.readFile(filePath, 'utf8');
        const lines = content.trim().split('\n').filter(line => line);

        for (const line of lines) {
          try {
            const logEntry = JSON.parse(line);
            
            // Apply filters
            if (startDate && logEntry.timestamp < startDate) continue;
            if (endDate && logEntry.timestamp > endDate) continue;
            if (entityType && logEntry.entityType !== entityType) continue;
            if (entityId && logEntry.entityId !== entityId) continue;
            if (event && logEntry.event !== event) continue;
            if (userId && logEntry.userId !== userId) continue;

            logs.push(logEntry);
          } catch (error) {
            console.error('Failed to parse log line:', line, error);
          }
        }
      }

      // Sort by timestamp (newest first) and apply pagination
      logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      return logs.slice(offset, offset + limit);
    } catch (error) {
      console.error('Failed to retrieve audit logs:', error);
      return [];
    }
  }

  async getAuditStats(filters = {}) {
    try {
      const logs = await this.getAuditLogs({ ...filters, limit: 10000 });
      
      const stats = {
        totalEvents: logs.length,
        eventsByType: {},
        entitiesByType: {},
        userActivity: {},
        recentActivity: logs.slice(0, 10)
      };

      logs.forEach(log => {
        // Count events by type
        stats.eventsByType[log.event] = (stats.eventsByType[log.event] || 0) + 1;
        
        // Count entities by type
        stats.entitiesByType[log.entityType] = (stats.entitiesByType[log.entityType] || 0) + 1;
        
        // Count user activity
        if (log.userId) {
          stats.userActivity[log.userId] = (stats.userActivity[log.userId] || 0) + 1;
        }
      });

      return stats;
    } catch (error) {
      console.error('Failed to calculate audit stats:', error);
      return null;
    }
  }
}

// Create singleton instance
const auditLogger = new AuditLogger();

module.exports = {
  auditLogger,
  AUDIT_EVENTS,
  ENTITY_TYPES,
  AuditLogger
};