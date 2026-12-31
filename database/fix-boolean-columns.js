// Fix all boolean columns across all tables to INTEGER
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function fixBooleanColumns() {
    console.log('Fixing boolean columns to INTEGER...\n');

    const columnsToFix = [
        { table: 'users', column: 'is_active' },
        { table: 'messages', column: 'is_read' },
        { table: 'bom_models', column: 'is_template' },
        { table: 'orders', column: 'is_template' },
        { table: 'bom_items', column: 'is_optional' },
        { table: 'role_permissions', column: 'allowed' },
        { table: 'offcuts', column: 'is_available' },
        { table: 'workflows', column: 'is_active' },
        { table: 'export_schedules', column: 'is_active' },
        { table: 'material_suppliers', column: 'is_preferred' },
        { table: 'reorder_alerts', column: 'auto_reorder' },
        { table: 'accounting_accounts', column: 'is_active' },
    ];

    for (const { table, column } of columnsToFix) {
        try {
            // Check if table exists
            const tableCheck = await pool.query(`
        SELECT table_name FROM information_schema.tables 
        WHERE table_name = $1 AND table_schema = 'public'
      `, [table]);

            if (tableCheck.rows.length === 0) {
                console.log(`â—‹ Table ${table} does not exist, skipping`);
                continue;
            }

            // Check column type
            const colCheck = await pool.query(`
        SELECT data_type FROM information_schema.columns 
        WHERE table_name = $1 AND column_name = $2 AND table_schema = 'public'
      `, [table, column]);

            if (colCheck.rows.length === 0) {
                console.log(`â—‹ Column ${table}.${column} does not exist, skipping`);
                continue;
            }

            const currentType = colCheck.rows[0].data_type;

            if (currentType === 'boolean') {
                await pool.query(`
          ALTER TABLE ${table} 
          ALTER COLUMN ${column} TYPE INTEGER 
          USING CASE WHEN ${column} THEN 1 ELSE 0 END
        `);
                console.log(`âœ“ Fixed ${table}.${column} (boolean -> integer)`);
            } else if (currentType === 'integer') {
                console.log(`â—‹ ${table}.${column} already INTEGER`);
            } else {
                console.log(`? ${table}.${column} is ${currentType}`);
            }
        } catch (e) {
            console.log(`âœ— Error fixing ${table}.${column}: ${e.message}`);
        }
    }

    console.log('\nâœ… Done!');
    await pool.end();
}

fixBooleanColumns().catch(console.error);
