// Force migrate all materials from SQLite to PostgreSQL
require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg');
const path = require('path');

const SQLITE_PATH = path.join(__dirname, 'bom_system.db');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function migrate() {
    console.log('Force migrating materials from SQLite to PostgreSQL...\n');

    // Get materials from SQLite
    const sqlitedb = new sqlite3.Database(SQLITE_PATH);

    const materials = await new Promise((resolve, reject) => {
        sqlitedb.all('SELECT * FROM materials', (err, rows) => {
            sqlitedb.close();
            if (err) reject(err);
            else resolve(rows);
        });
    });

    console.log(`Found ${materials.length} materials in SQLite`);

    // Clear materials in PostgreSQL and insert new ones
    const client = await pool.connect();

    try {
        // Disable foreign key checks temporarily
        await client.query('SET session_replication_role = replica');

        // Delete existing materials
        await client.query('DELETE FROM materials');
        console.log('Cleared existing materials from PostgreSQL');

        let inserted = 0;
        for (const mat of materials) {
            try {
                // Get columns dynamically
                const columns = Object.keys(mat).filter(k => mat[k] !== undefined);
                const values = columns.map(col => mat[col]);
                const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
                const columnsStr = columns.map(c => `"${c}"`).join(', ');

                await client.query(
                    `INSERT INTO materials (${columnsStr}) VALUES (${placeholders})`,
                    values
                );
                inserted++;
            } catch (e) {
                console.log(`Skipped ${mat.name}: ${e.message.substring(0, 50)}`);
            }
        }

        // Reset sequence
        await client.query(`
      SELECT setval(pg_get_serial_sequence('materials', 'id'), 
        COALESCE((SELECT MAX(id) FROM materials), 0) + 1, false)
    `);

        // Re-enable foreign key checks
        await client.query('SET session_replication_role = DEFAULT');

        console.log(`\nâœ… Migrated ${inserted}/${materials.length} materials`);

        // Verify
        const count = await client.query('SELECT COUNT(*) FROM materials');
        console.log(`PostgreSQL now has: ${count.rows[0].count} materials`);

    } finally {
        client.release();
        await pool.end();
    }
}

migrate().catch(console.error);
