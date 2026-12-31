/**
 * Backup Management API Service
 * Client-side service for backup operations and schedule management
 */

// Resolve API base URL
const RAW_API_BASE_URL = (process.env.REACT_APP_API_URL || 'http://localhost:3001/api');
const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');
// Delay helper for simple backoff
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class BackupAPI {
  /**
   * Fetch with retry/backoff for transient network errors
   */
  static async fetchWithRetry(url, options = {}, retries = 3, delayMs = 700) {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, options);
        if ([502, 503, 504].includes(res.status)) {
          lastError = new Error(`Server unavailable (${res.status})`);
          if (attempt < retries) await sleep(delayMs);
          else throw lastError;
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        if (attempt < retries && (err?.name === 'TypeError' || /NetworkError|Failed to fetch/i.test(err?.message))) {
          await sleep(delayMs);
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }

  /**
   * Wait for server health (useful post-restore)
   */
  static async waitForServerReady(timeoutMs = 10000, intervalMs = 500) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${API_BASE_URL}/health`);
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          return true;
        }
      } catch (_) {}
      await sleep(intervalMs);
    }
    throw new Error('Server did not become ready in time');
  }
  /**
   * Get all backup schedules
   */
  static async getSchedules() {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/schedules`);
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const text = await response.text();
        throw new Error(`Unexpected response format (${response.status}). Received: ${text.slice(0, 120)}`);
      }
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch backup schedules');
      }
      
      return data;
    } catch (error) {
      console.error('Error fetching backup schedules:', error);
      throw error;
    }
  }

  /**
   * List available backups (database, files, full)
   */
  static async listBackups() {
    try {
      const response = await BackupAPI.fetchWithRetry(`${API_BASE_URL}/backup/list`);
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const text = await response.text();
        throw new Error(`Unexpected response format (${response.status}). Received: ${text.slice(0, 120)}`);
      }
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to list backups');
      }

      return data;
    } catch (error) {
      console.error('Error listing backups:', error);
      throw error;
    }
  }

  /**
   * Restore a specific backup by type and file name
   */
  static async restoreBackup({ type, name, force = true }) {
    try {
      const response = await BackupAPI.fetchWithRetry(`${API_BASE_URL}/backup/restore`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ type, name, force }),
      });

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await response.json() : { error: await response.text() };

      if (!response.ok) {
        throw new Error(data.error || 'Failed to restore backup');
      }

      return data;
    } catch (error) {
      console.error('Error restoring backup:', error);
      throw error;
    }
  }

  /**
   * Get specific backup schedule
   */
  static async getSchedule(scheduleId) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/schedules/${scheduleId}`);
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch backup schedule');
      }
      
      return data;
    } catch (error) {
      console.error('Error fetching backup schedule:', error);
      throw error;
    }
  }

  /**
   * Create new backup schedule
   */
  static async createSchedule(scheduleData) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/schedules`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(scheduleData),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create backup schedule');
      }
      
      return data;
    } catch (error) {
      console.error('Error creating backup schedule:', error);
      throw error;
    }
  }

  /**
   * Update backup schedule
   */
  static async updateSchedule(scheduleId, updates) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/schedules/${scheduleId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update backup schedule');
      }
      
      return data;
    } catch (error) {
      console.error('Error updating backup schedule:', error);
      throw error;
    }
  }

  /**
   * Delete backup schedule
   */
  static async deleteSchedule(scheduleId) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/schedules/${scheduleId}`, {
        method: 'DELETE',
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete backup schedule');
      }
      
      return data;
    } catch (error) {
      console.error('Error deleting backup schedule:', error);
      throw error;
    }
  }

  /**
   * Execute manual backup
   */
  static async executeManualBackup(backupConfig) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(backupConfig),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to execute manual backup');
      }
      
      return data;
    } catch (error) {
      console.error('Error executing manual backup:', error);
      throw error;
    }
  }

  /**
   * Get backup statistics
   */
  static async getBackupStats() {
    try {
      const response = await BackupAPI.fetchWithRetry(`${API_BASE_URL}/backup/stats`);
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch backup statistics');
      }
      
      return data;
    } catch (error) {
      console.error('Error fetching backup statistics:', error);
      throw error;
    }
  }

  /**
   * Get available cloud storage providers
   */
  static async getCloudProviders() {
    try {
      const response = await BackupAPI.fetchWithRetry(`${API_BASE_URL}/backup/cloud-providers`);
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch cloud providers');
      }
      
      return data;
    } catch (error) {
      console.error('Error fetching cloud providers:', error);
      throw error;
    }
  }

  /**
   * Test cloud storage connection
   */
  static async testCloudProvider(providerId) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/test-cloud/${providerId}`, {
        method: 'POST',
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to test cloud provider');
      }
      
      return data;
    } catch (error) {
      console.error('Error testing cloud provider:', error);
      throw error;
    }
  }

  /**
   * Cleanup old backups
   */
  static async cleanupOldBackups() {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/cleanup`, {
        method: 'POST',
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to cleanup old backups');
      }
      
      return data;
    } catch (error) {
      console.error('Error cleaning up old backups:', error);
      throw error;
    }
  }

  /**
   * Get backup schedule templates
   */
  static async getTemplates() {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/templates`);
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch backup templates');
      }
      
      return data;
    } catch (error) {
      console.error('Error fetching backup templates:', error);
      throw error;
    }
  }

  /**
   * Validate cron expression
   */
  static async validateCronExpression(cronExpression) {
    try {
      const response = await fetch(`${API_BASE_URL}/backup/validate-cron`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cronExpression }),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to validate cron expression');
      }
      
      return data;
    } catch (error) {
      console.error('Error validating cron expression:', error);
      throw error;
    }
  }

  // Helper methods for formatting and utilities

  /**
   * Format file size in human readable format
   */
  static formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Format duration in human readable format
   */
  static formatDuration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    
    if (hours > 0) {
      return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  }

  /**
   * Get backup type display name
   */
  static getBackupTypeDisplayName(type) {
    const typeNames = {
      database: 'Database Only',
      files: 'Files Only',
      full: 'Full System'
    };
    
    return typeNames[type] || type;
  }

  /**
   * Get backup status color
   */
  static getBackupStatusColor(status) {
    const statusColors = {
      success: '#52c41a',
      error: '#ff4d4f',
      running: '#1890ff',
      pending: '#faad14'
    };
    
    return statusColors[status] || '#d9d9d9';
  }

  /**
   * Parse cron expression to human readable format
   */
  static parseCronExpression(cronExpression) {
    // This is a simplified parser - in production you'd use a proper cron parser library
    const parts = cronExpression.split(' ');
    
    if (parts.length !== 5) {
      return cronExpression;
    }

    const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;

    // Common patterns
    if (cronExpression === '0 0 * * *') return 'Daily at midnight';
    if (cronExpression === '0 2 * * *') return 'Daily at 2:00 AM';
    if (cronExpression === '0 0 * * 0') return 'Weekly on Sunday at midnight';
    if (cronExpression === '0 0 1 * *') return 'Monthly on the 1st at midnight';
    if (cronExpression === '0 */6 * * *') return 'Every 6 hours';
    if (cronExpression === '*/30 * * * *') return 'Every 30 minutes';

    return cronExpression;
  }

  /**
   * Get next run time estimate
   */
  static getNextRunEstimate(cronExpression, timezone = 'UTC') {
    try {
      // Parse cron expression and calculate next run time
      const cronParts = cronExpression.split(' ');
      if (cronParts.length !== 5) {
        throw new Error('Invalid cron expression format');
      }

      const [minute, hour, dayOfMonth, month, dayOfWeek] = cronParts;
      const now = new Date();
      const nextRun = new Date(now);

      // Simple calculation for common patterns
      if (cronExpression === '0 0 * * *') {
        // Daily at midnight
        nextRun.setDate(nextRun.getDate() + 1);
        nextRun.setHours(0, 0, 0, 0);
      } else if (cronExpression === '0 0 * * 0') {
        // Weekly on Sunday at midnight
        const daysUntilSunday = (7 - nextRun.getDay()) % 7 || 7;
        nextRun.setDate(nextRun.getDate() + daysUntilSunday);
        nextRun.setHours(0, 0, 0, 0);
      } else if (cronExpression === '0 0 1 * *') {
        // Monthly on the 1st at midnight
        nextRun.setMonth(nextRun.getMonth() + 1, 1);
        nextRun.setHours(0, 0, 0, 0);
      } else if (cronExpression === '0 */6 * * *') {
        // Every 6 hours
        const currentHour = nextRun.getHours();
        const nextHour = Math.ceil((currentHour + 1) / 6) * 6;
        nextRun.setHours(nextHour, 0, 0, 0);
        if (nextHour >= 24) {
          nextRun.setDate(nextRun.getDate() + 1);
          nextRun.setHours(0, 0, 0, 0);
        }
      } else if (cronExpression === '*/30 * * * *') {
        // Every 30 minutes
        const currentMinute = nextRun.getMinutes();
        const nextMinute = Math.ceil((currentMinute + 1) / 30) * 30;
        if (nextMinute >= 60) {
          nextRun.setHours(nextRun.getHours() + 1, 0, 0, 0);
        } else {
          nextRun.setMinutes(nextMinute, 0, 0);
        }
      } else {
        // For custom expressions, estimate based on pattern
        if (minute !== '*' && hour !== '*') {
          const targetHour = parseInt(hour);
          const targetMinute = parseInt(minute);
          
          nextRun.setHours(targetHour, targetMinute, 0, 0);
          
          // If time has passed today, move to tomorrow
          if (nextRun <= now) {
            nextRun.setDate(nextRun.getDate() + 1);
          }
        } else {
          // Default to next day for complex expressions
          nextRun.setDate(nextRun.getDate() + 1);
          nextRun.setHours(0, 0, 0, 0);
        }
      }

      return nextRun.toISOString();
    } catch (error) {
      console.error('Error calculating next run time:', error);
      // Fallback to 24 hours from now
      return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    }
  }

  /**
   * Validate backup schedule configuration
   */
  static validateScheduleConfig(config) {
    const errors = [];

    if (!config.name || config.name.trim().length === 0) {
      errors.push('Schedule name is required');
    }

    if (!config.type || !['database', 'files', 'full'].includes(config.type)) {
      errors.push('Valid backup type is required (database, files, or full)');
    }

    if (!config.cronExpression || config.cronExpression.trim().length === 0) {
      errors.push('Cron expression is required');
    }

    if (config.retention) {
      if (config.retention.local && config.retention.local < 1) {
        errors.push('Local retention must be at least 1 day');
      }
      if (config.retention.cloud && config.retention.cloud < 1) {
        errors.push('Cloud retention must be at least 1 day');
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Get recommended backup schedules based on system usage
   */
  static getRecommendedSchedules() {
    return [
      {
        name: 'Essential Database Backup',
        description: 'Daily database backup for data protection',
        type: 'database',
        cronExpression: '0 2 * * *',
        retention: { local: 7, cloud: 30 },
        priority: 'high'
      },
      {
        name: 'Weekly Full Backup',
        description: 'Complete system backup for disaster recovery',
        type: 'full',
        cronExpression: '0 1 * * 0',
        retention: { local: 4, cloud: 12 },
        priority: 'medium'
      },
      {
        name: 'Files Backup',
        description: 'Regular backup of uploaded files',
        type: 'files',
        cronExpression: '0 0 * * *',
        retention: { local: 3, cloud: 14 },
        priority: 'low'
      }
    ];
  }
}

export default BackupAPI;
