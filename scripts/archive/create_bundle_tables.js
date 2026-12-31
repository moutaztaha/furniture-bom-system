/**
 * Script to add product bundle tables to the existing database
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'bom_system.db');

console.log('Creating product bundle tables...');

const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Error opening database:', err);
        process.exit(1);
    }
    console.log('Connected to database');
});

db.serialize(() => {
    // Create product_bundles table
    db.run(`
        CREATE TABLE IF NOT EXISTS product_bundles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            description TEXT,
            bundle_type TEXT DEFAULT 'set',
            image_url TEXT,
            base_price REAL DEFAULT 0,
            discount_percentage REAL DEFAULT 0,
            is_active BOOLEAN DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => {
        if (err) {
            console.error('Error creating product_bundles table:', err);
        } else {
            console.log('✓ product_bundles table created successfully');
        }
    });

    // Create bundle_items table
    db.run(`
        CREATE TABLE IF NOT EXISTS bundle_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bundle_id INTEGER NOT NULL,
            bom_model_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 1,
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (bundle_id) REFERENCES product_bundles (id) ON DELETE CASCADE,
            FOREIGN KEY (bom_model_id) REFERENCES bom_models (id) ON DELETE CASCADE,
            UNIQUE(bundle_id, bom_model_id)
        )
    `, (err) => {
        if (err) {
            console.error('Error creating bundle_items table:', err);
        } else {
            console.log('✓ bundle_items table created successfully');
        }
    });

    // Create indexes for better performance
    db.run('CREATE INDEX IF NOT EXISTS idx_bundle_items_bundle ON bundle_items(bundle_id)', (err) => {
        if (err) {
            console.error('Error creating index:', err);
        } else {
            console.log('✓ Bundle indexes created successfully');
        }
    });

    // Insert sample bundle data
    db.run(`
        INSERT OR IGNORE INTO product_bundles (name, description, bundle_type, base_price, discount_percentage) 
        VALUES ('Complete Bathroom Set', 'Bathroom vanity with wash basin and mirror', 'bathroom_set', 0, 10)
    `, (err) => {
        if (err) {
            console.error('Error inserting sample bundle:', err);
        } else {
            console.log('✓ Sample bundle created: Complete Bathroom Set');
        }
    });

    // Add the bathroom vanity to the bundle (assuming it exists as BOM model ID 3)
    db.run(`
        INSERT OR IGNORE INTO bundle_items (bundle_id, bom_model_id, quantity, notes) 
        VALUES (1, 3, 1, 'Main cabinet component')
    `, (err) => {
        if (err) {
            console.error('Error adding bundle item:', err);
        } else {
            console.log('✓ Added Bathroom Vanity to Complete Bathroom Set');
        }
    });

    console.log('\n🎉 Product Bundle System tables created successfully!');
    console.log('You can now create bundles that combine multiple BOM models.');
    
    db.close((err) => {
        if (err) {
            console.error('Error closing database:', err);
        } else {
            console.log('Database connection closed');
        }
    });
});