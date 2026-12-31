// Fix role_permissions migration with CREATE TABLE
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
    console.log('Migrating role_permissions...\n');

    // Get SQLite permissions
    const sqliteDb = new sqlite3.Database(SQLITE_PATH, sqlite3.OPEN_READONLY);

    const permissions = await new Promise((resolve, reject) => {
        sqliteDb.all('SELECT * FROM role_permissions', (err, rows) => {
            sqliteDb.close();
            if (err) reject(err);
            else resolve(rows);
        });
    });

    console.log(`Found ${permissions.length} permissions in SQLite`);

    const client = await pool.connect();

    try {
        // Create table if not exists with correct schema
        await client.query(`
        CREATE TABLE IF NOT EXISTS role_permissions (
            id SERIAL PRIMARY KEY,
            role_id INTEGER REFERENCES roles(id) ON DELETE CASCADE,
            resource VARCHAR(100) NOT NULL,
            action VARCHAR(50) NOT NULL,
            allowed INTEGER DEFAULT 1,
            UNIQUE(role_id, resource, action)
        )
    `);
        console.log('Ensured role_permissions table exists');

        // Get PostgreSQL column info
        const pgCols = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'role_permissions' ORDER BY ordinal_position
    `);
        console.log('\nPostgreSQL columns:', pgCols.rows.map(c => `${c.column_name}(${c.data_type})`).join(', '));

        // Clear existing permissions
        await client.query('DELETE FROM role_permissions');
        console.log('\nCleared existing permissions');

        let inserted = 0;
        for (const perm of permissions) {
            try {
                const result = await client.query(`
          INSERT INTO role_permissions (role_id, resource, action, allowed)
          VALUES ($1, $2, $3, $4)
        `, [
                    perm.role_id,
                    perm.resource,
                    perm.action,
                    perm.allowed === 1 || perm.allowed === true ? 1 : 0
                ]);
                inserted++;
            } catch (e) {
                if (inserted === 0) {
                    console.log('First error:', e.message);
                }
            }
        }

        console.log(`\nâœ… Migrated ${inserted}/${permissions.length} permissions`);

    } finally {
        client.release();
        await pool.end();
    }
}

migrate().catch(console.error);
