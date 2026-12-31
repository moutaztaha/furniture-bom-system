/**
 * Database Migration: Reorder Rules
 * Creates the reorder_rules table used by routes/reorder.js
 */

const logger = require('../../utils/logger');

async function up(db) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // Create reorder_rules table
      db.run(
        `
          CREATE TABLE IF NOT EXISTS reorder_rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            material_id INTEGER NOT NULL,
            supplier_id INTEGER NOT NULL,
            reorder_point REAL NOT NULL,
            reorder_quantity REAL NOT NULL,
            auto_reorder INTEGER DEFAULT 0,
            lead_time_days INTEGER,
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE,
            FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
            UNIQUE(material_id, supplier_id)
          )
        `,
        (err) => {
          if (err) {
            console.error('Error creating reorder_rules table:', err);
            reject(err);
            return;
          }
          // Create helpful indexes
          const indexes = [
            "CREATE INDEX IF NOT EXISTS idx_reorder_rules_material ON reorder_rules(material_id)",
            "CREATE INDEX IF NOT EXISTS idx_reorder_rules_supplier ON reorder_rules(supplier_id)",
            "CREATE INDEX IF NOT EXISTS idx_reorder_rules_autoreorder ON reorder_rules(auto_reorder)",
            "CREATE INDEX IF NOT EXISTS idx_reorder_rules_created ON reorder_rules(created_at)"
          ];

          let created = 0;
          indexes.forEach((sql) => {
            db.run(sql, (idxErr) => {
              if (idxErr) {
                console.error('Error creating index for reorder_rules:', idxErr);
                // Do not reject on index creation failure; the table exists.
              }
              created++;
              if (created === indexes.length) {
                console.log('Reorder rules migration completed successfully');
                resolve();
              }
            });
          });
        }
      );
    });
  });
}

async function down(db) {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run('DROP TABLE IF EXISTS reorder_rules', (err) => {
        if (err) {
          console.error('Error dropping reorder_rules table:', err);
          reject(err);
          return;
        }
        console.log('Reorder rules migration rolled back successfully');
        resolve();
      });
    });
  });
}

module.exports = { up, down };
