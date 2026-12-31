// Add missing columns to inventory table
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function fixInventory() {
    console.log('Adding missing columns to inventory table...\n');

    const columns = [
        { name: 'current_stock', def: 'DECIMAL(10,4) DEFAULT 0' },
        { name: 'reserved_stock', def: 'DECIMAL(10,4) DEFAULT 0' },
        { name: 'minimum_stock', def: 'DECIMAL(10,4) DEFAULT 0' },
        { name: 'maximum_stock', def: 'DECIMAL(10,4)' },
        { name: 'reorder_point', def: 'DECIMAL(10,4) DEFAULT 0' },
        { name: 'reorder_quantity', def: 'DECIMAL(10,4)' },
        { name: 'bin_location', def: 'VARCHAR(100)' },
        { name: 'unit_cost', def: 'DECIMAL(15,4)' },
        { name: 'last_counted_date', def: 'TIMESTAMP' },
        { name: 'last_movement_date', def: 'TIMESTAMP' },
        { name: 'updated_at', def: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' }
    ];

    for (const col of columns) {
        try {
            await pool.query(`ALTER TABLE inventory ADD COLUMN IF NOT EXISTS ${col.name} ${col.def}`);
            console.log(`âœ“ Added/verified: ${col.name}`);
        } catch (e) {
            if (e.message.includes('already exists')) {
                console.log(`â—‹ ${col.name} already exists`);
            } else {
                console.log(`âœ— ${col.name}: ${e.message}`);
            }
        }
    }

    // Also add inventory_movements table if missing
    console.log('\nCreating inventory_movements table if not exists...');
    try {
        await pool.query(`
      CREATE TABLE IF NOT EXISTS inventory_movements (
        id SERIAL PRIMARY KEY,
        material_id INTEGER REFERENCES materials(id),
        movement_type VARCHAR(20) NOT NULL,
        quantity DECIMAL(10,4) NOT NULL,
        reference_id INTEGER,
        reference_type VARCHAR(100),
        notes TEXT,
        movement_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_by INTEGER REFERENCES users(id)
      )
    `);
        console.log('âœ“ inventory_movements table ready');
    } catch (e) {
        console.log('âœ— inventory_movements:', e.message);
    }

    console.log('\nâœ… Done!');
    await pool.end();
}

fixInventory().catch(console.error);
