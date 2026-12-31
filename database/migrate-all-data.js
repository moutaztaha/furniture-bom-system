// Comprehensive SQLite to PostgreSQL migration
require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg');
const path = require('path');

const SQLITE_PATH = path.join(__dirname, 'bom_system.db');

// Tables to migrate in priority order
const TABLES_TO_MIGRATE = [
    // Critical - auth & permissions
    'users',
    'roles',
    'role_permissions',

    // Categories  
    'categories',
    'subcategories',

    // Materials (already done, but include for completeness)
    // 'materials', // Already migrated
    'material_price_history',

    // BOMs
    'bom_models',
    'bom_items',

    // Cabinet data
    'cabinet_templates',
    'cabinet_instances',
    'cabinet_parts',
    'cabinet_hardware',
    'cabinet_hardware_items',
    'edge_banding_materials',

    // Orders
    'orders',
    'order_items',

    // Accounting
    'accounting_accounts',
    'accounting_settings',

    // Other useful data
    'messages',
    'user_preferences',
    'user_sessions',
    'exchange_rates',
    'nesting_jobs',
    'cost_estimates',
    'actual_costs',
];

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function getSQLiteData(tableName) {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database(SQLITE_PATH, sqlite3.OPEN_READONLY);
        db.all(`SELECT * FROM "${tableName}"`, (err, rows) => {
            db.close();
            if (err) {
                if (err.message.includes('no such table')) {
                    resolve([]);
                } else {
                    reject(err);
                }
            } else {
                resolve(rows || []);
            }
        });
    });
}

async function migrateTable(tableName, rows) {
    if (rows.length === 0) {
        console.log(`  â­ï¸  ${tableName}: no data`);
        return 0;
    }

    const client = await pool.connect();
    let inserted = 0;

    try {
        // Disable FK constraints
        await client.query('SET session_replication_role = replica');

        // Clear existing data
        try {
            await client.query(`DELETE FROM "${tableName}"`);
        } catch (e) {
            // Table might not exist
        }

        const columns = Object.keys(rows[0]);

        for (const row of rows) {
            try {
                const values = columns.map(col => {
                    let val = row[col];
                    // Convert SQLite boolean integers to actual values
                    if (val === true) val = 1;
                    if (val === false) val = 0;
                    return val;
                });

                const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
                const columnsStr = columns.map(c => `"${c}"`).join(', ');

                await client.query(
                    `INSERT INTO "${tableName}" (${columnsStr}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
                    values
                );
                inserted++;
            } catch (e) {
                // Skip individual errors silently
            }
        }

        // Reset sequence
        try {
            await client.query(`
        SELECT setval(pg_get_serial_sequence('"${tableName}"', 'id'), 
          COALESCE((SELECT MAX(id) FROM "${tableName}"), 0) + 1, false)
      `);
        } catch (e) { }

        // Re-enable FK constraints
        await client.query('SET session_replication_role = DEFAULT');

    } finally {
        client.release();
    }

    console.log(`  âœ… ${tableName}: ${inserted}/${rows.length} rows`);
    return inserted;
}

async function migrate() {
    console.log('\nðŸš€ Comprehensive SQLite to PostgreSQL Migration\n');
    console.log('='.repeat(50));

    let totalMigrated = 0;

    for (const table of TABLES_TO_MIGRATE) {
        try {
            const rows = await getSQLiteData(table);
            const count = await migrateTable(table, rows);
            totalMigrated += count;
        } catch (e) {
            console.log(`  âŒ ${table}: ${e.message}`);
        }
    }

    console.log('\n' + '='.repeat(50));
    console.log(`\nâœ… Migration complete! ${totalMigrated} total rows migrated.\n`);

    await pool.end();
}

migrate().catch(console.error);
