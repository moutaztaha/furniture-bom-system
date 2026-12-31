/**
 * Migration: Add cost variance tables
 * Creates tables for tracking estimated vs actual costs
 */

const { getDatabase } = require('../init');

async function up() {
    const db = await getDatabase();

    return new Promise((resolve, reject) => {
        db.serialize(() => {
            // Cost estimates table
            db.run(`
        CREATE TABLE IF NOT EXISTS cost_estimates (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entity_type TEXT NOT NULL,
          entity_id INTEGER NOT NULL,
          estimated_cost REAL NOT NULL,
          breakdown TEXT,
          created_at TEXT DEFAULT (datetime('now')),
          UNIQUE(entity_type, entity_id)
        )
      `);

            // Actual costs table
            db.run(`
        CREATE TABLE IF NOT EXISTS actual_costs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entity_type TEXT NOT NULL,
          entity_id INTEGER NOT NULL,
          actual_cost REAL NOT NULL,
          category TEXT NOT NULL,
          description TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        )
      `);

            // Create indexes
            db.run(`CREATE INDEX IF NOT EXISTS idx_cost_estimates_entity ON cost_estimates(entity_type, entity_id)`);
            db.run(`CREATE INDEX IF NOT EXISTS idx_actual_costs_entity ON actual_costs(entity_type, entity_id)`, (err) => {
                if (err) reject(err);
                else {
                    console.log('[Migration] Cost variance tables created');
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
            db.run('DROP TABLE IF EXISTS actual_costs');
            db.run('DROP TABLE IF EXISTS cost_estimates', (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    });
}

module.exports = { up, down };
