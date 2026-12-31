/**
 * Export Scheduler System
 * Handles automated report generation with configurable schedules
 */

const cron = require('node-cron');
const fs = require('fs').promises;
const path = require('path');
const nodemailer = require('nodemailer');
const http = require('http');
const https = require('https');
const { logger } = require('./logger');
const { templateManager } = require('./exportTemplates');
const { AuditLogger } = require('./auditLogger');
const { PORT } = require('../config');

// Schedule storage
const SCHEDULES_DIR = path.join(__dirname, '..', 'schedules');
const EXPORTS_DIR = path.join(__dirname, '..', 'exports');

class ExportScheduler {
  constructor() {
    this.schedules = new Map();
    this.cronJobs = new Map();
    this.auditLogger = new AuditLogger();
    this.emailTransporter = null;
  }

  /**
   * Initialize scheduler and load saved schedules
   */
  async initialize() {
    try {
      await fs.mkdir(SCHEDULES_DIR, { recursive: true });
      await fs.mkdir(EXPORTS_DIR, { recursive: true });
      await this.loadSchedules();
      await this.ensureMonthlyAPARPresets();
      await this.setupEmailTransporter();
      if (process.env.NODE_ENV !== 'production') {
        logger.info('Export scheduler initialized successfully');
      }
    } catch (error) {
      logger.error('Error initializing export scheduler:', error);
    }
  }

  /**
   * Setup email transporter for report delivery
   */
  async setupEmailTransporter() {
    try {
      // Configure based on environment variables or default settings
      const emailConfig = {
        host: process.env.SMTP_HOST || 'localhost',
        port: process.env.SMTP_PORT || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      };

      if (emailConfig.auth.user && emailConfig.auth.pass) {
        this.emailTransporter = nodemailer.createTransporter(emailConfig);
        if (process.env.NODE_ENV !== 'production') {
          logger.info('Email transporter configured successfully');
        }
      } else {
        if (process.env.NODE_ENV !== 'production') {
          logger.info('Email credentials not provided, email delivery disabled');
        }
      }
    } catch (error) {
      logger.error('Error setting up email transporter:', error);
    }
  }

  /**
   * Load saved schedules from file system
   */
  async loadSchedules() {
    try {
      const files = await fs.readdir(SCHEDULES_DIR);
      for (const file of files) {
        if (file.endsWith('.json')) {
          const schedulePath = path.join(SCHEDULES_DIR, file);
          const scheduleData = await fs.readFile(schedulePath, 'utf8');
          const schedule = JSON.parse(scheduleData);
          const scheduleId = path.basename(file, '.json');
          
          this.schedules.set(scheduleId, schedule);
          
          // Start cron job if schedule is active
          if (schedule.active) {
            this.startCronJob(scheduleId, schedule);
          }
        }
      }
      console.log(`Loaded ${this.schedules.size} export schedules`);
    } catch (error) {
      console.error('Error loading schedules:', error);
    }
  }

  /**
   * Create new export schedule
   */
  async createSchedule(scheduleConfig) {
    const scheduleId = this.generateScheduleId();
    const schedule = {
      id: scheduleId,
      name: scheduleConfig.name,
      description: scheduleConfig.description || '',
      reportType: scheduleConfig.reportType,
      template: scheduleConfig.template,
      cronExpression: scheduleConfig.cronExpression,
      timezone: scheduleConfig.timezone || 'UTC',
      active: scheduleConfig.active !== false,
      delivery: scheduleConfig.delivery || { method: 'file' },
      filters: scheduleConfig.filters || {},
      periodPreset: scheduleConfig.periodPreset || null,
      createdAt: new Date().toISOString(),
      createdBy: scheduleConfig.createdBy,
      lastRun: null,
      nextRun: null,
      runCount: 0,
      errorCount: 0
    };

    // Validate cron expression
    if (!cron.validate(schedule.cronExpression)) {
      throw new Error('Invalid cron expression');
    }

    // Calculate next run time
    schedule.nextRun = this.getNextRunTime(schedule.cronExpression, schedule.timezone);

    // Save schedule
    await this.saveSchedule(scheduleId, schedule);
    this.schedules.set(scheduleId, schedule);

    // Start cron job if active
    if (schedule.active) {
      this.startCronJob(scheduleId, schedule);
    }

    // Log audit event
    await this.auditLogger.logEvent({
      eventType: 'CREATE',
      entityType: 'EXPORT_SCHEDULE',
      entityId: scheduleId,
      userId: schedule.createdBy,
      details: { scheduleName: schedule.name, reportType: schedule.reportType }
    });

    return schedule;
  }

  /**
   * Update existing schedule
   */
  async updateSchedule(scheduleId, updates) {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) {
      throw new Error('Schedule not found');
    }

    // Stop existing cron job
    this.stopCronJob(scheduleId);

    // Update schedule
    const updatedSchedule = {
      ...schedule,
      ...updates,
      updatedAt: new Date().toISOString()
    };

    // Validate cron expression if changed
    if (updates.cronExpression && !cron.validate(updates.cronExpression)) {
      throw new Error('Invalid cron expression');
    }

    // Recalculate next run time if cron expression or timezone changed
    if (updates.cronExpression || updates.timezone) {
      updatedSchedule.nextRun = this.getNextRunTime(
        updatedSchedule.cronExpression, 
        updatedSchedule.timezone
      );
    }

    // Save updated schedule
    await this.saveSchedule(scheduleId, updatedSchedule);
    this.schedules.set(scheduleId, updatedSchedule);

    // Restart cron job if active
    if (updatedSchedule.active) {
      this.startCronJob(scheduleId, updatedSchedule);
    }

    // Log audit event
    await this.auditLogger.logEvent({
      eventType: 'UPDATE',
      entityType: 'EXPORT_SCHEDULE',
      entityId: scheduleId,
      userId: updates.updatedBy,
      details: { changes: Object.keys(updates) }
    });

    return updatedSchedule;
  }

  /**
   * Delete schedule
   */
  async deleteSchedule(scheduleId, deletedBy) {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) {
      throw new Error('Schedule not found');
    }

    // Stop cron job
    this.stopCronJob(scheduleId);

    // Remove from memory and file system
    this.schedules.delete(scheduleId);
    const schedulePath = path.join(SCHEDULES_DIR, `${scheduleId}.json`);
    await fs.unlink(schedulePath);

    // Log audit event
    await this.auditLogger.logEvent({
      eventType: 'DELETE',
      entityType: 'EXPORT_SCHEDULE',
      entityId: scheduleId,
      userId: deletedBy,
      details: { scheduleName: schedule.name }
    });

    return true;
  }

  /**
   * Get all schedules
   */
  getAllSchedules() {
    return Array.from(this.schedules.values());
  }

  /**
   * Get schedule by ID
   */
  getSchedule(scheduleId) {
    return this.schedules.get(scheduleId);
  }

  /**
   * Start cron job for schedule
   */
  startCronJob(scheduleId, schedule) {
    try {
      const job = cron.schedule(
        schedule.cronExpression,
        () => this.executeSchedule(scheduleId),
        {
          scheduled: true,
          timezone: schedule.timezone
        }
      );

      this.cronJobs.set(scheduleId, job);
      console.log(`Started cron job for schedule: ${schedule.name}`);
    } catch (error) {
      console.error(`Error starting cron job for schedule ${scheduleId}:`, error);
    }
  }

  /**
   * Stop cron job for schedule
   */
  stopCronJob(scheduleId) {
    const job = this.cronJobs.get(scheduleId);
    if (job) {
      job.stop();
      this.cronJobs.delete(scheduleId);
    }
  }

  /**
   * Execute scheduled export
   */
  async executeSchedule(scheduleId) {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) {
      console.error(`Schedule ${scheduleId} not found`);
      return;
    }

    console.log(`Executing scheduled export: ${schedule.name}`);

    try {
      // Update run statistics
      schedule.lastRun = new Date().toISOString();
      schedule.runCount++;
      schedule.nextRun = this.getNextRunTime(schedule.cronExpression, schedule.timezone);

      // Generate export
      const exportResult = await this.generateScheduledExport(schedule);

      // Deliver export
      await this.deliverExport(schedule, exportResult);

      // Save updated schedule
      await this.saveSchedule(scheduleId, schedule);
      this.schedules.set(scheduleId, schedule);

      // Log success
      await this.auditLogger.logEvent({
        eventType: 'EXPORT',
        entityType: 'SCHEDULED_REPORT',
        entityId: scheduleId,
        userId: 'system',
        details: { 
          scheduleName: schedule.name,
          reportType: schedule.reportType,
          deliveryMethod: schedule.delivery.method,
          fileSize: exportResult.fileSize
        }
      });

      console.log(`Successfully executed scheduled export: ${schedule.name}`);

    } catch (error) {
      console.error(`Error executing scheduled export ${schedule.name}:`, error);
      
      // Update error count
      schedule.errorCount++;
      await this.saveSchedule(scheduleId, schedule);

      // Log error
      await this.auditLogger.logEvent({
        eventType: 'ERROR',
        entityType: 'SCHEDULED_REPORT',
        entityId: scheduleId,
        userId: 'system',
        details: { 
          scheduleName: schedule.name,
          error: error.message
        }
      });
    }
  }

  /**
   * Generate export based on schedule configuration
   */
  async generateScheduledExport(schedule) {
    // Wire into the actual export API pipeline and save the file
    const resolvedFilters = this.resolveFiltersForRun(schedule);

    const baseUrl = process.env.EXPORT_API_BASE_URL || `http://localhost:${PORT}`;
    const urlPath = `/api/exports/generate/${encodeURIComponent(schedule.reportType)}/${encodeURIComponent(schedule.template.format)}`;
    const isHttps = baseUrl.startsWith('https://');

    // Build request options
    const { hostname, port, protocol, pathname } = new URL(baseUrl);
    const options = {
      hostname,
      port: port || (protocol === 'https:' ? 443 : 80),
      path: pathname.endsWith('/') ? `${pathname.slice(0, -1)}${urlPath}` : `${pathname}${urlPath}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': '*/*'
      }
    };

    const requestBody = JSON.stringify({
      // Use default template for type/format unless a specific templateId is provided
      templateId: schedule.template?.templateId,
      filters: resolvedFilters,
      options: schedule.options || {}
    });

    const response = await new Promise((resolve, reject) => {
      const req = (isHttps ? https : http).request(options, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            buffer
          });
        });
      });
      req.on('error', reject);
      req.write(requestBody);
      req.end();
    });

    // Handle non-2xx responses
    if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
      let message = `Export API responded with status ${response.statusCode}`;
      const contentType = response.headers['content-type'] || '';
      if (contentType.includes('application/json')) {
        try {
          const json = JSON.parse(response.buffer.toString('utf8'));
          message = `${message}: ${json.message || json.error || 'Unknown error'}`;
        } catch (_) {}
      }
      throw new Error(message);
    }

    // Determine filename from Content-Disposition or build a default
    const disposition = response.headers['content-disposition'] || '';
    let filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fallbackName = `${schedule.reportType}_${timestamp}.${schedule.template.format}`;
    const filename = filenameMatch ? filenameMatch[1] : fallbackName;

    const filepath = path.join(EXPORTS_DIR, filename);
    await fs.writeFile(filepath, response.buffer);

    const stats = await fs.stat(filepath);

    return {
      filename,
      filepath,
      fileSize: stats.size,
      generatedAt: new Date().toISOString()
    };
  }

  /**
   * Ensure default monthly presets for AP/AR exist (optional convenience)
   */
  async ensureMonthlyAPARPresets() {
    try {
      const existing = this.getAllSchedules().map(s => s.name);
      const presets = [
        {
          name: 'Monthly AP Statement',
          description: 'Accounts Payable subledger statement generated monthly',
          reportType: 'subledger_ap',
          template: { format: 'pdf' },
          cronExpression: '0 8 1 * *', // 08:00 on the 1st of each month
          timezone: 'UTC',
          active: false,
          delivery: { method: 'file' },
          // dynamic previous month period will be resolved at run time
          periodPreset: 'previous_month',
          filters: { mode: 'functional' },
          createdBy: 'system'
        },
        {
          name: 'Monthly AR Statement',
          description: 'Accounts Receivable subledger statement generated monthly',
          reportType: 'subledger_ar',
          template: { format: 'pdf' },
          cronExpression: '0 8 1 * *',
          timezone: 'UTC',
          active: false,
          delivery: { method: 'file' },
          periodPreset: 'previous_month',
          filters: { mode: 'functional' },
          createdBy: 'system'
        }
      ];

      for (const preset of presets) {
        if (!existing.includes(preset.name)) {
          await this.createSchedule(preset);
          if (process.env.NODE_ENV !== 'production') {
            logger.info(`Created default preset: ${preset.name}`);
          }
        }
      }
    } catch (error) {
      logger.error('Error creating monthly AP/AR presets:', error);
    }
  }

  /**
   * Resolve filters for current run, applying dynamic period presets
   */
  resolveFiltersForRun(schedule) {
    const base = { ...(schedule.filters || {}) };
    if (schedule.periodPreset) {
      const range = this.resolvePeriodPreset(schedule.periodPreset, schedule.timezone);
      if (range) {
        base.from = base.from || range.from;
        base.to = base.to || range.to;
      }
    }
    return base;
  }

  /**
   * Convert a period preset into concrete date range strings (YYYY-MM-DD)
   */
  resolvePeriodPreset(preset, timezone = 'UTC') {
    try {
      const now = new Date();
      const utc = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
      const year = utc.getUTCFullYear();
      const month = utc.getUTCMonth(); // 0-based
      const pad = (n) => String(n).padStart(2, '0');

      const toISODate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

      if (preset === 'previous_month') {
        const firstPrev = new Date(Date.UTC(year, month - 1, 1));
        const firstThis = new Date(Date.UTC(year, month, 1));
        const lastPrev = new Date(firstThis.getTime() - 24 * 3600 * 1000);
        return { from: toISODate(firstPrev), to: toISODate(lastPrev) };
      }

      if (preset === 'month_to_date') {
        const firstThis = new Date(Date.UTC(year, month, 1));
        return { from: toISODate(firstThis), to: toISODate(utc) };
      }

      return null;
    } catch (error) {
      console.error('Error resolving period preset:', error);
      return null;
    }
  }

  /**
   * Deliver export based on delivery configuration
   */
  async deliverExport(schedule, exportResult) {
    const { delivery } = schedule;

    switch (delivery.method) {
      case 'email':
        await this.deliverByEmail(schedule, exportResult, delivery);
        break;
      case 'ftp':
        await this.deliverByFTP(schedule, exportResult, delivery);
        break;
      case 'webhook':
        await this.deliverByWebhook(schedule, exportResult, delivery);
        break;
      case 'file':
      default:
        // File is already saved, no additional delivery needed
        break;
    }
  }

  /**
   * Deliver export by email
   */
  async deliverByEmail(schedule, exportResult, delivery) {
    if (!this.emailTransporter) {
      throw new Error('Email transporter not configured');
    }

    const mailOptions = {
      from: delivery.from || process.env.SMTP_FROM,
      to: delivery.recipients.join(', '),
      subject: delivery.subject || `Scheduled Report: ${schedule.name}`,
      text: delivery.body || `Please find attached the scheduled report: ${schedule.name}`,
      attachments: [
        {
          filename: exportResult.filename,
          path: exportResult.filepath
        }
      ]
    };

    await this.emailTransporter.sendMail(mailOptions);
  }

  /**
   * Deliver export by FTP
   */
  async deliverByFTP(schedule, exportResult, delivery) {
    const ftp = require('basic-ftp');
    const client = new ftp.Client();
    
    try {
      await client.access({
        host: delivery.host,
        port: delivery.port || 21,
        user: delivery.username,
        password: delivery.password,
        secure: delivery.secure || false
      });

      // Change to target directory if specified
      if (delivery.directory) {
        await client.ensureDir(delivery.directory);
      }

      // Upload the file
      await client.uploadFrom(exportResult.filepath, exportResult.filename);
      
      console.log(`File uploaded to FTP: ${delivery.host}${delivery.directory || ''}/${exportResult.filename}`);
      
    } catch (error) {
      console.error('FTP delivery error:', error);
      throw new Error(`FTP delivery failed: ${error.message}`);
    } finally {
      client.close();
    }
  }

  /**
   * Deliver export by webhook
   */
  async deliverByWebhook(schedule, exportResult, delivery) {
    const FormData = require('form-data');
    const fs = require('fs');
    
    try {
      const form = new FormData();
      
      // Add file to form data
      form.append('file', fs.createReadStream(exportResult.filepath), {
        filename: exportResult.filename,
        contentType: this.getContentType(exportResult.format)
      });
      
      // Add metadata
      form.append('schedule_id', schedule.id);
      form.append('schedule_name', schedule.name);
      form.append('report_type', schedule.reportType);
      form.append('generated_at', new Date().toISOString());
      
      // Add custom headers if specified
      const headers = {
        ...form.getHeaders(),
        ...(delivery.headers || {})
      };
      
      // Add authentication if specified
      if (delivery.auth) {
        if (delivery.auth.type === 'bearer') {
          headers['Authorization'] = `Bearer ${delivery.auth.token}`;
        } else if (delivery.auth.type === 'basic') {
          const credentials = Buffer.from(`${delivery.auth.username}:${delivery.auth.password}`).toString('base64');
          headers['Authorization'] = `Basic ${credentials}`;
        }
      }
      
      const response = await fetch(delivery.url, {
        method: delivery.method || 'POST',
        body: form,
        headers: headers
      });
      
      if (!response.ok) {
        throw new Error(`Webhook returned ${response.status}: ${response.statusText}`);
      }
      
      const responseData = await response.text();
      console.log(`Webhook delivery successful: ${delivery.url}`, responseData);
      
    } catch (error) {
      console.error('Webhook delivery error:', error);
      throw new Error(`Webhook delivery failed: ${error.message}`);
    }
  }

  /**
   * Get content type for file format
   */
  getContentType(format) {
    const contentTypes = {
      'excel': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'pdf': 'application/pdf',
      'csv': 'text/csv'
    };
    return contentTypes[format] || 'application/octet-stream';
  }

  /**
   * Save schedule to file system
   */
  async saveSchedule(scheduleId, schedule) {
    const schedulePath = path.join(SCHEDULES_DIR, `${scheduleId}.json`);
    await fs.writeFile(schedulePath, JSON.stringify(schedule, null, 2));
  }

  /**
   * Generate unique schedule ID
   */
  generateScheduleId() {
    return `schedule_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get next run time for cron expression
   */
  getNextRunTime(cronExpression, timezone = 'UTC') {
    try {
      // This is a simplified implementation
      // In a real implementation, you'd use a proper cron parser
      const now = new Date();
      const nextRun = new Date(now.getTime() + 60000); // Add 1 minute as placeholder
      return nextRun.toISOString();
    } catch (error) {
      console.error('Error calculating next run time:', error);
      return null;
    }
  }

  /**
   * Get schedule statistics
   */
  getScheduleStats() {
    const schedules = Array.from(this.schedules.values());
    
    return {
      total: schedules.length,
      active: schedules.filter(s => s.active).length,
      inactive: schedules.filter(s => !s.active).length,
      totalRuns: schedules.reduce((sum, s) => sum + s.runCount, 0),
      totalErrors: schedules.reduce((sum, s) => sum + s.errorCount, 0),
      byReportType: schedules.reduce((acc, s) => {
        acc[s.reportType] = (acc[s.reportType] || 0) + 1;
        return acc;
      }, {}),
      byDeliveryMethod: schedules.reduce((acc, s) => {
        const method = s.delivery.method;
        acc[method] = (acc[method] || 0) + 1;
        return acc;
      }, {})
    };
  }

  /**
   * Test schedule execution (manual trigger)
   */
  async testSchedule(scheduleId, userId) {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) {
      throw new Error('Schedule not found');
    }

    console.log(`Testing schedule: ${schedule.name}`);

    try {
      const exportResult = await this.generateScheduledExport(schedule);
      
      // Log test execution
      await this.auditLogger.logEvent({
        eventType: 'TEST',
        entityType: 'EXPORT_SCHEDULE',
        entityId: scheduleId,
        userId: userId,
        details: { 
          scheduleName: schedule.name,
          testResult: 'success',
          fileSize: exportResult.fileSize
        }
      });

      return {
        success: true,
        result: exportResult,
        message: 'Schedule test completed successfully'
      };

    } catch (error) {
      await this.auditLogger.logEvent({
        eventType: 'TEST',
        entityType: 'EXPORT_SCHEDULE',
        entityId: scheduleId,
        userId: userId,
        details: { 
          scheduleName: schedule.name,
          testResult: 'error',
          error: error.message
        }
      });

      return {
        success: false,
        error: error.message,
        message: 'Schedule test failed'
      };
    }
  }
}

// Export singleton instance
const exportScheduler = new ExportScheduler();

module.exports = {
  ExportScheduler,
  exportScheduler
};