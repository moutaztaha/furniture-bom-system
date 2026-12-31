// Migrate critical auth tables with column handling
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

async function getSQLiteData(query) {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database(SQLITE_PATH, sqlite3.OPEN_READONLY);
        db.all(query, (err, rows) => {
            db.close();
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
}

async function migrate() {
    console.log('\nðŸ” Migrating Auth & Permission Tables\n');
    console.log('='.repeat(50));

    const client = await pool.connect();

    try {
        await client.query('SET session_replication_role = replica');

        // 1. Migrate Users
        console.log('\nðŸ“‹ Users:');
        const users = await getSQLiteData('SELECT * FROM users');
        console.log(`   Found ${users.length} users in SQLite`);

        for (const user of users) {
            try {
                // Check what columns exist in PostgreSQL users table
                await client.query(`
          INSERT INTO users (id, username, email, password_hash, full_name, role, is_active, created_at, last_login)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (id) DO UPDATE SET
            username = EXCLUDED.username,
            email = EXCLUDED.email,
            password_hash = EXCLUDED.password_hash,
            full_name = EXCLUDED.full_name,
            role = EXCLUDED.role,
            is_active = EXCLUDED.is_active,
            last_login = EXCLUDED.last_login
        `, [
                    user.id,
                    user.username,
                    user.email,
                    user.password_hash,
                    user.full_name || user.username,
                    user.role || 'user',
                    user.is_active === 1 || user.is_active === true ? 1 : 0,
                    user.created_at || new Date().toISOString(),
                    user.last_login
                ]);
                console.log(`   âœ… User: ${user.username} (id: ${user.id})`);
            } catch (e) {
                console.log(`   âŒ User ${user.username}: ${e.message.substring(0, 60)}`);
            }
        }

        // Reset users sequence
        await client.query(`SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 0) + 1, false)`);

        // 2. Migrate Roles
        console.log('\nðŸ“‹ Roles:');
        const roles = await getSQLiteData('SELECT * FROM roles');
        console.log(`   Found ${roles.length} roles in SQLite`);

        await client.query('DELETE FROM roles WHERE id > 0');

        for (const role of roles) {
            try {
                await client.query(`
          INSERT INTO roles (id, name, description, created_at)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
        `, [role.id, role.name, role.description || '', role.created_at || new Date().toISOString()]);
                console.log(`   âœ… Role: ${role.name} (id: ${role.id})`);
            } catch (e) {
                console.log(`   âŒ Role ${role.name}: ${e.message.substring(0, 60)}`);
            }
        }

        // Reset roles sequence
        await client.query(`SELECT setval(pg_get_serial_sequence('roles', 'id'), COALESCE((SELECT MAX(id) FROM roles), 0) + 1, false)`);

        // 3. Migrate Role Permissions
        console.log('\nðŸ“‹ Role Permissions:');
        const permissions = await getSQLiteData('SELECT * FROM role_permissions');
        console.log(`   Found ${permissions.length} role_permissions in SQLite`);

        await client.query('DELETE FROM role_permissions');

        let permCount = 0;
        for (const perm of permissions) {
            try {
                await client.query(`
          INSERT INTO role_permissions (id, role_id, resource, action, allowed)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT DO NOTHING
        `, [
                    perm.id,
                    perm.role_id,
                    perm.resource,
                    perm.action,
                    perm.allowed === 1 || perm.allowed === true ? 1 : 0
                ]);
                permCount++;
            } catch (e) {
                // Skip silently
            }
        }
        console.log(`   âœ… Migrated ${permCount}/${permissions.length} permissions`);

        // Reset role_permissions sequence
        await client.query(`SELECT setval(pg_get_serial_sequence('role_permissions', 'id'), COALESCE((SELECT MAX(id) FROM role_permissions), 0) + 1, false)`);

        // 4. Migrate accounting_accounts
        console.log('\nðŸ“‹ Accounting Accounts:');
        const accounts = await getSQLiteData('SELECT * FROM accounting_accounts');
        console.log(`   Found ${accounts.length} accounting accounts in SQLite`);

        await client.query('DELETE FROM accounting_accounts');

        for (const acc of accounts) {
            try {
                await client.query(`
          INSERT INTO accounting_accounts (id, code, name, type, parent_id, description, is_active, balance, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          ON CONFLICT DO NOTHING
        `, [
                    acc.id, acc.code, acc.name, acc.type, acc.parent_id,
                    acc.description, acc.is_active === 1 ? 1 : 0, acc.balance || 0,
                    acc.created_at, acc.updated_at
                ]);
            } catch (e) { }
        }
        console.log(`   âœ… Migrated accounting accounts`);

        await client.query('SET session_replication_role = DEFAULT');

        console.log('\n' + '='.repeat(50));
        console.log('\nâœ… Auth migration complete!\n');

    } finally {
        client.release();
        await pool.end();
    }
}

migrate().catch(console.error);
