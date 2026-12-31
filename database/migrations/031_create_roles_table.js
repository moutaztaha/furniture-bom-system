const { getDatabase } = require('../init');

module.exports.up = async (db) => {
    await new Promise((resolve, reject) => db.serialize(() => {
        db.run('BEGIN');

        // Create roles table
        db.run('DROP TABLE IF EXISTS roles');
        db.run(`
      CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        label TEXT NOT NULL,
        description TEXT,
        is_system BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

        // Insert default roles
        const roles = [
            { name: 'admin', label: 'Administrator', description: 'Full system access', is_system: 1 },
            { name: 'production_manager', label: 'Production Manager', description: 'Manage production and materials', is_system: 1 },
            { name: 'production_engineer', label: 'Production Engineer', description: 'Production planning and engineering', is_system: 1 },
            { name: 'accountant', label: 'Accountant', description: 'View costs and financial data', is_system: 1 },
            { name: 'viewer', label: 'Viewer', description: 'Read-only access', is_system: 1 }
        ];

        const stmt = db.prepare('INSERT OR IGNORE INTO roles (name, label, description, is_system) VALUES (?, ?, ?, ?)');
        roles.forEach(role => {
            stmt.run(role.name, role.label, role.description, role.is_system);
        });
        stmt.finalize();

        db.run('COMMIT', [], (err) => {
            if (err) reject(err);
            else resolve();
        });
    }));
};
