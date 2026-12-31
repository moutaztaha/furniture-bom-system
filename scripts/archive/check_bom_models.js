const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'bom_system.db');

console.log('Checking BOM models in database...');
console.log('Database path:', DB_PATH);

const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
    }
    console.log('Connected to database');
});

// Check if bom_models table exists
db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='bom_models'", (err, row) => {
    if (err) {
        console.error('Error checking table:', err);
        db.close();
        return;
    }
    
    if (!row) {
        console.log('❌ bom_models table does not exist!');
        db.close();
        return;
    }
    
    console.log('✅ bom_models table exists');
    
    // Get table schema
    db.all("PRAGMA table_info(bom_models)", (err, columns) => {
        if (err) {
            console.error('Error getting table info:', err);
            db.close();
            return;
        }
        
        console.log('\n📋 Table Schema:');
        columns.forEach(col => {
            console.log(`  ${col.name}: ${col.type} ${col.notnull ? 'NOT NULL' : ''} ${col.dflt_value ? `DEFAULT ${col.dflt_value}` : ''}`);
        });
        
        // Count records
        db.get("SELECT COUNT(*) as count FROM bom_models", (err, result) => {
            if (err) {
                console.error('Error counting records:', err);
                db.close();
                return;
            }
            
            console.log(`\n📊 Total BOM models: ${result.count}`);
            
            if (result.count > 0) {
                // Show some sample records
                db.all("SELECT * FROM bom_models LIMIT 10", (err, rows) => {
                    if (err) {
                        console.error('Error fetching records:', err);
                        db.close();
                        return;
                    }
                    
                    console.log('\n📝 Sample BOM Models:');
                    rows.forEach(row => {
                        console.log(`  ID: ${row.id}, Name: ${row.name}, Description: ${row.description || 'N/A'}`);
                    });
                    
                    db.close();
                });
            } else {
                console.log('No BOM models found in the database');
                db.close();
            }
        });
    });
});