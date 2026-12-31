// Fix role_permissions migration by mapping role names to IDs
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
    console.log('re-migrating role_permissions...\n');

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
    console.log('Sample permission:', JSON.stringify(permissions[0]));

    const client = await pool.connect();

    try {
        // Get Roles Map
        const rolesRes = await client.query('SELECT id, name FROM roles');
        const roleMap = {};
        rolesRes.rows.forEach(r => {
            roleMap[r.name] = r.id;
        });
        console.log('Role Map:', roleMap);

        // Clear existing permissions
        await client.query('DELETE FROM role_permissions');
        console.log('Cleared existing permissions');

        let inserted = 0;
        for (const perm of permissions) {
            let roleId = perm.role_id;

            // If role_id is missing, try to lookup by role name
            if (!roleId && perm.role) {
                roleId = roleMap[perm.role];
            }

            // If still missing, skip or log error
            if (!roleId) {
                console.log(`Skipping permission with no role match: ${JSON.stringify(perm)}`);
                continue;
            }

            try {
                await client.query(`
          INSERT INTO role_permissions (role_id, resource, action, allowed)
          VALUES ($1, $2, $3, $4)
        `, [
                    roleId,
                    perm.resource,
                    perm.action,
                    perm.allowed === 1 || perm.allowed === true ? 1 : 0
                ]);
                inserted++;
            } catch (e) {
                // silent
            }
        }

        console.log(`\nâœ… Correctly Migrated ${inserted}/${permissions.length} permissions`);

    } finally {
        client.release();
        await pool.end();
    }
}

migrate().catch(console.error);
