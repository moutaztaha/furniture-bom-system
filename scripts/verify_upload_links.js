const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

// Usage:
//   node scripts/verify_upload_links.js
//   node scripts/verify_upload_links.js --fix-prefix
//
// This script checks that materials.image_path files exist in /uploads.
// Optionally, it can fix records whose image_path is missing the '/uploads/' prefix
// by prepending '/uploads/' when the file exists locally.

const ROOT = path.resolve(__dirname, '..');
const DB_PATH = path.join(ROOT, 'database', 'bom_system.db');
const UPLOADS_DIR = path.join(ROOT, 'uploads');

function parseArgs() {
  const args = process.argv.slice(2);
  return {
    fixPrefix: args.includes('--fix-prefix')
  };
}

async function run() {
  const opts = parseArgs();
  if (!fs.existsSync(DB_PATH)) {
    console.error('Database not found at', DB_PATH);
    process.exit(1);
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    console.error('Uploads directory not found at', UPLOADS_DIR);
    process.exit(1);
  }

  const db = new sqlite3.Database(DB_PATH);
  const rows = await new Promise((resolve, reject) => {
    db.all("SELECT id, name, image_path FROM materials WHERE image_path IS NOT NULL AND TRIM(image_path) <> ''", [], (err, rows) => {
      if (err) return reject(err);
      resolve(rows || []);
    });
  });

  let ok = 0, missing = 0, fixed = 0;
  const missingList = [];

  for (const r of rows) {
    const rel = String(r.image_path || '').trim();
    let filename = null;
    if (rel.startsWith('/uploads/')) {
      filename = path.basename(rel);
    } else {
      // May be a plain filename; try to interpret
      filename = path.basename(rel);
    }
    const full = path.join(UPLOADS_DIR, filename);
    if (fs.existsSync(full)) {
      ok++;
      // Optionally fix prefix when missing
      if (opts.fixPrefix && !rel.startsWith('/uploads/')) {
        await new Promise((resolve, reject) => {
          db.run('UPDATE materials SET image_path = ? WHERE id = ?', [`/uploads/${filename}`, r.id], (err) => err ? reject(err) : resolve());
        });
        fixed++;
      }
    } else {
      missing++;
      missingList.push({ id: r.id, name: r.name, image_path: rel });
    }
  }

  console.log(`Checked ${rows.length} materials.`);
  console.log(`Existing files: ${ok}`);
  if (opts.fixPrefix) console.log(`Fixed missing prefix: ${fixed}`);
  console.log(`Missing files: ${missing}`);
  if (missingList.length) {
    console.log('Missing file entries (top 20):');
    missingList.slice(0, 20).forEach(m => console.log(`  id=${m.id} name="${m.name}" image_path="${m.image_path}"`));
  }

  db.close();
}

run().catch(err => {
  console.error('Verification failed:', err.message);
  process.exit(1);
});