// Check what data exists in SQLite database
require('dotenv').config();
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const SQLITE_PATH = path.join(__dirname, 'bom_system.db');

const db = new sqlite3.Database(SQLITE_PATH, sqlite3.OPEN_READONLY, (err) => {
    if (err) {
        console.error('Error opening SQLite:', err.message);
        process.exit(1);
    }

    console.log('SQLite Database Analysis');
    console.log('='.repeat(50));

    // Get all tables
    db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name", (err, tables) => {
        if (err) {
            console.error('Error getting tables:', err.message);
            db.close();
            return;
        }

        console.log(`\nFound ${tables.length} tables:\n`);

        let processed = 0;
        tables.forEach(table => {
            db.get(`SELECT COUNT(*) as count FROM "${table.name}"`, (err, result) => {
                const count = err ? 'ERROR' : result.count;
                console.log(`  ${table.name}: ${count} rows`);

                processed++;
                if (processed === tables.length) {
                    console.log('\n' + '='.repeat(50));
                    db.close();
                }
            });
        });
    });
});
