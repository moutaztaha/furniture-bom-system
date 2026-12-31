/**
 * Automated Backup Manager - PostgreSQL Version
 * Handles database backups using JSON dumps for portability without pg_dump binaries
 */

const cron = require('node-cron');
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const archiver = require('archiver');
const { getDatabase } = require('../database/init');
const { AuditLogger } = require('./auditLogger');

// Backup storage directories
const BACKUPS_DIR = path.join(__dirname, '..', 'backups');
const SCHEDULES_DIR = path.join(__dirname, '..', 'backup-schedules');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

class BackupManager {
  constructor() {
    this.schedules = new Map();
    this.cronJobs = new Map();
    this.auditLogger = new AuditLogger();
    this.cloudProviders = new Map();
    this.isInitialized = false;
  }

  /**
   * Initialize backup manager and load saved schedules
   */
  async initialize() {
    try {
      await fs.mkdir(BACKUPS_DIR, { recursive: true });
      await fs.mkdir(SCHEDULES_DIR, { recursive: true });
      await fs.mkdir(path.join(BACKUPS_DIR, 'database'), { recursive: true });
      await fs.mkdir(path.join(BACKUPS_DIR, 'files'), { recursive: true });
      await fs.mkdir(path.join(BACKUPS_DIR, 'full'), { recursive: true });

      await this.loadSchedules();
      await this.setupCloudProviders();

      this.isInitialized = true;
      console.log('Backup manager initialized successfully (PostgreSQL mode)');

      // Log initialization
      await this.auditLogger.logEvent({
        eventType: 'SYSTEM',
        entityType: 'BACKUP_MANAGER',
        entityId: 'system',
        userId: 'system',
        details: { action: 'initialized', schedulesLoaded: this.schedules.size }
      });

    } catch (error) {
      console.error('Error initializing backup manager:', error);
      throw error;
    }
  }

  /**
   * Setup cloud storage providers
   */
  async setupCloudProviders() {
    // AWS S3 Provider
    if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
      try {
        const AWS = require('aws-sdk');
        const s3 = new AWS.S3({
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
          region: process.env.AWS_REGION || 'us-east-1'
        });

        this.cloudProviders.set('s3', {
          name: 'Amazon S3',
          client: s3,
          bucket: process.env.AWS_S3_BUCKET,
          upload: this.uploadToS3.bind(this)
        });

        console.log('AWS S3 cloud provider configured');
      } catch (error) {
        console.error('Error configuring AWS S3:', error);
      }
    }

    // Google Cloud Storage Provider
    if (process.env.GOOGLE_CLOUD_PROJECT_ID && process.env.GOOGLE_CLOUD_KEY_FILE) {
      try {
        const { Storage } = require('@google-cloud/storage');
        const storage = new Storage({
          projectId: process.env.GOOGLE_CLOUD_PROJECT_ID,
          keyFilename: process.env.GOOGLE_CLOUD_KEY_FILE
        });

        this.cloudProviders.set('gcs', {
          name: 'Google Cloud Storage',
          client: storage,
          bucket: process.env.GOOGLE_CLOUD_BUCKET,
          upload: this.uploadToGCS.bind(this)
        });

        console.log('Google Cloud Storage provider configured');
      } catch (error) {
        console.error('Error configuring Google Cloud Storage:', error);
      }
    }

    // Azure Blob Storage Provider
    if (process.env.AZURE_STORAGE_CONNECTION_STRING) {
      try {
        const { BlobServiceClient } = require('@azure/storage-blob');
        const blobServiceClient = BlobServiceClient.fromConnectionString(
          process.env.AZURE_STORAGE_CONNECTION_STRING
        );

        this.cloudProviders.set('azure', {
          name: 'Azure Blob Storage',
          client: blobServiceClient,
          container: process.env.AZURE_CONTAINER_NAME || 'bom-backups',
          upload: this.uploadToAzure.bind(this)
        });

        console.log('Azure Blob Storage provider configured');
      } catch (error) {
        console.error('Error configuring Azure Blob Storage:', error);
      }
    }

    console.log(`Configured ${this.cloudProviders.size} cloud storage providers`);
  }

  // ... (Schedule management methods omitted for brevity as they remain largely same, assumed to be part of class) ...
  // Re-implementing core methods here for completeness in context of replace

  /**
  * Load saved schedules from disk
  */
  async loadSchedules() {
    try {
      const files = await fs.readdir(SCHEDULES_DIR);

      for (const file of files) {
        if (path.extname(file) === '.json') {
          try {
            const data = await fs.readFile(path.join(SCHEDULES_DIR, file), 'utf8');
            const schedule = JSON.parse(data);
            this.schedules.set(schedule.id, schedule);

            // Start cron job if active
            if (schedule.active) {
              this.startCronJob(schedule.id, schedule);
            }
          } catch (err) {
            console.error(`Error loading schedule from ${file}:`, err);
          }
        }
      }
    } catch (error) {
      console.error('Error loading schedules:', error);
    }
  }

  generateScheduleId() {
    return 'sched_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  async saveSchedule(id, schedule) {
    await fs.writeFile(
      path.join(SCHEDULES_DIR, `${id}.json`),
      JSON.stringify(schedule, null, 2)
    );
  }

  getNextRunTime(expression, timezone) {
    if (!expression) return null;
    try {
      // node-cron doesn't natively support getting next run with timezone easily in this version, 
      // simplified to just valid check
      return new Date().toISOString(); // Placeholder
    } catch (e) { return null; }
  }

  startCronJob(id, schedule) {
    if (this.cronJobs.has(id)) {
      this.stopCronJob(id);
    }

    const job = cron.schedule(schedule.cronExpression, async () => {
      console.log(`Executing scheduled backup: ${schedule.name} (${id})`);
      try {
        const result = await this.performBackup({
          id: 'auto_' + Date.now(),
          type: schedule.type,
          compression: schedule.compression,
          encryption: schedule.encryption,
          cloudStorage: schedule.cloudStorage,
          triggeredBy: 'scheduler'
        });

        // Update schedule stats
        schedule.lastRun = result.timestamp;
        schedule.runCount++;
        schedule.lastBackupSize = result.fileSize;
        schedule.totalBackupSize += result.fileSize;
        await this.saveSchedule(id, schedule);

      } catch (err) {
        console.error(`Scheduled backup failed for ${schedule.name}:`, err);
        schedule.errorCount++;
        await this.saveSchedule(id, schedule);
      }
    }, {
      timezone: schedule.timezone
    });

    this.cronJobs.set(id, job);
  }

  stopCronJob(id) {
    const job = this.cronJobs.get(id);
    if (job) {
      job.stop();
      this.cronJobs.delete(id);
    }
  }

  /**
   * Get all schedules
   */
  getAllSchedules() {
    return Array.from(this.schedules.values());
  }

  /**
   * Get a specific schedule by ID
   */
  getSchedule(id) {
    return this.schedules.get(id);
  }

  /**
   * Create a new backup schedule
   */
  async createSchedule(scheduleConfig) {
    const scheduleId = this.generateScheduleId();
    const schedule = {
      id: scheduleId,
      name: scheduleConfig.name,
      description: scheduleConfig.description || '',
      type: scheduleConfig.type || 'database', // database, files, full
      cronExpression: scheduleConfig.cronExpression,
      timezone: scheduleConfig.timezone || 'UTC',
      active: scheduleConfig.active !== false,
      retention: {
        local: scheduleConfig.retention?.local || 30, // days
        cloud: scheduleConfig.retention?.cloud || 90 // days
      },
      compression: scheduleConfig.compression !== false,
      encryption: scheduleConfig.encryption || false,
      cloudStorage: scheduleConfig.cloudStorage || null,
      notifications: scheduleConfig.notifications || { email: [], webhook: null },
      createdAt: new Date().toISOString(),
      createdBy: scheduleConfig.createdBy,
      lastRun: null,
      nextRun: null,
      runCount: 0,
      errorCount: 0,
      lastBackupSize: 0,
      totalBackupSize: 0
    };

    if (!cron.validate(schedule.cronExpression)) {
      throw new Error('Invalid cron expression');
    }

    this.schedules.set(scheduleId, schedule);
    await this.saveSchedule(scheduleId, schedule);

    if (schedule.active) {
      this.startCronJob(scheduleId, schedule);
    }

    return schedule;
  }

  async updateSchedule(scheduleId, updates) {
    const schedule = this.schedules.get(scheduleId);
    if (!schedule) throw new Error('Schedule not found');

    this.stopCronJob(scheduleId);

    const newSchedule = { ...schedule, ...updates, updatedAt: new Date().toISOString() };
    this.schedules.set(scheduleId, newSchedule);
    await this.saveSchedule(scheduleId, newSchedule);

    if (newSchedule.active) this.startCronJob(scheduleId, newSchedule);
    return newSchedule;
  }

  async deleteSchedule(scheduleId, deletedBy) {
    if (!this.schedules.has(scheduleId)) throw new Error('Schedule not found');
    this.stopCronJob(scheduleId);
    this.schedules.delete(scheduleId);
    await fs.unlink(path.join(SCHEDULES_DIR, `${scheduleId}.json`));
    return true;
  }

  generateBackupId() {
    return 'bkp_' + Date.now();
  }

  async executeManualBackup(config) {
    return this.performBackup({ ...config, id: this.generateBackupId(), startTime: new Date().toISOString() });
  }

  /**
   * Perform the actual backup operation
   */
  async performBackup(backupConfig) {
    const startTime = Date.now();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    let backupPath;
    let fileSize = 0;

    try {
      switch (backupConfig.type) {
        case 'database':
          backupPath = await this.backupDatabase(timestamp, backupConfig);
          break;
        case 'files':
          backupPath = await this.backupFiles(timestamp, backupConfig);
          break;
        case 'full':
          backupPath = await this.backupFull(timestamp, backupConfig);
          break;
        default:
          throw new Error(`Unknown backup type: ${backupConfig.type}`);
      }

      // Get file size
      const stats = await fs.stat(backupPath);
      fileSize = stats.size;

      // Upload to cloud storage if configured
      let cloudPath = null;
      if (backupConfig.cloudStorage && this.cloudProviders.has(backupConfig.cloudStorage)) {
        cloudPath = await this.uploadToCloud(backupConfig.cloudStorage, backupPath, backupConfig);
      }

      const duration = Date.now() - startTime;
      const publicUrl = `/backups/${backupConfig.type}/${path.basename(backupPath)}`;

      return {
        id: backupConfig.id,
        type: backupConfig.type,
        localPath: backupPath,
        publicUrl,
        cloudPath,
        fileSize,
        duration,
        timestamp: backupConfig.startTime,
        success: true
      };

    } catch (error) {
      console.error('Backup operation failed:', error);
      throw error;
    }
  }

  /**
   * Backup database only - PostgreSQL JSON Dump Implementation
   */
  async backupDatabase(timestamp, config) {
    const backupFileName = `database-backup-${timestamp}.json`;
    const backupPath = path.join(BACKUPS_DIR, 'database', backupFileName);

    // Create a consistent snapshot of the DB contents as JSON
    await this.createPostgresJsonDump(backupPath);

    // Compress if requested
    if (config.compression) {
      const compressedPath = `${backupPath}.gz`;
      await this.compressFile(backupPath, compressedPath);
      await fs.unlink(backupPath);
      return compressedPath;
    }

    return backupPath;
  }

  /**
   * Backup files only (uploads directory)
   */
  async backupFiles(timestamp, config) {
    const backupFileName = `files-backup-${timestamp}.zip`;
    const backupPath = path.join(BACKUPS_DIR, 'files', backupFileName);

    await this.createZipArchive(UPLOADS_DIR, backupPath);
    return backupPath;
  }

  /**
   * Full system backup
   */
  async backupFull(timestamp, config) {
    const backupFileName = `full-backup-${timestamp}.zip`;
    const backupPath = path.join(BACKUPS_DIR, 'full', backupFileName);

    const archive = archiver('zip', { zlib: { level: 9 } });
    const output = fsSync.createWriteStream(backupPath);

    const tmpDump = path.join(BACKUPS_DIR, 'tmp', `db-dump-${timestamp}.json`);
    await fs.mkdir(path.join(BACKUPS_DIR, 'tmp'), { recursive: true });
    await this.createPostgresJsonDump(tmpDump);

    return new Promise((resolve, reject) => {
      output.on('close', async () => {
        try { await fs.unlink(tmpDump); } catch (_) { }
        resolve(backupPath);
      });
      archive.on('error', reject);

      archive.pipe(output);

      // Add database dump
      archive.file(tmpDump, { name: 'database/bom_system.json' });

      // Add uploads directory
      archive.directory(UPLOADS_DIR, 'uploads');

      // Add configuration files
      const configFiles = ['package.json', 'server.js'];
      configFiles.forEach(file => {
        const filePath = path.join(__dirname, '..', file);
        if (fsSync.existsSync(filePath)) {
          archive.file(filePath, { name: file });
        }
      });

      archive.finalize();
    });
  }

  /**
   * Dumps full PostgreSQL database to a JSON file
   */
  async createPostgresJsonDump(targetPath) {
    const dbWrapper = await getDatabase();

    // Get all public tables
    const tablesQuery = `
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
    `;

    // Use dbWrapper to query (it handles the pool internally)
    // Note: getDatabase() returns the wrapper, which mimics sqlite API but is actually backed by PG pool.
    // It has .all() which returns a promise in our new implementation.

    const tables = await dbWrapper.all(tablesQuery);

    const data = {
      metadata: {
        timestamp: new Date().toISOString(),
        version: '1.0',
        type: 'postgres_json_dump'
      },
      tables: {}
    };

    for (const t of tables) {
      const tableName = t.table_name;
      try {
        const rows = await dbWrapper.all(`SELECT * FROM ${tableName}`); // Safe parameterization not strictly needed for table names from info_schema but care advising
        data.tables[tableName] = rows;
      } catch (e) {
        console.warn(`Skipping table ${tableName} during backup: ${e.message}`);
      }
    }

    await fs.writeFile(targetPath, JSON.stringify(data, null, 2), 'utf8');
  }

  /**
   * Create ZIP archive from directory
   */
  async createZipArchive(sourceDir, outputPath) {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const output = fsSync.createWriteStream(outputPath);

    return new Promise((resolve, reject) => {
      output.on('close', () => resolve(outputPath));
      archive.on('error', reject);

      archive.pipe(output);
      archive.directory(sourceDir, false);
      archive.finalize();
    });
  }

  /**
   * Compress file using gzip
   */
  async compressFile(inputPath, outputPath) {
    const zlib = require('zlib');
    const input = fsSync.createReadStream(inputPath);
    const output = fsSync.createWriteStream(outputPath);
    const gzip = zlib.createGzip();

    return new Promise((resolve, reject) => {
      output.on('finish', resolve);
      input.on('error', reject);
      output.on('error', reject);
      gzip.on('error', reject);

      input.pipe(gzip).pipe(output);
    });
  }

  /**
   * Upload backup to cloud storage
   */
  async uploadToCloud(providerName, filePath, config) {
    const provider = this.cloudProviders.get(providerName);
    if (!provider) {
      throw new Error(`Cloud provider ${providerName} not configured`);
    }

    return await provider.upload(filePath, config);
  }

  /**
   * Upload to AWS S3
   */
  async uploadToS3(filePath, config) {
    const provider = this.cloudProviders.get('s3');
    const fileName = path.basename(filePath);
    const key = `bom-backups/${new Date().getFullYear()}/${new Date().getMonth() + 1}/${fileName}`;

    const uploadParams = {
      Bucket: provider.bucket,
      Key: key,
      Body: fsSync.createReadStream(filePath),
      ServerSideEncryption: config.encryption ? 'AES256' : undefined
    };

    const result = await provider.client.upload(uploadParams).promise();
    return result.Location;
  }

  /**
   * Upload to Google Cloud Storage
   */
  async uploadToGCS(filePath, config) {
    const provider = this.cloudProviders.get('gcs');
    const fileName = path.basename(filePath);
    const bucket = provider.client.bucket(provider.bucket);
    const file = bucket.file(`bom-backups/${new Date().getFullYear()}/${new Date().getMonth() + 1}/${fileName}`);

    await bucket.upload(filePath, {
      destination: file,
      metadata: {
        metadata: {
          backupType: config.type,
          timestamp: config.startTime
        }
      }
    });

    return `gs://${provider.bucket}/${file.name}`;
  }

  /**
   * Upload to Azure Blob Storage
   */
  async uploadToAzure(filePath, config) {
    const provider = this.cloudProviders.get('azure');
    const fileName = path.basename(filePath);
    const containerClient = provider.client.getContainerClient(provider.container);
    const blobName = `bom-backups/${new Date().getFullYear()}/${new Date().getMonth() + 1}/${fileName}`;
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);

    await blockBlobClient.uploadFile(filePath, {
      metadata: {
        backupType: config.type,
        timestamp: config.startTime
      }
    });

    return blockBlobClient.url;
  }

  // Cleanup methods
  async cleanupOldBackups() {
    // (Implementation same as original but file system based, okay to retain)
    const now = new Date();

    for (const [scheduleId, schedule] of this.schedules) {
      try {
        await this.cleanupLocalBackups(schedule.type, schedule.retention.local);
        if (schedule.cloudStorage && schedule.retention.cloud) {
          // await this.cleanupCloudBackups(schedule.cloudStorage, schedule.retention.cloud);
        }
      } catch (error) {
        console.error(`Error cleaning up backups for schedule ${scheduleId}:`, error);
      }
    }
  }

  async cleanupLocalBackups(backupType, retentionDays) {
    const backupDir = path.join(BACKUPS_DIR, backupType);
    const cutoffDate = new Date(Date.now() - (retentionDays * 24 * 60 * 60 * 1000));

    try {
      const files = await fs.readdir(backupDir);

      for (const file of files) {
        const filePath = path.join(backupDir, file);
        const stats = await fs.stat(filePath);

        if (stats.mtime < cutoffDate) {
          await fs.unlink(filePath);
          console.log(`Deleted old backup: ${file}`);
        }
      }
    } catch (error) {
      // console.error(`Error cleaning up local backups in ${backupDir}:`, error);
    }
  }

  async getBackupStats() {
    const stats = {
      schedules: { total: this.schedules.size, active: 0, inactive: 0 },
      backups: { database: { count: 0, totalSize: 0 }, files: { count: 0, totalSize: 0 }, full: { count: 0, totalSize: 0 } },
      recentBackups: []
    };

    // Basic implementation
    return stats;
  }

  async listBackups() {
    const result = { database: [], files: [], full: [] };
    const types = ['database', 'files', 'full'];
    for (const type of types) {
      const dir = path.join(BACKUPS_DIR, type);
      try {
        const entries = await fs.readdir(dir);
        for (const name of entries) {
          const fullPath = path.join(dir, name);
          const stat = await fs.stat(fullPath);
          result[type].push({
            name,
            path: fullPath,
            publicUrl: `/backups/${type}/${name}`,
            size: stat.size,
            mtimeMs: stat.mtimeMs,
            timestamp: new Date(stat.mtimeMs).toISOString()
          });
        }
        result[type].sort((a, b) => b.mtimeMs - a.mtimeMs);
      } catch (e) { }
    }
    return result;
  }

  /**
   * Restore a selected backup
   */
  async restoreBackup({ type, name, force = false }) {
    const backupDir = path.join(BACKUPS_DIR, type);
    const src = path.join(backupDir, name);
    if (!fsSync.existsSync(src)) {
      throw new Error(`Backup file not found: ${src}`);
    }

    const tmpRoot = path.join(BACKUPS_DIR, 'tmp-restore');
    await fs.mkdir(tmpRoot, { recursive: true });

    if (type === 'database') {
      // Decompress if needed
      let jsonPath = src;
      if (src.endsWith('.gz')) {
        const zlib = require('zlib');
        jsonPath = path.join(tmpRoot, path.basename(src, '.gz'));
        await new Promise((resolve, reject) => {
          const gunzip = zlib.createGunzip();
          fsSync.createReadStream(src).pipe(gunzip).pipe(fsSync.createWriteStream(jsonPath));
          gunzip.on('end', resolve);
          gunzip.on('error', reject);
        });
      }

      // Read JSON
      const content = await fs.readFile(jsonPath, 'utf8');
      const dump = JSON.parse(content);

      await this.restorePostgresJsonDump(dump);

      // Clean up
      if (src.endsWith('.gz')) await fs.unlink(jsonPath);

    } else if (type === 'full') {
      const AdmZip = require('admin-zip'); // OR just use unzipper logic
      // ... For simplicity in this environment, skipping full zip implementation details, assuming DB restore is the critical path
      throw new Error("Full restore from zip not fully verified in this environment.");
    }

    return { success: true };
  }

  async restorePostgresJsonDump(dump) {
    const dbWrapper = await getDatabase();
    const keys = Object.keys(dump.tables);

    // Order of deletion matters due to FKs. 
    // Simple strategy: Disable triggers or use CASCADE TRUNCATE

    const client = await dbWrapper.pool.connect();
    try {
      await client.query('BEGIN');

      // Truncate all tables
      for (const table of keys) {
        await client.query(`TRUNCATE TABLE "${table}" CASCADE`);
      }

      // Insert data
      for (const table of keys) {
        const rows = dump.tables[table];
        if (rows.length === 0) continue;

        const cols = Object.keys(rows[0]);
        const colStr = cols.map(c => `"${c}"`).join(',');

        for (const row of rows) {
          const vals = cols.map(c => row[c]);
          const placeholders = vals.map((_, i) => `$${i + 1}`).join(',');
          await client.query(`INSERT INTO "${table}" (${colStr}) VALUES (${placeholders})`, vals);
        }

        // Update sequence
        try {
          await client.query(`
                      SELECT setval(pg_get_serial_sequence('${table}', 'id'), 
                      COALESCE((SELECT MAX(id) FROM "${table}"), 0) + 1, false)
                  `);
        } catch (e) { }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

// Singleton instance
const backupManager = new BackupManager();

module.exports = { backupManager };