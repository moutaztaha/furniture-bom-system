/**
 * Database Migration: Add Technical Drawing Field
 * This script adds a technical_drawing_url field to the bom_models table
 * to support dual-image functionality (original image + technical drawing)
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'bom_system.db');

function addTechnicalDrawingField() {
    const db = new sqlite3.Database(DB_PATH, (err) => {
        if (err) {
            console.error('Error opening database:', err);
            process.exit(1);
        }
        console.log('Connected to database for migration...');
    });

    db.serialize(() => {
        // Add technical_drawing_url column to bom_models table
        db.run(`
            ALTER TABLE bom_models ADD COLUMN technical_drawing_url TEXT
        `, (err) => {
            if (err && !err.message.includes('duplicate column name')) {
                console.error('Error adding technical_drawing_url column:', err);
            } else if (err && err.message.includes('duplicate column name')) {
                console.log('✓ technical_drawing_url column already exists');
            } else {
                console.log('✓ Added technical_drawing_url column to bom_models table');
            }
        });

        // Verify the table structure
        db.all("PRAGMA table_info(bom_models)", (err, columns) => {
            if (err) {
                console.error('Error getting table info:', err);
            } else {
                console.log('\n=== BOM Models Table Structure ===');
                columns.forEach(col => {
                    console.log(`${col.name}: ${col.type} ${col.notnull ? 'NOT NULL' : ''} ${col.dflt_value ? `DEFAULT ${col.dflt_value}` : ''}`);
                });
            }

            db.close((err) => {
                if (err) {
                    console.error('Error closing database:', err);
                } else {
                    console.log('\n✓ Database migration completed successfully');
                    console.log('The bom_models table now supports dual images:');
                    console.log('  - image_url: Original high-quality image for thumbnails and PDF red box');
                    console.log('  - technical_drawing_url: Technical drawing for PDF watermark background');
                }
            });
        });
    });
}

// Run the migration
console.log('Starting database migration to add technical drawing support...');
addTechnicalDrawingField();