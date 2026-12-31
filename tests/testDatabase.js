/**
 * Test Database Setup
 * Creates an in-memory SQLite database for isolated testing
 * This does NOT affect your real database (bom.db)
 */

const sqlite3 = require('sqlite3').verbose();
let testDb = null;

/**
 * Create fresh in-memory database for tests
 */
function createTestDatabase() {
    return new Promise((resolve, reject) => {
        testDb = new sqlite3.Database(':memory:', (err) => {
            if (err) {
                reject(err);
                return;
            }

            // Create essential tables
            testDb.serialize(() => {
                // Materials table
                testDb.run(`
          CREATE TABLE IF NOT EXISTS materials (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            sku TEXT,
            category_id INTEGER,
            quantity REAL DEFAULT 0,
            cost_per_unit REAL DEFAULT 0,
            unit TEXT DEFAULT 'pcs',
            reorder_point REAL DEFAULT 0,
            supplier_id INTEGER,
            image_path TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
          )
        `);

                // Cost estimates table
                testDb.run(`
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
                testDb.run(`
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

                // BOMs table
                testDb.run(`
          CREATE TABLE IF NOT EXISTS boms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            description TEXT,
            version INTEGER DEFAULT 1,
            total_cost REAL DEFAULT 0,
            category_id INTEGER,
            image_url TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
          )
        `);

                // Orders table
                testDb.run(`
          CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_name TEXT,
            status TEXT DEFAULT 'pending',
            total REAL DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
          )
        `, (err) => {
                    if (err) reject(err);
                    else resolve(testDb);
                });
            });
        });
    });
}

/**
 * Get the test database instance
 */
function getTestDatabase() {
    return testDb;
}

/**
 * Close and cleanup test database
 */
function closeTestDatabase() {
    return new Promise((resolve) => {
        if (testDb) {
            testDb.close(() => {
                testDb = null;
                resolve();
            });
        } else {
            resolve();
        }
    });
}

/**
 * Reset test database (clear all data)
 */
function resetTestDatabase() {
    return new Promise((resolve, reject) => {
        if (!testDb) {
            resolve();
            return;
        }

        testDb.serialize(() => {
            testDb.run('DELETE FROM materials');
            testDb.run('DELETE FROM cost_estimates');
            testDb.run('DELETE FROM actual_costs');
            testDb.run('DELETE FROM boms');
            testDb.run('DELETE FROM orders', (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    });
}

/**
 * Seed test data
 */
function seedTestData() {
    return new Promise((resolve, reject) => {
        if (!testDb) {
            reject(new Error('No test database'));
            return;
        }

        testDb.serialize(() => {
            // Seed some test materials
            testDb.run(`
        INSERT INTO materials (name, sku, quantity, cost_per_unit, unit)
        VALUES 
          ('Test Plywood', 'PLY-001', 100, 45.00, 'sheet'),
          ('Test MDF', 'MDF-001', 50, 30.00, 'sheet'),
          ('Test Screws', 'SCR-001', 1000, 0.05, 'pcs')
      `, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    });
}

module.exports = {
    createTestDatabase,
    getTestDatabase,
    closeTestDatabase,
    resetTestDatabase,
    seedTestData
};
