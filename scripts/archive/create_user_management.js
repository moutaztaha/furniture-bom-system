const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const path = require('path');

// Use the same database file as the server to avoid mismatches
const dbPath = path.join(__dirname, 'database', 'bom_system.db');

async function createUserManagementTables() {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        console.error('Error opening database:', err);
        reject(err);
        return;
      }
      console.log('Connected to SQLite database for user management setup');
    });

    // Create users table
    const createUsersTable = `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username VARCHAR(50) UNIQUE NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(100) NOT NULL,
        role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'production_manager', 'production_engineer', 'accountant')),
        is_active BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login DATETIME,
        created_by INTEGER,
        FOREIGN KEY (created_by) REFERENCES users(id)
      )
    `;

    // Create user sessions table for session management
    const createSessionsTable = `
      CREATE TABLE IF NOT EXISTS user_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        session_token VARCHAR(255) UNIQUE NOT NULL,
        expires_at DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        ip_address VARCHAR(45),
        user_agent TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `;

    // Create user activity log table
    const createActivityLogTable = `
      CREATE TABLE IF NOT EXISTS user_activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        action VARCHAR(100) NOT NULL,
        resource VARCHAR(100),
        resource_id INTEGER,
        details TEXT,
        ip_address VARCHAR(45),
        user_agent TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )
    `;

    // Create role permissions table for fine-grained control
    const createRolePermissionsTable = `
      CREATE TABLE IF NOT EXISTS role_permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role VARCHAR(20) NOT NULL,
        resource VARCHAR(50) NOT NULL,
        action VARCHAR(20) NOT NULL,
        allowed BOOLEAN DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(role, resource, action)
      )
    `;

    db.serialize(() => {
      // Create tables
      db.run(createUsersTable, (err) => {
        if (err) {
          console.error('Error creating users table:', err);
          reject(err);
          return;
        }
        console.log('✓ Users table created successfully');
      });

      db.run(createSessionsTable, (err) => {
        if (err) {
          console.error('Error creating sessions table:', err);
          reject(err);
          return;
        }
        console.log('✓ User sessions table created successfully');
      });

      db.run(createActivityLogTable, (err) => {
        if (err) {
          console.error('Error creating activity log table:', err);
          reject(err);
          return;
        }
        console.log('✓ User activity log table created successfully');
      });

      db.run(createRolePermissionsTable, (err) => {
        if (err) {
          console.error('Error creating role permissions table:', err);
          reject(err);
          return;
        }
        console.log('✓ Role permissions table created successfully');
      });

      // Insert default role permissions
      const defaultPermissions = [
        // Admin - Full access
        ['admin', 'boms', 'create'], ['admin', 'boms', 'read'], ['admin', 'boms', 'update'], ['admin', 'boms', 'delete'],
        ['admin', 'materials', 'create'], ['admin', 'materials', 'read'], ['admin', 'materials', 'update'], ['admin', 'materials', 'delete'],
        ['admin', 'users', 'create'], ['admin', 'users', 'read'], ['admin', 'users', 'update'], ['admin', 'users', 'delete'],
        ['admin', 'reports', 'create'], ['admin', 'reports', 'read'], ['admin', 'reports', 'export'],
        ['admin', 'analytics', 'read'], ['admin', 'system', 'manage'],

        // Production Manager - Full access
        ['production_manager', 'boms', 'create'], ['production_manager', 'boms', 'read'], ['production_manager', 'boms', 'update'], ['production_manager', 'boms', 'delete'],
        ['production_manager', 'materials', 'create'], ['production_manager', 'materials', 'read'], ['production_manager', 'materials', 'update'], ['production_manager', 'materials', 'delete'],
        ['production_manager', 'users', 'create'], ['production_manager', 'users', 'read'], ['production_manager', 'users', 'update'], ['production_manager', 'users', 'delete'],
        ['production_manager', 'reports', 'create'], ['production_manager', 'reports', 'read'], ['production_manager', 'reports', 'export'],
        ['production_manager', 'analytics', 'read'], ['production_manager', 'system', 'manage'],

        // Production Engineer - Limited access (no materials management, no user management)
        ['production_engineer', 'boms', 'create'], ['production_engineer', 'boms', 'read'], ['production_engineer', 'boms', 'update'], ['production_engineer', 'boms', 'delete'],
        ['production_engineer', 'materials', 'read'], // Can only read materials
        ['production_engineer', 'users', 'read'], // Can only read users
        ['production_engineer', 'reports', 'create'], ['production_engineer', 'reports', 'read'], ['production_engineer', 'reports', 'export'],
        ['production_engineer', 'analytics', 'read'],

        // Accountant - View, import, export, print + materials management
        ['accountant', 'boms', 'read'], // Can only read BOMs
        ['accountant', 'materials', 'create'], ['accountant', 'materials', 'read'], ['accountant', 'materials', 'update'], ['accountant', 'materials', 'delete'],
        ['accountant', 'users', 'read'], // Can only read users
        ['accountant', 'reports', 'read'], ['accountant', 'reports', 'export'],
        ['accountant', 'analytics', 'read']
      ];

      const insertPermission = db.prepare(`
        INSERT OR IGNORE INTO role_permissions (role, resource, action) VALUES (?, ?, ?)
      `);

      defaultPermissions.forEach(([role, resource, action]) => {
        insertPermission.run(role, resource, action);
      });

      insertPermission.finalize();

      // Add indexes for better performance
      db.run('CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)');
      db.run('CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)');
      db.run('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)');
      db.run('CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions(session_token)');
      db.run('CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON user_sessions(user_id)');
      db.run('CREATE INDEX IF NOT EXISTS idx_activity_user_id ON user_activity_log(user_id)');
      db.run('CREATE INDEX IF NOT EXISTS idx_activity_created_at ON user_activity_log(created_at)');
      db.run('CREATE INDEX IF NOT EXISTS idx_role_permissions ON role_permissions(role, resource, action)', (err) => {
        if (err) {
          console.error('Error creating indexes:', err);
          reject(err);
          return;
        }
        console.log('✓ Database indexes created successfully');

        // Create default admin user
        const defaultAdminPassword = 'admin123'; // Should be changed on first login
        bcrypt.hash(defaultAdminPassword, 10, (err, hash) => {
          if (err) {
            console.error('Error hashing password:', err);
            reject(err);
            return;
          }

          const insertAdmin = `
            INSERT OR IGNORE INTO users (username, email, password_hash, full_name, role, created_at)
            VALUES ('admin', 'admin@company.com', ?, 'System Administrator', 'admin', CURRENT_TIMESTAMP)
          `;

          db.run(insertAdmin, [hash], function(err) {
            if (err) {
              console.error('Error creating default admin user:', err);
              reject(err);
              return;
            }
            if (this.changes > 0) {
              console.log('✓ Default admin user created (username: admin, password: admin123)');
              console.log('⚠️  Please change the default password after first login!');
            } else {
              console.log('✓ Default admin user already exists');
            }

            // Close database and resolve
            db.close((err) => {
              if (err) {
                console.error('Error closing database:', err);
                reject(err);
                return;
              }
              console.log('✅ User management database setup completed successfully!');
              console.log('\n📋 Role Permissions Summary:');
              console.log('👑 Admin & Production Manager: Full access to everything');
              console.log('🔧 Production Engineer: Full BOM access, read-only materials & users');
              console.log('💰 Accountant: Read-only BOMs, full materials access, export capabilities');
              resolve();
            });
          });
        });
      });
    });
  });
}

// Run the setup
if (require.main === module) {
  createUserManagementTables()
    .then(() => {
      console.log('User management setup completed!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Setup failed:', error);
      process.exit(1);
    });
}

module.exports = { createUserManagementTables };