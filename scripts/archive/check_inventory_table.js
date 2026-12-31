const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Checking for inventory table...');

db.all("SELECT name FROM sqlite_master WHERE type='table' AND name='inventory'", (err, rows) => {
    if (err) {
        console.error('Error checking table:', err);
    } else {
        console.log('inventory table exists:', rows.length > 0);
        if (rows.length > 0) {
            // Check table structure
            db.all("PRAGMA table_info(inventory)", (err, columns) => {
                if (err) {
                    console.error('Error getting table info:', err);
                } else {
                    console.log('Table structure:');
                    columns.forEach(col => {
                        console.log(`  ${col.name}: ${col.type}`);
                    });
                    
                    // Check if there's any data
                    db.all("SELECT COUNT(*) as count FROM inventory", (err, result) => {
                        if (err) {
                            console.error('Error counting rows:', err);
                        } else {
                            console.log(`Number of rows: ${result[0].count}`);
                        }
                        db.close();
                    });
                }
            });
        } else {
            console.log('Table does not exist - need to create it');
            db.close();
        }
    }
});