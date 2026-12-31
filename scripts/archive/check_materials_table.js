const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Checking materials table...');

db.all("SELECT COUNT(*) as count FROM materials", (err, result) => {
    if (err) {
        console.error('Error counting materials:', err);
    } else {
        console.log(`Number of materials: ${result[0].count}`);
        
        if (result[0].count > 0) {
            // Show first 5 materials
            db.all("SELECT id, name, unit FROM materials LIMIT 5", (err, materials) => {
                if (err) {
                    console.error('Error fetching materials:', err);
                } else {
                    console.log('Sample materials:');
                    materials.forEach(mat => {
                        console.log(`  ID: ${mat.id}, Name: ${mat.name}, Unit: ${mat.unit}`);
                    });
                }
                db.close();
            });
        } else {
            console.log('No materials found');
            db.close();
        }
    }
});