require('dotenv').config();
const { getDatabase } = require('./database/init');

const RESOURCES = [
    { key: 'materials', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'boms', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'orders', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'inventory', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'purchase', actions: ['read', 'create', 'update', 'approve'] },
    { key: 'accounting', actions: ['read', 'update', 'post', 'close'] },
    { key: 'hr', actions: ['read', 'update', 'approve'] },
    { key: 'mrp', actions: ['read', 'run', 'confirm'] },
    { key: 'eco', actions: ['read', 'update', 'approve'] },
    { key: 'production', actions: ['read', 'update', 'schedule'] },
    { key: 'quality', actions: ['read', 'create', 'approve'] },
    { key: 'cabinets', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'nesting', actions: ['read', 'run', 'export'] },
    { key: 'reports', actions: ['read', 'export'] },
    { key: 'users', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'system', actions: ['read', 'manage'] },
    { key: 'suppliers', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'requisitions', actions: ['read', 'create', 'approve', 'delete'] },
    { key: 'hardware', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'edge_banding', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'assembly', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'cost_variance', actions: ['read', 'export'] },
    { key: 'templates', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'cnc', actions: ['read', 'export', 'configure'] },
    { key: 'docs', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'automation', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'offcuts', actions: ['read', 'create', 'update', 'delete'] },
    { key: 'analytics', actions: ['read', 'export'] },
    { key: 'audit', actions: ['read', 'export'] },
    { key: 'backup', actions: ['read', 'create', 'restore'] }
];

async function seedAdmin() {
    try {
        const db = await getDatabase();
        console.log('Seeding admin permissions into existing Postgres container...');

        const adminRoleResult = await db.pool.query("SELECT id FROM roles WHERE name = 'admin'");
        if (adminRoleResult.rows.length === 0) {
            console.log('Admin role not found?!');
            process.exit(1);
        }
        const adminRoleId = adminRoleResult.rows[0].id;

        for (const res of RESOURCES) {
            for (const action of res.actions) {
                await db.pool.query(`
                    INSERT INTO role_permissions (role_id, resource, action, allowed)
                    VALUES ($1, $2, $3, 1)
                    ON CONFLICT (role_id, resource, action) DO NOTHING
                `, [adminRoleId, res.key, action]);
            }
        }

        console.log('Admin permissions successfully seeded!');
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
seedAdmin();
