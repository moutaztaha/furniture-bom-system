/**
 * Migration: Create offcuts table for remnant material tracking
 * Allows reusing leftover pieces from previous nesting jobs
 */

const { getDatabase } = require('../init');

async function up() {
    const db = await getDatabase();

    return new Promise((resolve, reject) => {
        db.serialize(() => {
            // Offcuts/Remnants table
            db.run(`
        CREATE TABLE IF NOT EXISTS offcuts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          material_id INTEGER NOT NULL,
          width_mm REAL NOT NULL,
          height_mm REAL NOT NULL,
          location TEXT,
          source_job_id TEXT,
          source_sheet_index INTEGER,
          is_available BOOLEAN DEFAULT 1,
          quality TEXT DEFAULT 'good',
          notes TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        )
      `, (err) => {
                if (err) console.error('Error creating offcuts table:', err);
            });

            // Index for quick lookup
            db.run(`
        CREATE INDEX IF NOT EXISTS idx_offcuts_material_available 
        ON offcuts(material_id, is_available)
      `);

            // Defect zones table for marking damaged areas on sheets
            db.run(`
        CREATE TABLE IF NOT EXISTS defect_zones (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sheet_type TEXT NOT NULL,
          material_id INTEGER,
          x_mm REAL NOT NULL,
          y_mm REAL NOT NULL,
          width_mm REAL NOT NULL,
          height_mm REAL NOT NULL,
          defect_type TEXT DEFAULT 'damage',
          severity TEXT DEFAULT 'minor',
          notes TEXT,
          is_active BOOLEAN DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        )
      `, (err) => {
                if (err) console.error('Error creating defect_zones table:', err);
                else {
                    console.log('Offcuts and defect_zones tables created successfully');
                    resolve();
                }
            });
        });
    });
}

async function down() {
    const db = await getDatabase();

    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run('DROP TABLE IF EXISTS defect_zones');
            db.run('DROP TABLE IF EXISTS offcuts', (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    });
}

module.exports = { up, down };

// Run if executed directly
if (require.main === module) {
    up().then(() => {
        console.log('Migration complete');
        process.exit(0);
    }).catch(err => {
        console.error('Migration failed:', err);
        process.exit(1);
    });
}
