/**
 * Database Migration Script
 * Migrates data from SQLite to PostgreSQL
 * 
 * Usage:
 *   node database/migrate-to-postgres.js
 * 
 * Prerequisites:
 *   1. PostgreSQL server must be running
 *   2. Database must exist (create with: createdb bom_system)
 *   3. Configure .env with PostgreSQL credentials
 */

require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg');
const path = require('path');

const SQLITE_PATH = path.join(__dirname, '..', 'data', 'bom_system.db');

// Tables to migrate in order (respecting foreign key dependencies)
const TABLES_IN_ORDER = [
    'categories',
    'subcategories',
    'materials',
    'material_price_history',
    'bom_models',
    'bom_items',
    'users',
    'user_permissions',
    'orders',
    'order_items',
    'messages',
    'roles',
    'product_bundles',
    'bundle_items',
    'purchase_orders',
    'purchase_order_items',
    'user_preferences',
    'cabinet_templates',
    'cabinet_instances',
    'cabinet_parts',
    'edge_banding_materials',
    'cabinet_hardware',
    'cabinet_hardware_items'
];

async function getSQLiteData(tableName) {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database(SQLITE_PATH, (err) => {
            if (err) return reject(err);

            db.all(`SELECT * FROM ${tableName}`, [], (err, rows) => {
                db.close();
                if (err) {
                    // Table might not exist
                    if (err.message.includes('no such table')) {
                        console.log(`  ⚠️  Table ${tableName} does not exist in SQLite, skipping...`);
                        resolve([]);
                    } else {
                        reject(err);
                    }
                } else {
                    resolve(rows);
                }
            });
        });
    });
}

async function insertIntoPostgres(pool, tableName, rows) {
    if (rows.length === 0) {
        console.log(`  ⏭️  No data to migrate for ${tableName}`);
        return 0;
    }

    const client = await pool.connect();
    let inserted = 0;

    try {
        // Get column names from first row
        const columns = Object.keys(rows[0]);

        for (const row of rows) {
            const values = columns.map(col => {
                let val = row[col];
                // Handle boolean conversion
                if (val === 1 || val === true) val = true;
                if (val === 0 && typeof row[col] === 'number' && col.includes('is_')) val = false;
                return val;
            });

            const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
            const columnsStr = columns.map(c => `"${c}"`).join(', ');

            const query = `
                INSERT INTO ${tableName} (${columnsStr}) 
                VALUES (${placeholders})
                ON CONFLICT DO NOTHING
            `;

            try {
                await client.query(query, values);
                inserted++;
            } catch (insertErr) {
                console.log(`    ⚠️  Failed to insert row in ${tableName}:`, insertErr.message);
            }
        }

        // Reset sequence to max id + 1
        try {
            await client.query(`
                SELECT setval(pg_get_serial_sequence('${tableName}', 'id'), 
                    COALESCE((SELECT MAX(id) FROM ${tableName}), 0) + 1, false)
            `);
        } catch (seqErr) {
            // Table might not have id column or sequence
        }

    } finally {
        client.release();
    }

    return inserted;
}

async function migrate() {
    console.log('\n🚀 Starting SQLite to PostgreSQL Migration\n');
    console.log('━'.repeat(50));

    // Connect to PostgreSQL
    const pool = new Pool({
        host: process.env.POSTGRES_HOST || 'localhost',
        port: parseInt(process.env.POSTGRES_PORT || '5432'),
        user: process.env.POSTGRES_USER || 'postgres',
        password: process.env.POSTGRES_PASSWORD || 'postgres',
        database: process.env.POSTGRES_DB || 'bom_system',
    });

    try {
        // Test connection
        const client = await pool.connect();
        console.log('✅ Connected to PostgreSQL\n');
        client.release();

        // Initialize schema first
        console.log('📋 Initializing PostgreSQL schema...');
        process.env.DB_TYPE = 'postgres';
        const { initializeDatabase } = require('./init');
        await initializeDatabase();
        console.log('✅ Schema initialized\n');

        // Migrate each table
        console.log('📦 Migrating data...\n');

        let totalMigrated = 0;

        for (const table of TABLES_IN_ORDER) {
            process.stdout.write(`  📄 ${table}... `);

            try {
                const rows = await getSQLiteData(table);
                if (rows.length > 0) {
                    const count = await insertIntoPostgres(pool, table, rows);
                    console.log(`✅ ${count}/${rows.length} rows`);
                    totalMigrated += count;
                } else {
                    console.log(`⏭️  empty`);
                }
            } catch (err) {
                console.log(`❌ Error: ${err.message}`);
            }
        }

        console.log('\n' + '━'.repeat(50));
        console.log(`\n✅ Migration complete! ${totalMigrated} total rows migrated.\n`);
        console.log('📝 Next steps:');
        console.log('   1. Update .env: Set DB_TYPE=postgres');
        console.log('   2. Restart the application');
        console.log('   3. Verify data in PostgreSQL\n');

    } catch (err) {
        console.error('\n❌ Migration failed:', err.message);
        console.error(err);
    } finally {
        await pool.end();
    }
}

// Run migration
migrate().catch(console.error);
