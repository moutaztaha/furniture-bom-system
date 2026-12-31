/**
 * Migration: 006_fix_bom_versioning_fks
 * Description: Update FKs on bom_version_items and bom_change_log to allow materials deletion
 * - bom_version_items.material_id -> ON DELETE CASCADE
 * - bom_change_log.material_id -> ON DELETE SET NULL (preserve logs)
 */

module.exports = {
  up: async (db) => {
    await new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        // 1) Recreate bom_version_items with CASCADE on material_id
        db.run(`
          CREATE TABLE IF NOT EXISTS bom_version_items_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            version_id INTEGER NOT NULL,
            bom_id INTEGER NOT NULL,
            version_number INTEGER NOT NULL,
            material_id INTEGER NOT NULL,
            material_name TEXT NOT NULL,
            quantity REAL NOT NULL,
            unit_cost REAL NOT NULL,
            total_cost REAL NOT NULL,
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (version_id) REFERENCES bom_versions (id) ON DELETE CASCADE,
            FOREIGN KEY (bom_id) REFERENCES bom_models (id) ON DELETE CASCADE,
            FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE
          )
        `, (err) => {
          if (err) return reject(err);

          db.run(`
            INSERT INTO bom_version_items_new (
              id, version_id, bom_id, version_number, material_id, material_name,
              quantity, unit_cost, total_cost, notes, created_at
            )
            SELECT 
              id, version_id, bom_id, version_number, material_id, material_name,
              quantity, unit_cost, total_cost, notes, created_at
            FROM bom_version_items
          `, (err2) => {
            if (err2) return reject(err2);

            db.run('DROP TABLE bom_version_items', (err3) => {
              if (err3) return reject(err3);

              db.run('ALTER TABLE bom_version_items_new RENAME TO bom_version_items', (err4) => {
                if (err4) return reject(err4);

                // Recreate indexes if they existed
                db.run(`CREATE INDEX IF NOT EXISTS idx_bom_version_items_ver ON bom_version_items(version_id)`);
                db.run(`CREATE INDEX IF NOT EXISTS idx_bom_version_items_bom_ver ON bom_version_items(bom_id, version_number)`);
              });
            });
          });
        });

        // 2) Recreate bom_change_log with SET NULL on material_id
        db.run(`
          CREATE TABLE IF NOT EXISTS bom_change_log_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bom_id INTEGER NOT NULL,
            version_number INTEGER NOT NULL,
            change_type TEXT NOT NULL,
            field_name TEXT,
            old_value TEXT,
            new_value TEXT,
            material_id INTEGER,
            material_name TEXT,
            changed_by TEXT DEFAULT 'system',
            changed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            description TEXT,
            FOREIGN KEY (bom_id) REFERENCES bom_models (id) ON DELETE CASCADE,
            FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE SET NULL
          )
        `, (err) => {
          if (err) return reject(err);

          db.run(`
            INSERT INTO bom_change_log_new (
              id, bom_id, version_number, change_type, field_name, old_value, new_value,
              material_id, material_name, changed_by, changed_at, description
            )
            SELECT 
              id, bom_id, version_number, change_type, field_name, old_value, new_value,
              material_id, material_name, changed_by, changed_at, description
            FROM bom_change_log
          `, (err2) => {
            if (err2) return reject(err2);

            db.run('DROP TABLE bom_change_log', (err3) => {
              if (err3) return reject(err3);

              db.run('ALTER TABLE bom_change_log_new RENAME TO bom_change_log', (err4) => {
                if (err4) return reject(err4);

                // Recreate indexes
                db.run(`CREATE INDEX IF NOT EXISTS idx_bom_change_log_bom ON bom_change_log(bom_id)`);
                db.run(`CREATE INDEX IF NOT EXISTS idx_bom_change_log_ver ON bom_change_log(version_number)`);
                db.run(`CREATE INDEX IF NOT EXISTS idx_bom_change_log_type ON bom_change_log(change_type)`);
              });
            });
          });
        });

        db.run('COMMIT', (commitErr) => commitErr ? reject(commitErr) : resolve());
      });
    });
  }
};
