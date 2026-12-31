// Quick script to add missing user columns to PostgreSQL
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function addMissingColumns() {
    const client = await pool.connect();

    try {
        console.log('Adding missing columns to users table...');

        // Add missing columns
        const alterQueries = [
            'ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT',
            'ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT',
            'ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT'
        ];

        for (const query of alterQueries) {
            try {
                await client.query(query);
                console.log('âœ“', query);
            } catch (e) {
                console.log('âš ', query, '-', e.message);
            }
        }

        console.log('\nDone!');
    } finally {
        client.release();
        await pool.end();
    }
}

addMissingColumns().catch(console.error);
