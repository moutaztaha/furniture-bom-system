const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Checking materials table structure...');

db.all("PRAGMA table_info(materials)", (err, columns) => {
    if (err) {
        console.error('Error getting table info:', err);
    } else {
        console.log('Materials table structure:');
        columns.forEach(col => {
            console.log(`  ${col.name}: ${col.type}`);
        });
        
        // Check if there's any data
        db.all("SELECT COUNT(*) as count FROM materials", (err, result) => {
            if (err) {
                console.error('Error counting rows:', err);
            } else {
                console.log(`Number of materials: ${result[0].count}`);
            }
            db.close();
        });
    }
});