/**
 * BOM Versioning System Setup
 * Creates tables and updates schema to support BOM version control with change tracking
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Database path - align with server's database/init.js
const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

console.log('🔄 Setting up BOM Versioning System...');
console.log('Database path:', DB_PATH);

const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('❌ Error opening database:', err.message);
        process.exit(1);
    }
    console.log('✅ Connected to SQLite database');
});

db.serialize(() => {
    // 1. Add version fields to existing bom_models table
    console.log('\n📝 Adding version fields to bom_models table...');
    
    db.run(`
        ALTER TABLE bom_models ADD COLUMN version_number INTEGER DEFAULT 1
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding version_number column:', err);
        } else {
            console.log('✓ Added version_number column to bom_models');
        }
    });

    db.run(`
        ALTER TABLE bom_models ADD COLUMN is_current_version INTEGER DEFAULT 1
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding is_current_version column:', err);
        } else {
            console.log('✓ Added is_current_version column to bom_models');
        }
    });

    db.run(`
        ALTER TABLE bom_models ADD COLUMN parent_bom_id INTEGER
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding parent_bom_id column:', err);
        } else {
            console.log('✓ Added parent_bom_id column to bom_models');
        }
    });

    db.run(`
        ALTER TABLE bom_models ADD COLUMN created_by TEXT DEFAULT 'system'
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding created_by column:', err);
        } else {
            console.log('✓ Added created_by column to bom_models');
        }
    });

    db.run(`
        ALTER TABLE bom_models ADD COLUMN change_notes TEXT
    `, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding change_notes column:', err);
        } else {
            console.log('✓ Added change_notes column to bom_models');
        }
    });

    // 2. Create bom_versions table
    console.log('\n📝 Creating bom_versions table...');
    db.run(`
        CREATE TABLE IF NOT EXISTS bom_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bom_id INTEGER NOT NULL,
            version_number INTEGER NOT NULL,
            name TEXT,
            description TEXT,
            image_url TEXT,
            technical_drawing_url TEXT,
            created_by TEXT DEFAULT 'system',
            change_notes TEXT,
            change_type TEXT DEFAULT 'update',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (bom_id) REFERENCES bom_models (id) ON DELETE CASCADE,
            UNIQUE(bom_id, version_number)
        )
    `);

    // 3. Create bom_version_items table
    console.log('\n📝 Creating bom_version_items table...');
    db.run(`
        CREATE TABLE IF NOT EXISTS bom_version_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            version_id INTEGER NOT NULL,
            bom_id INTEGER NOT NULL,
            version_number INTEGER NOT NULL,
            material_id INTEGER,
            material_name TEXT,
            quantity REAL,
            unit_cost REAL,
            total_cost REAL,
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (version_id) REFERENCES bom_versions (id) ON DELETE CASCADE,
            FOREIGN KEY (bom_id) REFERENCES bom_models (id) ON DELETE CASCADE
        )
    `);

    // 4. Create bom_change_log table
    console.log('\n📝 Creating bom_change_log table...');
    db.run(`
        CREATE TABLE IF NOT EXISTS bom_change_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bom_id INTEGER NOT NULL,
            version_number INTEGER NOT NULL,
            change_type TEXT NOT NULL,
            change_details TEXT,
            change_notes TEXT,
            changed_by TEXT DEFAULT 'system',
            user_ip TEXT,
            changed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (bom_id) REFERENCES bom_models (id) ON DELETE CASCADE
        )
    `);

    // 5. Create indexes
    console.log('\n📝 Creating indexes...');
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_versions_bom ON bom_versions(bom_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_versions_version ON bom_versions(version_number)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_version_items_ver ON bom_version_items(version_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_version_items_bom_ver ON bom_version_items(bom_id, version_number)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_change_log_bom ON bom_change_log(bom_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_change_log_ver ON bom_change_log(version_number)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bom_change_log_type ON bom_change_log(change_type)`);

    // 6. Initialize existing BOMs if any
    console.log('\n📝 Initializing existing BOMs with version 1...');
    db.all(`SELECT id, name, description, image_url, technical_drawing_url FROM bom_models`, (err, boms) => {
        if (err) {
            console.error('Error fetching BOMs for initialization:', err);
            return finalize();
        }

        console.log(`✓ Initialized ${boms.length} existing BOMs with version 1`);

        if (boms.length === 0) {
            return finalize();
        }

        boms.forEach(bom => {
            // Set current version fields
            db.run(`
                UPDATE bom_models 
                SET version_number = 1, is_current_version = 1
                WHERE id = ?
            `, [bom.id]);

            // Insert version snapshot
            db.run(`
                INSERT INTO bom_versions (
                    bom_id, version_number, name, description, image_url, technical_drawing_url,
                    created_by, change_notes, change_type
                ) VALUES (?, 1, ?, ?, ?, ?, 'system', 'Initial version', 'create')
            `, [
                bom.id, bom.name, bom.description, bom.image_url, bom.technical_drawing_url
            ], function(err) {
                if (err) {
                    console.error('Error creating version snapshot:', err);
                    return;
                }
                const versionId = this.lastID;

                // Copy existing items into version items
                db.all(`SELECT bi.*, m.name as material_name, m.current_cost as unit_cost
                        FROM bom_items bi
                        LEFT JOIN materials m ON bi.material_id = m.id
                        WHERE bi.bom_model_id = ?`, [bom.id], (err, items) => {
                    if (err) {
                        console.error('Error fetching BOM items:', err);
                        return;
                    }

                    const stmt = db.prepare(`
                        INSERT INTO bom_version_items (
                            version_id, bom_id, version_number, material_id, material_name,
                            quantity, unit_cost, total_cost, notes
                        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)
                    `);
                    
                    items.forEach(item => {
                        const totalCost = (item.quantity || 0) * (item.unit_cost || 0);
                        stmt.run([
                            versionId,
                            bom.id,
                            item.material_id,
                            item.material_name,
                            item.quantity,
                            item.unit_cost,
                            totalCost,
                            item.notes || null
                        ]);
                    });
                    
                    stmt.finalize();
                });
            });
        });

        // Finalize after initialization
        setTimeout(finalize, 500);
    });
});

function finalize() {
    console.log('\n🎉 BOM Versioning System setup completed successfully!');
    console.log('\n📋 New Features Available:');
    console.log('- Version control for all BOMs');
    console.log('- Change tracking and audit trail');
    console.log('- Version comparison capabilities');
    console.log('- Historical snapshots of BOM items');
    console.log('- Rollback to previous versions');
    
    db.close(() => {
        console.log('✅ Database connection closed');
    });
}