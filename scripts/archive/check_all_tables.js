const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Checking all tables in database...');

db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name", (err, tables) => {
    if (err) {
        console.error('Error getting tables:', err);
    } else {
        console.log('Existing tables:');
        if (tables.length === 0) {
            console.log('  No tables found - database needs initialization');
        } else {
            tables.forEach(table => {
                console.log(`  - ${table.name}`);
            });
        }
    }
    db.close();
});