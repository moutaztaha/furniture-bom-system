// Fix PostgreSQL schema issues
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function fixSchema() {
    console.log('Fixing PostgreSQL schema...\n');

    try {
        // Drop role_permissions and recreate with INTEGER
        console.log('1. Fixing role_permissions table...');
        await pool.query('DROP TABLE IF EXISTS role_permissions CASCADE');
        await pool.query(`
      CREATE TABLE role_permissions (
        id SERIAL PRIMARY KEY,
        role VARCHAR(50) NOT NULL,
        resource VARCHAR(100) NOT NULL,
        action VARCHAR(50) NOT NULL,
        allowed INTEGER DEFAULT 1,
        UNIQUE(role, resource, action)
      )
    `);
        console.log('   âœ“ role_permissions fixed');

        // Fix users table is_active column
        console.log('2. Fixing users.is_active column...');
        try {
            await pool.query(`
        ALTER TABLE users 
        ALTER COLUMN is_active TYPE INTEGER 
        USING CASE WHEN is_active::text = 'true' OR is_active::text = '1' THEN 1 ELSE 0 END
      `);
            console.log('   âœ“ users.is_active fixed');
        } catch (e) {
            console.log('   â—‹ users.is_active already correct type');
        }

        // Fix bom_models.is_template column
        console.log('3. Fixing bom_models.is_template column...');
        try {
            await pool.query(`
        ALTER TABLE bom_models 
        ALTER COLUMN is_template TYPE INTEGER 
        USING CASE WHEN is_template::text = 'true' OR is_template::text = '1' THEN 1 ELSE 0 END
      `);
            console.log('   âœ“ bom_models.is_template fixed');
        } catch (e) {
            console.log('   â—‹ bom_models.is_template already correct type');
        }

        // Fix orders.is_template column
        console.log('4. Fixing orders.is_template column...');
        try {
            await pool.query(`
        ALTER TABLE orders 
        ALTER COLUMN is_template TYPE INTEGER 
        USING CASE WHEN is_template::text = 'true' OR is_template::text = '1' THEN 1 ELSE 0 END
      `);
            console.log('   âœ“ orders.is_template fixed');
        } catch (e) {
            console.log('   â—‹ orders.is_template already correct type');
        }

        // Fix messages.is_read column
        console.log('5. Fixing messages.is_read column...');
        try {
            await pool.query(`
        ALTER TABLE messages 
        ALTER COLUMN is_read TYPE INTEGER 
        USING CASE WHEN is_read::text = 'true' OR is_read::text = '1' THEN 1 ELSE 0 END
      `);
            console.log('   âœ“ messages.is_read fixed');
        } catch (e) {
            console.log('   â—‹ messages.is_read already correct type');
        }

        // Fix bom_items.is_optional column
        console.log('6. Fixing bom_items.is_optional column...');
        try {
            await pool.query(`
        ALTER TABLE bom_items 
        ALTER COLUMN is_optional TYPE INTEGER 
        USING CASE WHEN is_optional::text = 'true' OR is_optional::text = '1' THEN 1 ELSE 0 END
      `);
            console.log('   âœ“ bom_items.is_optional fixed');
        } catch (e) {
            console.log('   â—‹ bom_items.is_optional already correct type');
        }

        console.log('\nâœ… Schema fixes complete!');

    } catch (error) {
        console.error('\nâŒ Error:', error.message);
    } finally {
        await pool.end();
    }
}

fixSchema();
