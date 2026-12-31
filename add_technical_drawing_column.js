/**
 * Script to add technical_drawing_url column to bom_models table
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'bom_system.db');

console.log('Adding technical_drawing_url column to bom_models table...');

const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Error opening database:', err);
        process.exit(1);
    }
    console.log('Connected to database');
});

db.serialize(() => {
    // Add the technical_drawing_url column
    db.run(`
        ALTER TABLE bom_models ADD COLUMN technical_drawing_url TEXT
    `, (err) => {
        if (err) {
            if (err.message.includes('duplicate column name')) {
                console.log('✓ technical_drawing_url column already exists');
            } else {
                console.error('Error adding technical_drawing_url column:', err);
            }
        } else {
            console.log('✓ technical_drawing_url column added successfully');
        }
        
        db.close((err) => {
            if (err) {
                console.error('Error closing database:', err);
            } else {
                console.log('Database connection closed');
            }
        });
    });
});