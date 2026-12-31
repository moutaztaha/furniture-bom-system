require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function fixLabels() {
    const client = await pool.connect();
    try {
        console.log('Adding missing columns to roles table...');

        await client.query('ALTER TABLE roles ADD COLUMN IF NOT EXISTS label VARCHAR(100)');
        await client.query('ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system INTEGER DEFAULT 0');

        console.log('Columns added. Updating data...');

        const updates = [
            { name: 'admin', label: 'Administrator', is_system: 1 },
            { name: 'production_manager', label: 'Production Manager', is_system: 0 },
            { name: 'production_engineer', label: 'Production Engineer', is_system: 0 },
            { name: 'accountant', label: 'Accountant', is_system: 0 },
            { name: 'viewer', label: 'Viewer', is_system: 0 }
        ];

        for (const update of updates) {
            await client.query(
                'UPDATE roles SET label = $1, is_system = $2 WHERE name = $3',
                [update.label, update.is_system, update.name]
            );
        }

        // Init description if null
        await client.query("UPDATE roles SET description = 'System Role' WHERE description IS NULL");

        console.log('Roles updated successfully.');

        const res2 = await client.query('SELECT * FROM roles');
        console.log('Updated roles:', JSON.stringify(res2.rows, null, 2));

    } catch (e) {
        console.error(e);
    } finally {
        client.release();
        pool.end();
    }
}

fixLabels();
