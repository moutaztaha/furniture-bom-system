/**
 * Migration: Seed admin permissions for all resources
 * Ensures admin role has full access to all features
 */

const { getDatabase } = require('../init');

async function up() {
    const db = await getDatabase();

    // All resources and their actions from the permission schema
    const permissions = [
        // Users
        { resource: 'users', actions: ['read', 'create', 'update', 'delete'] },
        // Materials
        { resource: 'materials', actions: ['read', 'create', 'update', 'delete'] },
        // BOMs
        { resource: 'boms', actions: ['read', 'create', 'update', 'delete'] },
        // Orders
        { resource: 'orders', actions: ['read', 'create', 'update', 'delete'] },
        // Inventory
        { resource: 'inventory', actions: ['read', 'create', 'update', 'delete'] },
        // Purchase
        { resource: 'purchase', actions: ['read', 'create', 'update', 'approve'] },
        // Accounting
        { resource: 'accounting', actions: ['read', 'update', 'post', 'close'] },
        // HR
        { resource: 'hr', actions: ['read', 'update', 'approve'] },
        // MRP
        { resource: 'mrp', actions: ['read', 'run', 'confirm'] },
        // ECO
        { resource: 'eco', actions: ['read', 'update', 'approve'] },
        // Production
        { resource: 'production', actions: ['read', 'update', 'schedule'] },
        // Quality
        { resource: 'quality', actions: ['read', 'create', 'approve'] },
        // Cabinets
        { resource: 'cabinets', actions: ['read', 'create', 'update', 'delete'] },
        // Nesting
        { resource: 'nesting', actions: ['read', 'run', 'export'] },
        // Reports
        { resource: 'reports', actions: ['read', 'export'] },
        // System
        { resource: 'system', actions: ['read', 'manage'] }
    ];

    // Insert admin permissions for all resources/actions
    for (const { resource, actions } of permissions) {
        for (const action of actions) {
            await new Promise((resolve, reject) => {
                db.run(
                    `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES (?, ?, ?, 1)`,
                    ['admin', resource, action],
                    (err) => {
                        if (err) reject(err);
                        else resolve();
                    }
                );
            });
        }
    }

    // Also add some basic permissions for production_manager
    const pmPermissions = [
        { resource: 'users', actions: ['read'] },
        { resource: 'materials', actions: ['read', 'create', 'update'] },
        { resource: 'boms', actions: ['read', 'create', 'update', 'delete'] },
        { resource: 'orders', actions: ['read', 'create', 'update'] },
        { resource: 'inventory', actions: ['read', 'create', 'update'] },
        { resource: 'production', actions: ['read', 'update', 'schedule'] },
        { resource: 'quality', actions: ['read', 'create', 'approve'] },
        { resource: 'cabinets', actions: ['read', 'create', 'update', 'delete'] },
        { resource: 'nesting', actions: ['read', 'run', 'export'] },
        { resource: 'reports', actions: ['read', 'export'] },
        { resource: 'mrp', actions: ['read', 'run', 'confirm'] }
    ];

    for (const { resource, actions } of pmPermissions) {
        for (const action of actions) {
            await new Promise((resolve, reject) => {
                db.run(
                    `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES (?, ?, ?, 1)`,
                    ['production_manager', resource, action],
                    (err) => {
                        if (err) reject(err);
                        else resolve();
                    }
                );
            });
        }
    }

    console.log('Admin and production_manager permissions seeded successfully');
}

async function down() {
    // No-op - we don't want to remove permissions
}

module.exports = { up, down };
