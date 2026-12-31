/**
 * Update Order System for Product Bundles
 * This script modifies the order_items table to support both individual BOMs and product bundles
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

function updateOrderSystem() {
    const db = new sqlite3.Database(DB_PATH);
    
    console.log('Updating order system to support product bundles...');
    
    db.serialize(() => {
        // Add new columns to order_items table to support bundles
        db.run(`
            ALTER TABLE order_items ADD COLUMN item_type TEXT DEFAULT 'bom'
        `, (err) => {
            if (err && !err.message.includes('duplicate column name')) {
                console.error('Error adding item_type column:', err);
            } else {
                console.log('✓ Added item_type column to order_items');
            }
        });
        
        db.run(`
            ALTER TABLE order_items ADD COLUMN bundle_id INTEGER
        `, (err) => {
            if (err && !err.message.includes('duplicate column name')) {
                console.error('Error adding bundle_id column:', err);
            } else {
                console.log('✓ Added bundle_id column to order_items');
            }
        });
        
        // Add foreign key constraint for bundle_id (note: SQLite doesn't support adding FK constraints to existing tables)
        // We'll handle this in the application logic
        
        // Update existing records to have item_type = 'bom'
        db.run(`
            UPDATE order_items SET item_type = 'bom' WHERE item_type IS NULL
        `, (err) => {
            if (err) {
                console.error('Error updating existing records:', err);
            } else {
                console.log('✓ Updated existing order items to have item_type = "bom"');
            }
        });
        
        // Create index for better performance
        db.run(`
            CREATE INDEX IF NOT EXISTS idx_order_items_bundle_id ON order_items(bundle_id)
        `, (err) => {
            if (err) {
                console.error('Error creating bundle_id index:', err);
            } else {
                console.log('✓ Created index for bundle_id');
            }
        });
        
        db.run(`
            CREATE INDEX IF NOT EXISTS idx_order_items_item_type ON order_items(item_type)
        `, (err) => {
            if (err) {
                console.error('Error creating item_type index:', err);
            } else {
                console.log('✓ Created index for item_type');
            }
        });
        
        console.log('\n✅ Order system updated successfully!');
        console.log('Order items can now contain:');
        console.log('- Individual BOM models (item_type = "bom", bom_model_id set)');
        console.log('- Product bundles (item_type = "bundle", bundle_id set)');
        
        db.close();
    });
}

// Run the update
updateOrderSystem();