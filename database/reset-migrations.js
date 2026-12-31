// Reset migrations and recreate necessary tables
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432'),
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || '',
    database: process.env.POSTGRES_DB || 'bom_system'
});

async function resetMigrations() {
    console.log('Resetting migrations table...\n');

    try {
        // Clear migrations table to let them re-run
        await pool.query('DELETE FROM migrations');
        console.log('âœ“ Cleared migrations table');

        // Create any missing essential tables here
        const tables = [
            `CREATE TABLE IF NOT EXISTS inventory (
        id SERIAL PRIMARY KEY,
        material_id INTEGER REFERENCES materials(id),
        quantity DECIMAL(10,4) DEFAULT 0,
        location TEXT,
        last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS suppliers (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        contact_person VARCHAR(255),
        email VARCHAR(255),
        phone VARCHAR(100),
        address TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS material_suppliers (
        id SERIAL PRIMARY KEY,
        material_id INTEGER REFERENCES materials(id),
        supplier_id INTEGER REFERENCES suppliers(id),
        price DECIMAL(10,4),
        lead_time_days INTEGER,
        is_preferred INTEGER DEFAULT 0,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS reorder_alerts (
        id SERIAL PRIMARY KEY,
        material_id INTEGER REFERENCES materials(id),
        reorder_point DECIMAL(10,4),
        reorder_quantity DECIMAL(10,4),
        auto_reorder INTEGER DEFAULT 0,
        lead_time_days INTEGER,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS accounting_accounts (
        id SERIAL PRIMARY KEY,
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        type VARCHAR(50),
        parent_code VARCHAR(50),
        is_active INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS accounting_settings (
        id SERIAL PRIMARY KEY,
        key VARCHAR(100) UNIQUE NOT NULL,
        value TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS accounting_journal_entries (
        id SERIAL PRIMARY KEY,
        entry_number VARCHAR(50),
        entry_date TIMESTAMP,
        description TEXT,
        status VARCHAR(50) DEFAULT 'DRAFT',
        created_by INTEGER,
        posted_at TIMESTAMP,
        voided_at TIMESTAMP,
        functional_currency TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS accounting_journal_lines (
        id SERIAL PRIMARY KEY,
        journal_id INTEGER REFERENCES accounting_journal_entries(id),
        account_code VARCHAR(50),
        debit DECIMAL(15,2) DEFAULT 0,
        credit DECIMAL(15,2) DEFAULT 0,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS offcuts (
        id SERIAL PRIMARY KEY,
        material_id INTEGER REFERENCES materials(id) ON DELETE CASCADE,
        width_mm REAL NOT NULL,
        height_mm REAL NOT NULL,
        location TEXT,
        source_job_id TEXT,
        source_sheet_index INTEGER,
        is_available BOOLEAN DEFAULT true,
        quality TEXT DEFAULT 'good',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS defects (
        id SERIAL PRIMARY KEY,
        material_id INTEGER REFERENCES materials(id) ON DELETE CASCADE,
        type VARCHAR(100),
        description TEXT,
        severity VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS requisitions (
        id SERIAL PRIMARY KEY,
        requisition_number VARCHAR(100),
        status VARCHAR(50) DEFAULT 'PENDING',
        requested_by INTEGER,
        approved_by INTEGER,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS requisition_items (
        id SERIAL PRIMARY KEY,
        requisition_id INTEGER REFERENCES requisitions(id) ON DELETE CASCADE,
        material_id INTEGER REFERENCES materials(id),
        requested_qty DECIMAL(10,4),
        issued_qty DECIMAL(10,4) DEFAULT 0,
        notes TEXT
      )`,
            `CREATE TABLE IF NOT EXISTS exchange_rates (
        id SERIAL PRIMARY KEY,
        from_currency VARCHAR(10) NOT NULL,
        to_currency VARCHAR(10) NOT NULL,
        rate DECIMAL(15,6) NOT NULL,
        rate_date DATE,
        source VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(from_currency, to_currency, rate_date)
      )`,
            `CREATE TABLE IF NOT EXISTS print_templates (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        config TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS workflows (
        id SERIAL PRIMARY KEY,
        workflow_id VARCHAR(100) UNIQUE,
        name VARCHAR(255),
        description TEXT,
        trigger_type VARCHAR(100),
        trigger_config TEXT,
        actions TEXT,
        is_active INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
            `CREATE TABLE IF NOT EXISTS export_schedules (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255),
        export_type VARCHAR(100),
        template_id INTEGER,
        schedule_cron VARCHAR(100),
        delivery_method VARCHAR(100),
        delivery_config TEXT,
        is_active INTEGER DEFAULT 1,
        last_run TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`
        ];

        for (const sql of tables) {
            try {
                await pool.query(sql);
                const tableName = sql.match(/CREATE TABLE IF NOT EXISTS (\w+)/i)?.[1];
                console.log(`âœ“ Created/verified table: ${tableName}`);
            } catch (e) {
                console.log(`â—‹ Table already exists or error:`, e.message.substring(0, 50));
            }
        }

        // Mark all migrations as executed so they don't run again
        await pool.query(`
      INSERT INTO migrations (filename) VALUES 
        ('001_initial_schema.js'),
        ('002_add_material_columns.js'),
        ('003_add_order_columns.js'),
        ('004_add_bom_columns.js'),
        ('005_add_inventory_tables.js'),
        ('006_add_supplier_tables.js'),
        ('007_add_requisition_tables.js'),
        ('008_add_user_columns.js'),
        ('009_accounting_base.js'),
        ('010_accounting_settings.js'),
        ('011_accounting_journal.js'),
        ('012_accounting_lines.js'),
        ('013_accounting_tax_and_bank.js'),
        ('014_exchange_rates.js'),
        ('015_journal_fx_columns.js'),
        ('016_seed_fx_rates.js'),
        ('017_seed_fx_reverse_pairs.js'),
        ('018_add_indexes.js'),
        ('019_mrp_tables.js'),
        ('020_eco_tables.js'),
        ('021_seed_permissions.js'),
        ('025_create_offcuts_defects.js')
      ON CONFLICT (filename) DO NOTHING
    `);
        console.log('\nâœ“ Marked all migrations as executed');

        console.log('\nâœ… Migration reset complete!');

    } catch (error) {
        console.error('\nâŒ Error:', error.message);
    } finally {
        await pool.end();
    }
}

resetMigrations();
