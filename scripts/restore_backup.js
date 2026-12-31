const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execSync } = require('child_process');

// Usage examples:
//   node scripts/restore_backup.js --type database --latest
//   node scripts/restore_backup.js --type database --file backups/database/database-backup-2025-10-29T17-31-43-104Z.db.gz
//   node scripts/restore_backup.js --type files --latest
//   node scripts/restore_backup.js --type full --file backups/full/full-backup-2025-10-29T17-26-37-657Z.zip
//
// This script restores backups created by utils/backupManager.js.
// It supports restoring the database, files (uploads), or a full system backup.

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'database');
const DB_PATH = path.join(DATA_DIR, 'bom_system.db');
const BACKUPS_DIR = path.join(ROOT, 'backups');
const UPLOADS_DIR = path.join(ROOT, 'uploads');

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--type') opts.type = args[++i];
    else if (a === '--file') opts.file = args[++i];
    else if (a === '--latest') opts.latest = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
  }
  return opts;
}

function ensureDirs() {
  for (const p of [DATA_DIR, BACKUPS_DIR, UPLOADS_DIR]) {
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  }
}

function findLatest(dir, predicate = () => true) {
  const files = fs.readdirSync(dir)
    .filter(f => predicate(f))
    .map(f => ({ f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return files.length ? path.join(dir, files[0].f) : null;
}

function backupCurrentDb() {
  if (fs.existsSync(DB_PATH)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const bak = path.join(DATA_DIR, `bom_system.db.bak-${stamp}`);
    fs.copyFileSync(DB_PATH, bak);
    return bak;
  }
  return null;
}

function gunzipToTemp(srcGz) {
  const tmpDir = path.join(BACKUPS_DIR, 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const outPath = path.join(tmpDir, path.basename(srcGz, '.gz'));
  const gunzip = zlib.createGunzip();
  fs.createReadStream(srcGz).pipe(gunzip).pipe(fs.createWriteStream(outPath));
  return new Promise((resolve, reject) => {
    gunzip.on('end', () => resolve(outPath));
    gunzip.on('error', reject);
  });
}

function expandZip(zipPath, destDir) {
  if (process.platform === 'win32') {
    // Use PowerShell Expand-Archive (available by default on Windows 10+)
    const cmd = `powershell -NoProfile -Command "Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force"`;
    execSync(cmd, { stdio: 'inherit' });
  } else {
    // Try using 'unzip' if available
    try {
      execSync(`unzip -o "${zipPath}" -d "${destDir}"`, { stdio: 'inherit' });
    } catch (e) {
      throw new Error('Zip extraction requires PowerShell Expand-Archive (Windows) or unzip (Unix).');
    }
  }
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

async function restoreDatabase(opts) {
  const backupDir = path.join(BACKUPS_DIR, 'database');
  const src = opts.latest ? findLatest(backupDir, f => f.endsWith('.db.gz')) : path.resolve(ROOT, opts.file);
  if (!src || !fs.existsSync(src)) throw new Error('Database backup file not found');

  if (!opts.force) {
    console.warn('Please STOP your server before restoring the database to avoid file locks. Use --force to skip this warning.');
  }

  const bakPath = backupCurrentDb();
  console.log(bakPath ? `Backed up current DB to ${bakPath}` : 'No existing DB to backup.');

  const restoredDbPath = await gunzipToTemp(src);
  if (!opts.dryRun) fs.copyFileSync(restoredDbPath, DB_PATH);
  console.log(`Database restored from ${src} to ${DB_PATH}`);
}

async function restoreFiles(opts) {
  const backupDir = path.join(BACKUPS_DIR, 'files');
  const src = opts.latest ? findLatest(backupDir, f => f.endsWith('.zip')) : path.resolve(ROOT, opts.file);
  if (!src || !fs.existsSync(src)) throw new Error('Files backup (zip) not found');

  const tmpDir = path.join(BACKUPS_DIR, 'tmp', `files-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  expandZip(src, tmpDir);
  // files backup should contain the uploads content at root of zip
  copyDir(tmpDir, UPLOADS_DIR);
  console.log(`Uploads restored from ${src} to ${UPLOADS_DIR}`);
}

async function restoreFull(opts) {
  const backupDir = path.join(BACKUPS_DIR, 'full');
  const src = opts.latest ? findLatest(backupDir, f => f.endsWith('.zip')) : path.resolve(ROOT, opts.file);
  if (!src || !fs.existsSync(src)) throw new Error('Full backup (zip) not found');

  if (!opts.force) {
    console.warn('Please STOP your server before restoring the database to avoid file locks. Use --force to skip this warning.');
  }

  const tmpDir = path.join(BACKUPS_DIR, 'tmp', `full-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  expandZip(src, tmpDir);

  // Expect structure: tmpDir/database/bom_system.db and tmpDir/uploads/*
  const extractedDb = path.join(tmpDir, 'database', 'bom_system.db');
  const extractedUploads = path.join(tmpDir, 'uploads');

  if (!fs.existsSync(extractedDb)) {
    throw new Error('Extracted DB not found in full backup at database/bom_system.db');
  }
  if (!fs.existsSync(extractedUploads)) {
    console.warn('Extracted uploads folder not found in full backup. Proceeding with DB restore only.');
  }

  const bakPath = backupCurrentDb();
  console.log(bakPath ? `Backed up current DB to ${bakPath}` : 'No existing DB to backup.');

  fs.copyFileSync(extractedDb, DB_PATH);
  console.log(`Database restored from ${src} to ${DB_PATH}`);
  if (fs.existsSync(extractedUploads)) {
    copyDir(extractedUploads, UPLOADS_DIR);
    console.log(`Uploads restored from ${src} to ${UPLOADS_DIR}`);
  }
}

async function main() {
  ensureDirs();
  const opts = parseArgs();
  if (!opts.type || (!opts.latest && !opts.file)) {
    console.error('Usage: node scripts/restore_backup.js --type <database|files|full> (--latest | --file <path>) [--force] [--dry-run]');
    process.exit(1);
  }

  try {
    if (opts.type === 'database') await restoreDatabase(opts);
    else if (opts.type === 'files') await restoreFiles(opts);
    else if (opts.type === 'full') await restoreFull(opts);
    else throw new Error('Invalid --type. Use database | files | full');
    console.log('Restore completed successfully.');
  } catch (err) {
    console.error('Restore failed:', err.message);
    process.exit(1);
  }
}

main();