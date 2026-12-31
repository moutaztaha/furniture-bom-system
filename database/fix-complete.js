// Complete fix for PostgreSQL boolean/integer type issues
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function fixColumn(table, column) {
    try {
        const colCheck = await pool.query(`
      SELECT data_type FROM information_schema.columns 
      WHERE table_name = $1 AND column_name = $2 AND table_schema = 'public'
    `, [table, column]);

        if (colCheck.rows.length === 0) {
            console.log(`â—‹ ${table}.${column} - column not found`);
            return;
        }

        const currentType = colCheck.rows[0].data_type;

        if (currentType === 'boolean') {
            console.log(`Converting ${table}.${column} from boolean to integer...`);
            await pool.query(`ALTER TABLE ${table} ALTER COLUMN ${column} DROP DEFAULT`);
            await pool.query(`ALTER TABLE ${table} ALTER COLUMN ${column} TYPE INTEGER USING CASE WHEN ${column} THEN 1 ELSE 0 END`);
            await pool.query(`ALTER TABLE ${table} ALTER COLUMN ${column} SET DEFAULT 1`);
            console.log(`âœ“ Fixed ${table}.${column}`);
        } else {
            console.log(`â—‹ ${table}.${column} already ${currentType}`);
        }
    } catch (e) {
        console.log(`âœ— ${table}.${column} error: ${e.message}`);
    }
}

async function fixDatabase() {
    console.log('Fixing PostgreSQL database...\n');

    try {
        // Fix all boolean columns
        await fixColumn('users', 'is_active');
        await fixColumn('messages', 'is_read');
        await fixColumn('offcuts', 'is_available');

        // Verify admin user exists
        const adminCheck = await pool.query("SELECT id, username, is_active FROM users WHERE username = 'admin'");
        if (adminCheck.rows.length > 0) {
            console.log('\nAdmin user found:');
            console.log('  id:', adminCheck.rows[0].id);
            console.log('  username:', adminCheck.rows[0].username);
            console.log('  is_active:', adminCheck.rows[0].is_active);

            // Ensure is_active is 1
            if (adminCheck.rows[0].is_active !== 1) {
                await pool.query("UPDATE users SET is_active = 1 WHERE username = 'admin'");
                console.log('  â†’ Set is_active to 1');
            }
        } else {
            console.log('\nâš  Admin user not found! Creating...');
            const bcrypt = require('bcrypt');
            const hash = await bcrypt.hash('admin123', 10);
            await pool.query(`
        INSERT INTO users (username, email, password_hash, full_name, role, is_active)
        VALUES ('admin', 'admin@example.com', $1, 'Administrator', 'admin', 1)
      `, [hash]);
            console.log('âœ“ Created admin user');
        }

        console.log('\nâœ… Database fix complete!');

    } catch (error) {
        console.error('\nâŒ Error:', error.message);
    } finally {
        await pool.end();
    }
}

fixDatabase();
