const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Adding missing created_at column to inventory table...');

db.run(`ALTER TABLE inventory ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP`, (err) => {
    if (err) {
        if (err.message.includes('duplicate column name')) {
            console.log('Column already exists');
        } else {
            console.error('Error adding column:', err);
        }
    } else {
        console.log('✓ Added created_at column to inventory table');
    }
    
    // Also add available_stock and total_value if missing
    db.run(`ALTER TABLE inventory ADD COLUMN available_stock REAL GENERATED ALWAYS AS (current_stock - reserved_stock) STORED`, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('Error adding available_stock column:', err);
        } else if (!err) {
            console.log('✓ Added available_stock column to inventory table');
        }
        
        db.run(`ALTER TABLE inventory ADD COLUMN total_value REAL GENERATED ALWAYS AS (current_stock * unit_cost) STORED`, (err) => {
            if (err && !err.message.includes('duplicate column name')) {
                console.error('Error adding total_value column:', err);
            } else if (!err) {
                console.log('✓ Added total_value column to inventory table');
            }
            
            db.close();
        });
    });
});