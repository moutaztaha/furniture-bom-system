const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Checking for reorder_alerts table...');

db.all("SELECT name FROM sqlite_master WHERE type='table' AND name='reorder_alerts'", (err, rows) => {
    if (err) {
        console.error('Error checking table:', err);
    } else {
        console.log('reorder_alerts table exists:', rows.length > 0);
        if (rows.length > 0) {
            // Check table structure
            db.all("PRAGMA table_info(reorder_alerts)", (err, columns) => {
                if (err) {
                    console.error('Error getting table info:', err);
                } else {
                    console.log('Table structure:');
                    columns.forEach(col => {
                        console.log(`  ${col.name}: ${col.type}`);
                    });
                }
                db.close();
            });
        } else {
            console.log('Table does not exist');
            db.close();
        }
    }
});