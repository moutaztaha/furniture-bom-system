require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function check() {
    const client = await pool.connect();
    try {
        // Check 'admin' role ID
        const roleRes = await client.query("SELECT id FROM roles WHERE name = 'admin'");
        const adminId = roleRes.rows[0]?.id;
        console.log(`Admin ID: ${adminId}`);

        // Check count of permissions for admin
        const countRes = await client.query("SELECT count(*) FROM role_permissions WHERE role_id = $1", [adminId]);
        console.log(`Admin permissions count: ${countRes.rows[0].count}`);

        // Test the JOIN query used in auth.js
        const joinRes = await client.query(`
        SELECT count(*) as count
        FROM role_permissions rp
        JOIN roles r ON rp.role_id = r.id
        WHERE r.name = 'admin' AND rp.allowed = 1
    `);
        console.log(`Admin valid permissions (JOIN): ${joinRes.rows[0].count}`);

        // Check for NULL role_ids
        const nullRes = await client.query("SELECT count(*) FROM role_permissions WHERE role_id IS NULL");
        console.log(`NULL role_ids: ${nullRes.rows[0].count}`);

    } catch (e) {
        console.error(e);
    } finally {
        client.release();
        pool.end();
    }
}

check();
