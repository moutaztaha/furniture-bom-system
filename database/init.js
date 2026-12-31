/**
 * Database Initialization Module - PostgreSQL Only
 * 
 * Configuration via environment variables:
 * - DATABASE_URL: PostgreSQL connection string (optional)
 * - POSTGRES_HOST, POSTGRES_PORT, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB
 */

require('dotenv').config();

const { Pool, types } = require('pg');
const { logger } = require('../utils/logger');

// PostgreSQL returns NUMERIC/DECIMAL columns as strings by default.
// Override the type parser so they come back as JavaScript floats,
// which is what the frontend expects for .toFixed() and arithmetic.
types.setTypeParser(1700, (val) => parseFloat(val));  // OID 1700 = NUMERIC

// PostgreSQL connection pool (singleton)
let pgPool = null;

/**
 * Get PostgreSQL connection pool
 */
function getPostgresPool() {
    if (!pgPool) {
        const config = process.env.DATABASE_URL
            ? { connectionString: process.env.DATABASE_URL }
            : {
                host: process.env.POSTGRES_HOST || 'localhost',
                port: parseInt(process.env.POSTGRES_PORT || '5432'),
                user: process.env.POSTGRES_USER || 'postgres',
                password: process.env.POSTGRES_PASSWORD || '',
                database: process.env.POSTGRES_DB || 'bom_system',
                max: 20,
                idleTimeoutMillis: 30000,
                connectionTimeoutMillis: 2000,
            };

        pgPool = new Pool(config);

        pgPool.on('error', (err) => {
            logger.error('PostgreSQL pool error:', err);
        });

        console.log('[Database] PostgreSQL pool created');
    }
    return pgPool;
}

/**
 * Convert SQLite SQL syntax to PostgreSQL
 */
function convertSQL(text) {
    let sql = text;

    // Convert ? placeholders to $1, $2, etc.
    let paramIndex = 0;
    sql = sql.replace(/\?/g, () => `$${++paramIndex}`);

    // Convert datetime('now') to CURRENT_TIMESTAMP
    sql = sql.replace(/datetime\s*\(\s*'now'\s*\)/gi, 'CURRENT_TIMESTAMP');
    sql = sql.replace(/\bdatetime\s*\(\s*([^()]+)\s*\)/gi, 'CAST($1 AS TIMESTAMP)');

    // Convert DATETIME to TIMESTAMP
    sql = sql.replace(/\bDATETIME\b/gi, 'TIMESTAMP');

    // Convert INSERT OR REPLACE - simplified approach
    sql = sql.replace(/INSERT\s+OR\s+REPLACE\s+INTO/gi, 'INSERT INTO');

    // Convert INSERT OR IGNORE
    sql = sql.replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, 'INSERT INTO');

    // Convert AUTOINCREMENT to SERIAL
    sql = sql.replace(/INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY');

    // Convert TEXT DEFAULT (datetime('now'))
    sql = sql.replace(/TEXT\s+DEFAULT\s*\(\s*datetime\s*\(\s*'now'\s*\)\s*\)/gi, 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

    // Convert BOOLEAN DEFAULT 1 to BOOLEAN DEFAULT true (for CREATE TABLE)
    sql = sql.replace(/BOOLEAN\s+DEFAULT\s+1/gi, 'INTEGER DEFAULT 1');
    sql = sql.replace(/BOOLEAN\s+DEFAULT\s+0/gi, 'INTEGER DEFAULT 0');
    sql = sql.replace(/\bBOOLEAN\b/gi, 'INTEGER');

    return sql;
}

/**
 * PostgreSQL Wrapper - Provides SQLite-compatible callback interface
 * This allows existing code using db.get(sql, params, callback) to work
 */
class PostgresWrapper {
    constructor(pool) {
        this.pool = pool;
        this.isPostgres = true;
    }

    /**
     * Execute query and return all rows (SELECT)
     * Supports both Promise and callback patterns
     */
    all(text, params = [], callback) {
        // Handle case where params is the callback
        if (typeof params === 'function') {
            callback = params;
            params = [];
        }

        const sql = convertSQL(text);

        if (typeof callback === 'function') {
            // Callback pattern (SQLite-style)
            this.pool.query(sql, params)
                .then(result => callback(null, result.rows))
                .catch(err => {
                    console.error('[PostgreSQL] Query error:', err.message);
                    console.error('[PostgreSQL] SQL:', sql);
                    callback(err, null);
                });
        } else {
            // Promise pattern
            return this.pool.query(sql, params)
                .then(result => result.rows)
                .catch(err => {
                    console.error('[PostgreSQL] Query error:', err.message);
                    console.error('[PostgreSQL] SQL:', sql);
                    throw err;
                });
        }
    }

    /**
     * Execute query and return first row (SELECT with LIMIT 1)
     * Supports both Promise and callback patterns
     */
    get(text, params = [], callback) {
        // Handle case where params is the callback
        if (typeof params === 'function') {
            callback = params;
            params = [];
        }

        const sql = convertSQL(text);

        if (typeof callback === 'function') {
            // Callback pattern (SQLite-style)
            this.pool.query(sql, params)
                .then(result => callback(null, result.rows[0]))
                .catch(err => {
                    console.error('[PostgreSQL] Get error:', err.message);
                    console.error('[PostgreSQL] SQL:', sql);
                    callback(err, null);
                });
        } else {
            // Promise pattern
            return this.pool.query(sql, params)
                .then(result => result.rows[0])
                .catch(err => {
                    console.error('[PostgreSQL] Get error:', err.message);
                    console.error('[PostgreSQL] SQL:', sql);
                    throw err;
                });
        }
    }

    /**
     * Execute INSERT/UPDATE/DELETE
     * Supports both Promise and callback patterns
     */
    run(text, params = [], callback) {
        // Handle case where params is the callback
        if (typeof params === 'function') {
            callback = params;
            params = [];
        }

        let sql = convertSQL(text);

        // Add RETURNING * for INSERT to get lastID
        const isInsert = sql.trim().toUpperCase().startsWith('INSERT');
        const hasReturning = sql.toUpperCase().includes('RETURNING');

        if (isInsert && !hasReturning) {
            // Try to add RETURNING id if it's a simple INSERT
            sql = sql.replace(/;?\s*$/, ' RETURNING id');
        }

        if (typeof callback === 'function') {
            // Callback pattern (SQLite-style)
            // The callback expects: function(err) with `this` having lastID and changes
            this.pool.query(sql, params)
                .then(result => {
                    const context = {
                        lastID: result.rows[0]?.id || null,
                        changes: result.rowCount
                    };
                    callback.call(context, null);
                })
                .catch(err => {
                    console.error('[PostgreSQL] Run error:', err.message);
                    console.error('[PostgreSQL] SQL:', sql);
                    callback.call({ lastID: null, changes: 0 }, err);
                });
        } else {
            // Promise pattern
            return this.pool.query(sql, params)
                .then(result => ({
                    lastID: result.rows[0]?.id || null,
                    changes: result.rowCount
                }))
                .catch(err => {
                    console.error('[PostgreSQL] Run error:', err.message);
                    console.error('[PostgreSQL] SQL:', sql);
                    throw err;
                });
        }
    }

    /**
     * Execute raw query (for Promise-based API)
     */
    query(text, params = []) {
        const sql = convertSQL(text);
        return this.pool.query(sql, params);
    }

    /**
     * Serialize is a no-op for PostgreSQL (used by SQLite for transaction-like behavior)
     */
    serialize(callback) {
        if (callback) callback();
    }

    /**
     * Close is a no-op since we're using a pool
     */
    close(callback) {
        if (typeof callback === 'function') {
            callback(null);
        }
    }

    /**
     * Release is a no-op since we're using a pool
     */
    release() {
        // No-op - pool manages connections
    }
}

// Singleton wrapper instance
let dbWrapper = null;

/**
 * Get database connection wrapper
 * Returns the same wrapper instance for all calls
 */
async function getDatabase() {
    if (!dbWrapper) {
        const pool = getPostgresPool();
        dbWrapper = new PostgresWrapper(pool);
        logger.info('Connected to PostgreSQL database');
    }
    return dbWrapper;
}

/**
 * Initialize database schema
 */
async function initializeDatabase() {
    const pool = getPostgresPool();

    try {
        // Test connection
        await pool.query('SELECT NOW()');
        logger.info('Connected to PostgreSQL database');

        // Create core tables
        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(100) UNIQUE NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                full_name VARCHAR(255),
                role VARCHAR(50) DEFAULT 'production_engineer',
                is_active INTEGER DEFAULT 1,
                phone TEXT,
                department TEXT,
                avatar_url TEXT,
                created_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_login TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_sessions (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id),
                session_token TEXT NOT NULL,
                expires_at TIMESTAMP NOT NULL,
                ip_address TEXT,
                user_agent TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_activity_log (
                id SERIAL PRIMARY KEY,
                user_id INTEGER,
                action VARCHAR(100) NOT NULL,
                resource VARCHAR(100),
                resource_id INTEGER,
                details TEXT,
                ip_address TEXT,
                user_agent TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS roles (
                id SERIAL PRIMARY KEY,
                name VARCHAR(100) UNIQUE NOT NULL,
                label VARCHAR(255) NOT NULL,
                description TEXT,
                is_system INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Insert default roles
        const defaultRoles = [
            { name: 'admin', label: 'Administrator', description: 'Full system access', is_system: 1 },
            { name: 'production_manager', label: 'Production Manager', description: 'Manage production and materials', is_system: 1 },
            { name: 'production_engineer', label: 'Production Engineer', description: 'Production planning and engineering', is_system: 1 },
            { name: 'accountant', label: 'Accountant', description: 'View costs and financial data', is_system: 1 },
            { name: 'viewer', label: 'Viewer', description: 'Read-only access', is_system: 1 }
        ];
        for (const role of defaultRoles) {
            await pool.query(`
                INSERT INTO roles (name, label, description, is_system)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (name) DO NOTHING
            `, [role.name, role.label, role.description, role.is_system]);
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS role_permissions (
                id SERIAL PRIMARY KEY,
                role_id INTEGER REFERENCES roles(id) ON DELETE CASCADE,
                resource VARCHAR(100) NOT NULL,
                action VARCHAR(50) NOT NULL,
                allowed INTEGER DEFAULT 1,
                UNIQUE(role_id, resource, action)
            )
        `);

        // Seed admin permissions
        const RESOURCES = [
            { key: 'materials', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'boms', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'orders', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'inventory', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'purchase', actions: ['read', 'create', 'update', 'approve'] },
            { key: 'accounting', actions: ['read', 'update', 'post', 'close'] },
            { key: 'hr', actions: ['read', 'update', 'approve'] },
            { key: 'mrp', actions: ['read', 'run', 'confirm'] },
            { key: 'eco', actions: ['read', 'update', 'approve'] },
            { key: 'production', actions: ['read', 'update', 'schedule'] },
            { key: 'quality', actions: ['read', 'create', 'approve'] },
            { key: 'cabinets', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'nesting', actions: ['read', 'run', 'export'] },
            { key: 'reports', actions: ['read', 'export'] },
            { key: 'users', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'system', actions: ['read', 'manage'] },
            { key: 'suppliers', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'requisitions', actions: ['read', 'create', 'approve', 'delete'] },
            { key: 'hardware', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'edge_banding', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'assembly', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'cost_variance', actions: ['read', 'export'] },
            { key: 'templates', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'cnc', actions: ['read', 'export', 'configure'] },
            { key: 'docs', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'automation', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'offcuts', actions: ['read', 'create', 'update', 'delete'] },
            { key: 'analytics', actions: ['read', 'export'] },
            { key: 'audit', actions: ['read', 'export'] },
            { key: 'backup', actions: ['read', 'create', 'restore'] }
        ];

        const adminRoleResult = await pool.query("SELECT id FROM roles WHERE name = 'admin'");
        if (adminRoleResult.rows.length > 0) {
            const adminRoleId = adminRoleResult.rows[0].id;
            for (const res of RESOURCES) {
                for (const action of res.actions) {
                    await pool.query(`
                        INSERT INTO role_permissions (role_id, resource, action, allowed)
                        VALUES ($1, $2, $3, 1)
                        ON CONFLICT (role_id, resource, action) DO NOTHING
                    `, [adminRoleId, res.key, action]);
                }
            }
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS categories (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                image_url TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS subcategories (
                id SERIAL PRIMARY KEY,
                category_id INTEGER REFERENCES categories(id),
                name VARCHAR(255) NOT NULL,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS materials (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL UNIQUE,
                brand VARCHAR(255),
                description TEXT,
                current_cost DECIMAL(10,4) DEFAULT 0,
                category_id INTEGER REFERENCES categories(id),
                subcategory_id INTEGER REFERENCES subcategories(id),
                purchase_unit VARCHAR(50),
                consumption_unit VARCHAR(50),
                stock_unit VARCHAR(50),
                issue_unit VARCHAR(50),
                bom_unit VARCHAR(50),
                purchase_pack_size DECIMAL(10,4) DEFAULT 1,
                purchase_to_stock DECIMAL(15,6) DEFAULT 1,
                issue_to_stock DECIMAL(15,6) DEFAULT 1,
                bom_to_stock DECIMAL(15,6) DEFAULT 1,
                unit_category VARCHAR(50),
                image_path TEXT,
                custom_conversions TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Ensure UNIQUE constraint on materials.name (needed for ON CONFLICT upserts)
        await pool.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS materials_name_unique ON materials (name)
        `);

        // Migration: add unit conversion columns for existing databases
        const unitMigrationCols = [
            { name: 'stock_unit', type: 'VARCHAR(50)' },
            { name: 'issue_unit', type: 'VARCHAR(50)' },
            { name: 'purchase_to_stock', type: 'DECIMAL(15,6) DEFAULT 1' },
            { name: 'issue_to_stock', type: 'DECIMAL(15,6) DEFAULT 1' },
            { name: 'bom_to_stock', type: 'DECIMAL(15,6) DEFAULT 1' }
        ];
        for (const col of unitMigrationCols) {
            try {
                await pool.query(`ALTER TABLE materials ADD COLUMN ${col.name} ${col.type}`);
            } catch (e) {
                // Column already exists — ignore
            }
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS material_price_history (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                price DECIMAL(10,4) NOT NULL,
                effective_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                source VARCHAR(100),
                notes TEXT
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS bom_models (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                image_url TEXT,
                technical_drawing_url TEXT,
                is_template INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS bom_items (
                id SERIAL PRIMARY KEY,
                bom_model_id INTEGER REFERENCES bom_models(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id),
                sub_bom_id INTEGER REFERENCES bom_models(id),
                quantity DECIMAL(10,4) NOT NULL DEFAULT 1,
                unit VARCHAR(50),
                scrap_factor DECIMAL(5,4) DEFAULT 0,
                notes TEXT,
                is_optional INTEGER DEFAULT 0
            )
        `);

        // Migration: add multi-level BOM and scrap columns
        try { await pool.query(`ALTER TABLE bom_items ADD COLUMN sub_bom_id INTEGER REFERENCES bom_models(id)`); } catch (e) { }
        try { await pool.query(`ALTER TABLE bom_items ADD COLUMN scrap_factor DECIMAL(5,4) DEFAULT 0`); } catch (e) { }

        // Customers table
        await pool.query(`
            CREATE TABLE IF NOT EXISTS customers (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                contact_person TEXT,
                email VARCHAR(255),
                phone VARCHAR(100),
                address TEXT,
                tax_id VARCHAR(100),
                payment_terms VARCHAR(100) DEFAULT 'Net 30',
                credit_limit DECIMAL(12,2) DEFAULT 0,
                currency VARCHAR(10) DEFAULT 'EGP',
                notes TEXT,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS orders (
                id SERIAL PRIMARY KEY,
                order_number VARCHAR(100) UNIQUE,
                customer_id INTEGER REFERENCES customers(id),
                customer_name VARCHAR(255),
                status VARCHAR(50) DEFAULT 'pending',
                priority VARCHAR(50) DEFAULT 'medium',
                order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                due_date DATE,
                notes TEXT,
                total_cost DECIMAL(12,2) DEFAULT 0,
                is_template INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Migration: add customer_id to orders
        try {
            await pool.query(`ALTER TABLE orders ADD COLUMN customer_id INTEGER REFERENCES customers(id)`);
        } catch (e) { /* already exists */ }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS product_bundles (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                bundle_type VARCHAR(50) DEFAULT 'set',
                image_url TEXT,
                base_price DECIMAL(12,2) DEFAULT 0,
                discount_percentage DECIMAL(5,2) DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS bundle_items (
                id SERIAL PRIMARY KEY,
                bundle_id INTEGER REFERENCES product_bundles(id) ON DELETE CASCADE,
                bom_model_id INTEGER REFERENCES bom_models(id),
                quantity INTEGER DEFAULT 1,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS order_items (
                id SERIAL PRIMARY KEY,
                order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
                bom_model_id INTEGER REFERENCES bom_models(id),
                bundle_id INTEGER REFERENCES product_bundles(id),
                item_type VARCHAR(50) DEFAULT 'bom',
                quantity INTEGER DEFAULT 1,
                unit_cost DECIMAL(10,2) DEFAULT 0,
                total_cost DECIMAL(12,2) DEFAULT 0,
                notes TEXT
            )
        `);

        // Suppliers table
        await pool.query(`
            CREATE TABLE IF NOT EXISTS suppliers (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL UNIQUE,
                contact_person TEXT,
                email VARCHAR(255),
                phone VARCHAR(100),
                address TEXT,
                website TEXT,
                payment_terms VARCHAR(100) DEFAULT 'Net 30',
                lead_time_days INTEGER DEFAULT 7,
                minimum_order_amount DECIMAL(10,2) DEFAULT 0,
                discount_percentage DECIMAL(5,2) DEFAULT 0,
                rating INTEGER DEFAULT 5,
                notes TEXT,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS purchase_orders (
                id SERIAL PRIMARY KEY,
                po_number VARCHAR(100) UNIQUE,
                supplier_id INTEGER REFERENCES suppliers(id),
                pr_id INTEGER,
                status VARCHAR(50) DEFAULT 'draft',
                notes TEXT,
                total_cost DECIMAL(12,2) DEFAULT 0,
                sent_at TIMESTAMP,
                generated_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS purchase_order_items (
                id SERIAL PRIMARY KEY,
                purchase_order_id INTEGER REFERENCES purchase_orders(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id),
                supplier_id INTEGER REFERENCES suppliers(id),
                quantity_needed DECIMAL(10,4) DEFAULT 0,
                purchase_quantity DECIMAL(10,4) DEFAULT 0,
                purchase_unit VARCHAR(50),
                unit_cost DECIMAL(10,4) DEFAULT 0,
                total_cost DECIMAL(12,2) DEFAULT 0,
                received_quantity DECIMAL(10,4) DEFAULT 0,
                invoiced_quantity DECIMAL(10,4) DEFAULT 0,
                gr_id INTEGER,
                invoice_id INTEGER,
                match_status VARCHAR(50) DEFAULT 'UNMATCHED',
                status VARCHAR(50) DEFAULT 'PENDING',
                expected_delivery_date TIMESTAMP,
                actual_delivery_date TIMESTAMP,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Migration: 3-way match columns
        const poiMatchCols = [
            { name: 'invoiced_quantity', type: 'DECIMAL(10,4) DEFAULT 0' },
            { name: 'gr_id', type: 'INTEGER' },
            { name: 'invoice_id', type: 'INTEGER' },
            { name: 'match_status', type: "VARCHAR(50) DEFAULT 'UNMATCHED'" }
        ];
        for (const col of poiMatchCols) {
            try { await pool.query(`ALTER TABLE purchase_order_items ADD COLUMN ${col.name} ${col.type}`); } catch (e) { }
        }

        // Purchase Requests
        await pool.query(`
            CREATE TABLE IF NOT EXISTS purchase_requests (
                id SERIAL PRIMARY KEY,
                pr_no VARCHAR(100) UNIQUE,
                requester_id INTEGER,
                department TEXT,
                status VARCHAR(50) DEFAULT 'DRAFT',
                notes TEXT,
                approved_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS purchase_request_items (
                id SERIAL PRIMARY KEY,
                purchase_request_id INTEGER REFERENCES purchase_requests(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id) ON DELETE CASCADE,
                requested_qty DECIMAL(10,4) NOT NULL,
                approved_qty DECIMAL(10,4) DEFAULT 0,
                unit VARCHAR(50),
                target_date TIMESTAMP,
                supplier_id INTEGER,
                item_status VARCHAR(50) DEFAULT 'PENDING',
                remarks TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Receipts
        await pool.query(`
            CREATE TABLE IF NOT EXISTS receipts (
                id SERIAL PRIMARY KEY,
                receipt_no VARCHAR(100) UNIQUE,
                po_id INTEGER NOT NULL,
                status VARCHAR(50) DEFAULT 'DRAFT',
                received_by INTEGER,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS receipt_items (
                id SERIAL PRIMARY KEY,
                receipt_id INTEGER REFERENCES receipts(id) ON DELETE CASCADE,
                po_item_id INTEGER REFERENCES purchase_order_items(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id) ON DELETE CASCADE,
                received_qty DECIMAL(10,4) NOT NULL,
                unit VARCHAR(50),
                item_status VARCHAR(50) DEFAULT 'PENDING',
                remarks TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Indexes for purchase requests and receipts
        try { await pool.query(`CREATE INDEX IF NOT EXISTS idx_pr_status ON purchase_requests(status)`); } catch (e) { }
        try { await pool.query(`CREATE INDEX IF NOT EXISTS idx_pr_items_pr ON purchase_request_items(purchase_request_id)`); } catch (e) { }
        try { await pool.query(`CREATE INDEX IF NOT EXISTS idx_receipts_po ON receipts(po_id)`); } catch (e) { }
        try { await pool.query(`CREATE INDEX IF NOT EXISTS idx_receipt_items_receipt ON receipt_items(receipt_id)`); } catch (e) { }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS messages (
                id SERIAL PRIMARY KEY,
                sender_id INTEGER REFERENCES users(id),
                receiver_id INTEGER REFERENCES users(id),
                content TEXT NOT NULL,
                is_read INTEGER DEFAULT 0,
                attachment_url TEXT,
                attachment_name TEXT,
                attachment_type TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_preferences (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id),
                pref_key VARCHAR(255) NOT NULL,
                pref_value TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, pref_key)
            )
        `);

        // Cabinet & Nesting Tables
        await pool.query(`
            CREATE TABLE IF NOT EXISTS cabinet_templates (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                params_schema JSONB,
                part_definitions JSONB,
                thumbnail_url TEXT,
                preview_image_url TEXT,
                render_glb_path TEXT,
                owner_id INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cabinet_instances (
                id SERIAL PRIMARY KEY,
                template_id INTEGER REFERENCES cabinet_templates(id),
                name VARCHAR(255) NOT NULL,
                params JSONB,
                status VARCHAR(50) DEFAULT 'draft',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS edge_banding_materials (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                thickness_mm DECIMAL(10,4) DEFAULT 1.0,
                width_mm DECIMAL(10,4),
                cost_per_meter DECIMAL(10,4),
                color VARCHAR(100),
                finish VARCHAR(100),
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cabinet_parts (
                id SERIAL PRIMARY KEY,
                instance_id INTEGER REFERENCES cabinet_instances(id) ON DELETE CASCADE,
                cabinet_instance_id INTEGER REFERENCES cabinet_instances(id) ON DELETE CASCADE,
                part_type VARCHAR(100),
                name VARCHAR(255),
                qty INTEGER DEFAULT 1,
                width_mm DECIMAL(10,4),
                height_mm DECIMAL(10,4),
                thickness_mm DECIMAL(10,4),
                material_id INTEGER REFERENCES materials(id),
                edge_banding_material_id INTEGER REFERENCES edge_banding_materials(id),
                edge_top INTEGER DEFAULT 0,
                edge_bottom INTEGER DEFAULT 0,
                edge_left INTEGER DEFAULT 0,
                edge_right INTEGER DEFAULT 0,
                grain_direction VARCHAR(50),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cabinet_hardware (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                type VARCHAR(100),
                sku VARCHAR(100),
                category VARCHAR(100),
                unit_price DECIMAL(10,4) DEFAULT 0,
                cost_per_unit DECIMAL(10,4) DEFAULT 0,
                image_url TEXT,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cabinet_hardware_items (
                id SERIAL PRIMARY KEY,
                instance_id INTEGER REFERENCES cabinet_instances(id) ON DELETE CASCADE,
                hardware_id INTEGER REFERENCES cabinet_hardware(id),
                quantity INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS nesting_jobs (
                id SERIAL PRIMARY KEY,
                raw_material_id INTEGER REFERENCES materials(id),
                sheet_width_mm DECIMAL(10,4),
                sheet_height_mm DECIMAL(10,4),
                algorithm VARCHAR(50) DEFAULT 'guillotine',
                params JSONB,
                result_json JSONB,
                status VARCHAR(50) DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS offcuts (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                width_mm DECIMAL(10,4) NOT NULL,
                height_mm DECIMAL(10,4) NOT NULL,
                thickness_mm DECIMAL(10,4),
                location VARCHAR(100),
                source_job_id INTEGER REFERENCES nesting_jobs(id),
                source_sheet_index INTEGER,
                quality VARCHAR(50) DEFAULT 'good',
                is_available INTEGER DEFAULT 1,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS defect_zones (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                sheet_type VARCHAR(100),
                x_mm DECIMAL(10,4),
                y_mm DECIMAL(10,4),
                width_mm DECIMAL(10,4),
                height_mm DECIMAL(10,4),
                defect_type VARCHAR(50),
                severity VARCHAR(50),
                is_active INTEGER DEFAULT 1,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )\r
        `);

        // Work Orders for production scheduling
        await pool.query(`
            CREATE TABLE IF NOT EXISTS work_orders (
                id SERIAL PRIMARY KEY,
                wo_number VARCHAR(100) UNIQUE,
                order_id INTEGER REFERENCES orders(id),
                bom_model_id INTEGER REFERENCES bom_models(id),
                quantity INTEGER DEFAULT 1,
                priority VARCHAR(50) DEFAULT 'medium',
                status VARCHAR(50) DEFAULT 'PLANNED',
                assigned_to INTEGER REFERENCES users(id),
                scheduled_start TIMESTAMP,
                scheduled_end TIMESTAMP,
                actual_start TIMESTAMP,
                actual_end TIMESTAMP,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Work order stages for tracking production progress
        await pool.query(`
            CREATE TABLE IF NOT EXISTS work_order_stages (
                id SERIAL PRIMARY KEY,
                work_order_id INTEGER NOT NULL,
                stage_name VARCHAR(100) NOT NULL,
                stage_order INTEGER DEFAULT 0,
                status VARCHAR(50) DEFAULT 'PENDING',
                assigned_to INTEGER,
                machine_id INTEGER,
                planned_duration_min INTEGER DEFAULT 0,
                actual_duration_min INTEGER DEFAULT 0,
                started_at TIMESTAMP,
                completed_at TIMESTAMP,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Production & Quality Tables
        await pool.query(`
            CREATE TABLE IF NOT EXISTS production_jobs (
                id SERIAL PRIMARY KEY,
                cabinet_instance_id INTEGER NOT NULL REFERENCES cabinet_instances(id),
                scheduled_start TIMESTAMP,
                scheduled_end TIMESTAMP,
                status VARCHAR(50) DEFAULT 'scheduled',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS quality_inspections (
                id SERIAL PRIMARY KEY,
                cabinet_instance_id INTEGER,
                work_order_id INTEGER,
                stage VARCHAR(100),
                inspector VARCHAR(100),
                checklist_json JSONB,
                overall_status VARCHAR(50),
                pass_rate DECIMAL(5,2),
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS qc_defects (
                id SERIAL PRIMARY KEY,
                inspection_id INTEGER,
                work_order_id INTEGER,
                defect_type VARCHAR(100) NOT NULL,
                severity VARCHAR(50) DEFAULT 'MINOR',
                description TEXT,
                photo_path VARCHAR(500),
                location VARCHAR(255),
                reported_by VARCHAR(100),
                resolution VARCHAR(50) DEFAULT 'OPEN',
                resolution_notes TEXT,
                resolved_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Accounting Tables - Sales Invoices
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_sales_invoices (
                id SERIAL PRIMARY KEY,
                customer_name VARCHAR(255),
                invoice_no VARCHAR(100),
                invoice_date TIMESTAMP,
                currency VARCHAR(10) DEFAULT 'EGP',
                total_amount DECIMAL(12,2) DEFAULT 0,
                subtotal_amount DECIMAL(12,2) DEFAULT 0,
                tax_rate DECIMAL(5,2) DEFAULT 0,
                tax_amount DECIMAL(12,2) DEFAULT 0,
                is_tax_inclusive INTEGER DEFAULT 0,
                tax_code VARCHAR(50),
                status VARCHAR(50) DEFAULT 'DRAFT',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);



        // Accounting Tables - Purchase Invoices
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_invoices (
                id SERIAL PRIMARY KEY,
                supplier_id INTEGER REFERENCES suppliers(id),
                invoice_no VARCHAR(100),
                invoice_date TIMESTAMP,
                currency VARCHAR(10) DEFAULT 'EGP',
                total_amount DECIMAL(12,2) DEFAULT 0,
                subtotal_amount DECIMAL(12,2) DEFAULT 0,
                tax_rate DECIMAL(5,2) DEFAULT 0,
                tax_amount DECIMAL(12,2) DEFAULT 0,
                is_tax_inclusive INTEGER DEFAULT 0,
                tax_code VARCHAR(50),
                status VARCHAR(50) DEFAULT 'DRAFT',
                receipt_id INTEGER, 
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Accounting Tables - Payments
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_payments (
                id SERIAL PRIMARY KEY,
                type VARCHAR(50) NOT NULL, -- SUPPLIER or CLIENT
                supplier_id INTEGER REFERENCES suppliers(id),
                customer_name VARCHAR(255),
                invoice_id INTEGER,
                payment_date TIMESTAMP,
                currency VARCHAR(10) DEFAULT 'EGP',
                amount DECIMAL(12,2) DEFAULT 0,
                method VARCHAR(50),
                reference VARCHAR(100),
                notes TEXT,
                status VARCHAR(50) DEFAULT 'DRAFT',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Accounting Tables - Allocations (for linking payments to invoices)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_allocations (
                id SERIAL PRIMARY KEY,
                payment_id INTEGER REFERENCES accounting_payments(id) ON DELETE CASCADE,
                invoice_id INTEGER, -- Polymorphic: depends on payment type
                amount DECIMAL(12,2) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Accounting Tables - Bank Statements
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_bank_statements (
                id SERIAL PRIMARY KEY,
                bank_account_code VARCHAR(50),
                currency VARCHAR(10) DEFAULT 'EGP',
                statement_start_date TIMESTAMP,
                statement_end_date TIMESTAMP,
                opening_balance DECIMAL(12,2) DEFAULT 0,
                closing_balance DECIMAL(12,2) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_bank_statement_lines (
                id SERIAL PRIMARY KEY,
                statement_id INTEGER REFERENCES accounting_bank_statements(id) ON DELETE CASCADE,
                txn_date TIMESTAMP,
                description TEXT,
                amount DECIMAL(12,2) DEFAULT 0,
                currency VARCHAR(10) DEFAULT 'EGP',
                reference VARCHAR(100),
                external_id VARCHAR(100),
                matched INTEGER DEFAULT 0,
                matched_entry_id INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Create default admin user if not exists
        const adminCheck = await pool.query("SELECT id FROM users WHERE username = 'admin'");
        if (adminCheck.rows.length === 0) {
            const bcrypt = require('bcrypt');
            const passwordHash = await bcrypt.hash('admin123', 10);
            await pool.query(`
                INSERT INTO users (username, email, password_hash, full_name, role, is_active)
                VALUES ('admin', 'admin@example.com', $1, 'Administrator', 'admin', 1)
            `, [passwordHash]);
            console.log('[Database] Created default admin user (admin/admin123)');
        }

        /*
        // Create default permissions - DISABLED (Data migrated from SQLite)
        const defaultPermissions = [
            ['admin', 'users', 'read'], ['admin', 'users', 'create'], ['admin', 'users', 'update'], ['admin', 'users', 'delete'],
            ['admin', 'materials', 'read'], ['admin', 'materials', 'create'], ['admin', 'materials', 'update'], ['admin', 'materials', 'delete'],
            ['admin', 'orders', 'read'], ['admin', 'orders', 'create'], ['admin', 'orders', 'update'], ['admin', 'orders', 'delete'],
            ['admin', 'system', 'manage'],
            ['production_manager', 'users', 'read'], ['production_manager', 'users', 'create'], ['production_manager', 'users', 'update'],
            ['production_manager', 'materials', 'read'], ['production_manager', 'materials', 'create'], ['production_manager', 'materials', 'update'],
            ['production_manager', 'orders', 'read'], ['production_manager', 'orders', 'create'], ['production_manager', 'orders', 'update'],
            ['production_engineer', 'materials', 'read'],
            ['production_engineer', 'orders', 'read'], ['production_engineer', 'orders', 'update'],
            ['accountant', 'materials', 'read'],
            ['accountant', 'orders', 'read'],
        ];

        for (const [role, resource, action] of defaultPermissions) {
            // This logic needs to be updated to use role_id if re-enabled
            // await pool.query(`
            //     INSERT INTO role_permissions (role, resource, action, allowed)
            //     VALUES ($1, $2, $3, 1)
            //     ON CONFLICT (role, resource, action) DO NOTHING
            // `, [role, resource, action]);
        }
        */


        // --- Missing Tables Added for API Fixes ---

        await pool.query(`
            CREATE TABLE IF NOT EXISTS audit_logs (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id),
                action VARCHAR(100) NOT NULL,
                resource VARCHAR(100),
                resource_id VARCHAR(100),
                details JSONB,
                ip_address TEXT,
                user_agent TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS reorder_rules (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                supplier_id INTEGER REFERENCES suppliers(id),
                min_stock DECIMAL(10,4) DEFAULT 0,
                reorder_quantity DECIMAL(10,4) DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS inventory (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id) UNIQUE,
                current_stock DECIMAL(10,4) DEFAULT 0,
                minimum_stock DECIMAL(10,4) DEFAULT 0,
                reorder_point DECIMAL(10,4) DEFAULT 0,
                maximum_stock DECIMAL(10,4) DEFAULT 0,
                location VARCHAR(100),
                valuation_method VARCHAR(50) DEFAULT 'WEIGHTED_AVG',
                weighted_avg_cost DECIMAL(15,4) DEFAULT 0,
                last_valuation_date TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Migration: add inventory valuation columns
        const invMigrationCols = [
            { name: 'valuation_method', type: "VARCHAR(50) DEFAULT 'WEIGHTED_AVG'" },
            { name: 'weighted_avg_cost', type: 'DECIMAL(15,4) DEFAULT 0' },
            { name: 'last_valuation_date', type: 'TIMESTAMP' }
        ];
        for (const col of invMigrationCols) {
            try {
                await pool.query(`ALTER TABLE inventory ADD COLUMN ${col.name} ${col.type}`);
            } catch (e) { /* already exists */ }
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS inventory_movements (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                movement_type VARCHAR(50) NOT NULL,
                quantity DECIMAL(10,4) NOT NULL,
                reference_id VARCHAR(100),
                reference_type VARCHAR(50),
                notes TEXT,
                movement_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                created_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Alias: if old column 'date' exists but 'movement_date' doesn't, rename it
        try { await pool.query(`ALTER TABLE inventory_movements RENAME COLUMN date TO movement_date`); } catch (e) { /* already renamed or doesn't exist */ }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS reorder_alerts (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                alert_type VARCHAR(50) NOT NULL,
                current_stock DECIMAL(10,4),
                threshold_value DECIMAL(10,4),
                status VARCHAR(50) DEFAULT 'ACTIVE',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS requisitions (
                id SERIAL PRIMARY KEY,
                request_no VARCHAR(100) UNIQUE,
                requester_id INTEGER REFERENCES users(id),
                department VARCHAR(100),
                status VARCHAR(50) DEFAULT 'DRAFT',
                notes TEXT,
                approved_by INTEGER REFERENCES users(id),
                issued_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS requisition_items (
                id SERIAL PRIMARY KEY,
                requisition_id INTEGER REFERENCES requisitions(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id),
                requested_qty DECIMAL(10,4) DEFAULT 0,
                approved_qty DECIMAL(10,4) DEFAULT 0,
                issued_qty DECIMAL(10,4) DEFAULT 0,
                unit VARCHAR(50),
                item_status VARCHAR(50) DEFAULT 'PENDING',
                remarks TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS print_templates (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                type VARCHAR(100),
                content TEXT,
                is_default INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS assembly_instructions (
                id SERIAL PRIMARY KEY,
                bom_model_id INTEGER REFERENCES bom_models(id),
                step_number INTEGER NOT NULL,
                instruction TEXT,
                image_url TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cost_variance_reports (
                id SERIAL PRIMARY KEY,
                report_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                parameters JSONB,
                results JSONB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cnc_programs (
                id SERIAL PRIMARY KEY,
                bom_model_id INTEGER REFERENCES bom_models(id),
                program_name VARCHAR(255) NOT NULL,
                machine_type VARCHAR(100),
                gcode_file_url TEXT,
                estimated_time_mins DECIMAL(10,2),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS polyboard_projects (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                project_file_url TEXT,
                status VARCHAR(50),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS mrp_runs (
                id SERIAL PRIMARY KEY,
                run_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                parameters JSONB,
                status VARCHAR(50),
                results JSONB,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS automation_workflows (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                trigger_event VARCHAR(100) NOT NULL,
                conditions JSONB,
                actions JSONB,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS bulk_operations (
                id SERIAL PRIMARY KEY,
                operation_type VARCHAR(100) NOT NULL,
                status VARCHAR(50) DEFAULT 'PENDING',
                details JSONB,
                created_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at TIMESTAMP
            )
        `);

        // Accounting Base
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_accounts (
                id SERIAL PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                name VARCHAR(255) NOT NULL,
                type VARCHAR(100),
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Seed chart of accounts if empty
        const acctCountRes = await pool.query(`SELECT COUNT(*) as cnt FROM accounting_accounts`);
        if (!acctCountRes.rows[0].cnt || Number(acctCountRes.rows[0].cnt) === 0) {
            const chartOfAccounts = [
                // Assets (1xxx)
                ['1000', 'Cash & Bank', 'ASSET'],
                ['1100', 'Petty Cash', 'ASSET'],
                ['1200', 'Accounts Receivable', 'ASSET'],
                ['1300', 'Raw Materials Inventory', 'ASSET'],
                ['1310', 'Finished Goods Inventory', 'ASSET'],
                ['1320', 'Consumable Tools Inventory', 'ASSET'],
                ['1330', 'Maintenance Supplies Inventory', 'ASSET'],
                ['1350', 'GR/IR Clearing', 'ASSET'],
                ['1400', 'Work In Progress (WIP)', 'ASSET'],
                ['1500', 'Fixed Assets', 'ASSET'],
                ['1510', 'Machinery & Equipment', 'ASSET'],
                ['1520', 'Furniture & Fixtures', 'ASSET'],
                ['1600', 'Accumulated Depreciation', 'ASSET'],
                // Liabilities (2xxx)
                ['2001', 'Accounts Payable', 'LIABILITY'],
                ['2100', 'Salary Payable', 'LIABILITY'],
                ['2110', 'Tax Withheld', 'LIABILITY'],
                ['2200', 'Social Insurance Payable', 'LIABILITY'],
                ['2300', 'VAT Payable', 'LIABILITY'],
                ['2400', 'Accrued Expenses', 'LIABILITY'],
                // Equity (3xxx)
                ['3000', 'Owner Equity / Capital', 'EQUITY'],
                ['3100', 'Retained Earnings', 'EQUITY'],
                // Revenue (4xxx)
                ['4001', 'Sales Revenue', 'REVENUE'],
                ['4100', 'Service Revenue', 'REVENUE'],
                ['4200', 'Other Income', 'REVENUE'],
                ['4300', 'Discounts Given', 'REVENUE'],
                // Cost of Goods Sold (5xxx)
                ['5001', 'Cost of Goods Sold (COGS)', 'COGS'],
                ['5500', 'Inventory Adjustment', 'COGS'],
                // Expenses (6xxx)
                ['6100', 'Salary Expense', 'EXPENSE'],
                ['6110', 'Social Insurance Expense', 'EXPENSE'],
                ['6200', 'Direct Labor Expense', 'EXPENSE'],
                ['6300', 'Manufacturing Overhead', 'EXPENSE'],
                ['6310', 'Consumable Tools Expense', 'EXPENSE'],
                ['6400', 'Machine Maintenance Expense', 'EXPENSE'],
                ['6500', 'Rent Expense', 'EXPENSE'],
                ['6600', 'Utilities Expense', 'EXPENSE'],
                ['6700', 'Depreciation Expense', 'EXPENSE'],
                ['6800', 'Office Supplies Expense', 'EXPENSE'],
                ['6900', 'Miscellaneous Expense', 'EXPENSE'],
                ['6950', 'Bank Fees & Charges', 'EXPENSE'],
            ];
            for (const [code, name, type] of chartOfAccounts) {
                try {
                    await pool.query(
                        `INSERT INTO accounting_accounts (code, name, type) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
                        [code, name, type]
                    );
                } catch (e) { /* ignore duplicates */ }
            }
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_periods (
                id SERIAL PRIMARY KEY,
                name VARCHAR(100),
                start_date TIMESTAMP NOT NULL,
                end_date TIMESTAMP NOT NULL,
                status VARCHAR(50) DEFAULT 'OPEN',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS exchange_rates (
                id SERIAL PRIMARY KEY,
                from_currency VARCHAR(10) NOT NULL,
                to_currency VARCHAR(10) NOT NULL,
                rate DECIMAL(15,6) NOT NULL,
                rate_date TIMESTAMP NOT NULL,
                source VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(from_currency, to_currency, rate_date)
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_settings (
                id SERIAL PRIMARY KEY,
                key VARCHAR(100) UNIQUE NOT NULL,
                value TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `).catch(() => { });

        // Fix column names if table was created with old schema (setting_key/setting_value)
        await pool.query(`ALTER TABLE accounting_settings RENAME COLUMN setting_key TO key`).catch(() => { });
        await pool.query(`ALTER TABLE accounting_settings RENAME COLUMN setting_value TO value`).catch(() => { });

        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_journal_entries (
                id SERIAL PRIMARY KEY,
                reference VARCHAR(100),
                source_type VARCHAR(100),
                source_id VARCHAR(100),
                party_id VARCHAR(100),
                entry_date TIMESTAMP,
                posting_date TIMESTAMP,
                description TEXT,
                currency VARCHAR(10) DEFAULT 'EGP',
                functional_currency VARCHAR(10) DEFAULT 'EGP',
                status VARCHAR(50) DEFAULT 'DRAFT',
                posted_at TIMESTAMP,
                voided_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Migration: add missing journal entry columns
        const jeMigrationCols = [
            { name: 'reference', type: 'VARCHAR(100)' },
            { name: 'entry_date', type: 'TIMESTAMP' },
            { name: 'status', type: "VARCHAR(50) DEFAULT 'DRAFT'" },
            { name: 'posted_at', type: 'TIMESTAMP' },
            { name: 'voided_at', type: 'TIMESTAMP' },
            { name: 'updated_at', type: 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' }
        ];
        for (const col of jeMigrationCols) {
            try {
                await pool.query(`ALTER TABLE accounting_journal_entries ADD COLUMN ${col.name} ${col.type}`);
            } catch (e) { /* Column already exists */ }
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_journal_lines (
                id SERIAL PRIMARY KEY,
                entry_id INTEGER REFERENCES accounting_journal_entries(id) ON DELETE CASCADE,
                account_code VARCHAR(50) REFERENCES accounting_accounts(code),
                debit DECIMAL(15,2) DEFAULT 0,
                credit DECIMAL(15,2) DEFAULT 0,
                debit_amount DECIMAL(15,2) DEFAULT 0,
                credit_amount DECIMAL(15,2) DEFAULT 0,
                functional_debit DECIMAL(15,2) DEFAULT 0,
                functional_credit DECIMAL(15,2) DEFAULT 0,
                fx_rate DECIMAL(15,6) DEFAULT 1,
                fx_rate_date TIMESTAMP,
                material_id INTEGER,
                qty DECIMAL(15,2),
                unit VARCHAR(50),
                description TEXT,
                remarks TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Migration: add missing journal line columns
        const jlMigrationCols = [
            { name: 'debit_amount', type: 'DECIMAL(15,2) DEFAULT 0' },
            { name: 'credit_amount', type: 'DECIMAL(15,2) DEFAULT 0' },
            { name: 'description', type: 'TEXT' }
        ];
        for (const col of jlMigrationCols) {
            try {
                await pool.query(`ALTER TABLE accounting_journal_lines ADD COLUMN ${col.name} ${col.type}`);
            } catch (e) { /* Column already exists */ }
        }

        // HR Schema
        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_employees (
                id SERIAL PRIMARY KEY,
                full_name VARCHAR(255) NOT NULL,
                employee_code VARCHAR(100) UNIQUE,
                department VARCHAR(100),
                role VARCHAR(100),
                base_salary DECIMAL(12,2) DEFAULT 0,
                tax_rate DECIMAL(5,2) DEFAULT 0,
                deductions_rate DECIMAL(5,2) DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_payroll_runs (
                id SERIAL PRIMARY KEY,
                run_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                currency VARCHAR(10) DEFAULT 'USD',
                description TEXT,
                tax_rate DECIMAL(5,2) DEFAULT 0,
                deductions_rate DECIMAL(5,2) DEFAULT 0,
                status VARCHAR(50) DEFAULT 'DRAFT',
                posted_entry_id INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_payroll_items (
                id SERIAL PRIMARY KEY,
                run_id INTEGER REFERENCES hr_payroll_runs(id) ON DELETE CASCADE,
                employee_id INTEGER REFERENCES hr_employees(id),
                gross_amount DECIMAL(12,2) NOT NULL,
                tax_amount DECIMAL(12,2) DEFAULT 0,
                deductions_amount DECIMAL(12,2) DEFAULT 0,
                net_amount DECIMAL(12,2) NOT NULL
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_attendance (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER REFERENCES hr_employees(id),
                attendance_date DATE NOT NULL,
                check_in TIME,
                check_out TIME,
                hours DECIMAL(5,2) DEFAULT 0,
                source VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_time_rules (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER UNIQUE REFERENCES hr_employees(id),
                daily_hours DECIMAL(5,2) DEFAULT 8,
                work_start TIME,
                work_end TIME,
                grace_minutes INTEGER DEFAULT 0,
                overtime_rate DECIMAL(10,2) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_leave_requests (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER REFERENCES hr_employees(id),
                type VARCHAR(100) NOT NULL,
                start_date DATE NOT NULL,
                end_date DATE NOT NULL,
                status VARCHAR(50) DEFAULT 'PENDING',
                reason TEXT,
                attachment_url TEXT,
                approver_role VARCHAR(100),
                approved_by INTEGER,
                approved_at TIMESTAMP,
                approval_stage VARCHAR(50) DEFAULT 'MANAGER',
                approval_note TEXT,
                approval_history TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_holidays (
                id SERIAL PRIMARY KEY,
                holiday_date DATE NOT NULL,
                name VARCHAR(255) NOT NULL,
                is_paid INTEGER DEFAULT 1,
                region VARCHAR(100),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_insurance (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER REFERENCES hr_employees(id),
                provider VARCHAR(255),
                policy_no VARCHAR(100),
                start_date DATE,
                end_date DATE,
                premium_amount DECIMAL(10,2) DEFAULT 0,
                company_contribution DECIMAL(10,2) DEFAULT 0,
                employee_contribution DECIMAL(10,2) DEFAULT 0,
                renewal_reminder_date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_allowances (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER REFERENCES hr_employees(id),
                name VARCHAR(255) NOT NULL,
                amount DECIMAL(10,2) NOT NULL,
                recurring_type VARCHAR(50) DEFAULT 'MONTHLY',
                effective_start_date DATE,
                effective_end_date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS workflows (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                description TEXT,
                trigger_event VARCHAR(100),
                actions JSONB,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        // ===== PHASE 2 MEDIUM ISSUE TABLES =====

        // M1/M2: MOQ + lead_time on materials
        try { await pool.query(`ALTER TABLE materials ADD COLUMN moq DECIMAL(10,4) DEFAULT 0`); } catch (e) { }
        try { await pool.query(`ALTER TABLE materials ADD COLUMN lead_time_days INTEGER DEFAULT 0`); } catch (e) { }
        try { await pool.query(`ALTER TABLE materials ADD COLUMN barcode VARCHAR(100)`); } catch (e) { }

        // B4: BOM Routing Operations
        await pool.query(`
            CREATE TABLE IF NOT EXISTS bom_routing_operations (
                id SERIAL PRIMARY KEY,
                bom_model_id INTEGER REFERENCES bom_models(id) ON DELETE CASCADE,
                operation_seq INTEGER DEFAULT 10,
                operation_name VARCHAR(255) NOT NULL,
                workcenter VARCHAR(255),
                setup_time_min DECIMAL(10,2) DEFAULT 0,
                run_time_min DECIMAL(10,2) DEFAULT 0,
                labor_cost_per_hr DECIMAL(10,2) DEFAULT 0,
                machine_cost_per_hr DECIMAL(10,2) DEFAULT 0,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // B5: ECO (Engineering Change Orders)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS engineering_change_orders (
                id SERIAL PRIMARY KEY,
                eco_number VARCHAR(100) UNIQUE,
                bom_model_id INTEGER REFERENCES bom_models(id),
                title VARCHAR(255) NOT NULL,
                description TEXT,
                reason TEXT,
                status VARCHAR(50) DEFAULT 'DRAFT',
                priority VARCHAR(50) DEFAULT 'medium',
                requested_by INTEGER REFERENCES users(id),
                approved_by INTEGER REFERENCES users(id),
                changes JSONB,
                approved_at TIMESTAMP,
                implemented_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // O1: Delivery tracking on orders
        try { await pool.query(`ALTER TABLE orders ADD COLUMN shipping_address TEXT`); } catch (e) { }
        try { await pool.query(`ALTER TABLE orders ADD COLUMN shipping_status VARCHAR(50) DEFAULT 'NOT_SHIPPED'`); } catch (e) { }
        try { await pool.query(`ALTER TABLE orders ADD COLUMN tracking_number VARCHAR(255)`); } catch (e) { }
        try { await pool.query(`ALTER TABLE orders ADD COLUMN shipped_date TIMESTAMP`); } catch (e) { }
        try { await pool.query(`ALTER TABLE orders ADD COLUMN delivered_date TIMESTAMP`); } catch (e) { }

        // A1: Account hierarchy
        try { await pool.query(`ALTER TABLE accounting_accounts ADD COLUMN parent_code VARCHAR(50)`); } catch (e) { }
        try { await pool.query(`ALTER TABLE accounting_accounts ADD COLUMN level INTEGER DEFAULT 0`); } catch (e) { }

        // A4: Budget management
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_budgets (
                id SERIAL PRIMARY KEY,
                account_code VARCHAR(50),
                period_id INTEGER,
                budget_amount DECIMAL(15,2) DEFAULT 0,
                actual_amount DECIMAL(15,2) DEFAULT 0,
                variance DECIMAL(15,2) DEFAULT 0,
                fiscal_year INTEGER,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // A6: Tax codes
        await pool.query(`
            CREATE TABLE IF NOT EXISTS tax_codes (
                id SERIAL PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                name VARCHAR(255) NOT NULL,
                rate DECIMAL(5,4) NOT NULL DEFAULT 0,
                type VARCHAR(50) DEFAULT 'VAT',
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // A3: Recurring journal entries
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_recurring_entries (
                id SERIAL PRIMARY KEY,
                template_name VARCHAR(255) NOT NULL,
                description TEXT,
                frequency VARCHAR(50) DEFAULT 'MONTHLY',
                next_run_date TIMESTAMP,
                last_run_date TIMESTAMP,
                lines JSONB,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // A10: Invoice line items
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_invoice_lines (
                id SERIAL PRIMARY KEY,
                invoice_id INTEGER,
                description TEXT,
                quantity DECIMAL(10,4) DEFAULT 1,
                unit_price DECIMAL(15,4) DEFAULT 0,
                tax_code VARCHAR(50),
                tax_amount DECIMAL(15,2) DEFAULT 0,
                line_total DECIMAL(15,2) DEFAULT 0,
                material_id INTEGER REFERENCES materials(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // H1: End-of-service / Gratuity
        try { await pool.query(`ALTER TABLE hr_employees ADD COLUMN hire_date TIMESTAMP`); } catch (e) { }
        try { await pool.query(`ALTER TABLE hr_employees ADD COLUMN termination_date TIMESTAMP`); } catch (e) { }
        try { await pool.query(`ALTER TABLE hr_employees ADD COLUMN gratuity_eligible INTEGER DEFAULT 1`); } catch (e) { }

        // H4: Leave balances
        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_leave_balances (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER REFERENCES hr_employees(id) ON DELETE CASCADE,
                leave_type VARCHAR(50) NOT NULL,
                annual_entitlement DECIMAL(5,1) DEFAULT 0,
                used DECIMAL(5,1) DEFAULT 0,
                remaining DECIMAL(5,1) DEFAULT 0,
                fiscal_year INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(employee_id, leave_type, fiscal_year)
            )
        `);

        // S2: Supplier price list versioning
        await pool.query(`
            CREATE TABLE IF NOT EXISTS supplier_price_history (
                id SERIAL PRIMARY KEY,
                supplier_id INTEGER,
                material_id INTEGER REFERENCES materials(id),
                price DECIMAL(15,4) NOT NULL,
                currency VARCHAR(10) DEFAULT 'EGP',
                effective_from TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                effective_to TIMESTAMP,
                moq DECIMAL(10,4) DEFAULT 0,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // S3: RFQ
        await pool.query(`
            CREATE TABLE IF NOT EXISTS rfqs (
                id SERIAL PRIMARY KEY,
                rfq_number VARCHAR(100) UNIQUE,
                title VARCHAR(255),
                status VARCHAR(50) DEFAULT 'DRAFT',
                due_date TIMESTAMP,
                notes TEXT,
                created_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await pool.query(`
            CREATE TABLE IF NOT EXISTS rfq_items (
                id SERIAL PRIMARY KEY,
                rfq_id INTEGER REFERENCES rfqs(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id),
                quantity DECIMAL(10,4) DEFAULT 0,
                unit VARCHAR(50),
                notes TEXT
            )
        `);
        await pool.query(`
            CREATE TABLE IF NOT EXISTS rfq_responses (
                id SERIAL PRIMARY KEY,
                rfq_id INTEGER REFERENCES rfqs(id) ON DELETE CASCADE,
                supplier_id INTEGER,
                rfq_item_id INTEGER REFERENCES rfq_items(id),
                unit_price DECIMAL(15,4),
                lead_time_days INTEGER,
                notes TEXT,
                submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // I1: Warehouse bins
        await pool.query(`
            CREATE TABLE IF NOT EXISTS warehouse_bins (
                id SERIAL PRIMARY KEY,
                warehouse VARCHAR(255) NOT NULL,
                zone VARCHAR(100),
                aisle VARCHAR(50),
                rack VARCHAR(50),
                bin_code VARCHAR(100) UNIQUE NOT NULL,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // I2: Batch/lot tracking
        await pool.query(`
            CREATE TABLE IF NOT EXISTS inventory_batches (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                batch_number VARCHAR(100) NOT NULL,
                lot_number VARCHAR(100),
                quantity DECIMAL(10,4) DEFAULT 0,
                received_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                expiry_date TIMESTAMP,
                supplier_id INTEGER,
                purchase_order_id INTEGER,
                bin_id INTEGER REFERENCES warehouse_bins(id),
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // I3: Cycle counting
        await pool.query(`
            CREATE TABLE IF NOT EXISTS inventory_cycle_counts (
                id SERIAL PRIMARY KEY,
                material_id INTEGER REFERENCES materials(id),
                bin_id INTEGER REFERENCES warehouse_bins(id),
                system_qty DECIMAL(10,4) DEFAULT 0,
                counted_qty DECIMAL(10,4),
                variance DECIMAL(10,4),
                counted_by INTEGER REFERENCES users(id),
                counted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                status VARCHAR(50) DEFAULT 'PENDING',
                adjustment_applied INTEGER DEFAULT 0,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // PR2: Machine/workcenter capacity
        await pool.query(`
            CREATE TABLE IF NOT EXISTS workcenters (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                code VARCHAR(50) UNIQUE,
                capacity_hours_per_day DECIMAL(5,2) DEFAULT 8,
                efficiency_pct DECIMAL(5,2) DEFAULT 100,
                cost_per_hour DECIMAL(10,2) DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // MR2: Safety stock on inventory
        try { await pool.query(`ALTER TABLE inventory ADD COLUMN safety_stock DECIMAL(10,4) DEFAULT 0`); } catch (e) { }

        // Phase 3: Serial number tracking (L4)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS inventory_serial_numbers (
                id SERIAL PRIMARY KEY,
                material_id INTEGER NOT NULL,
                serial_number VARCHAR(255) NOT NULL UNIQUE,
                batch_id INTEGER,
                status VARCHAR(50) DEFAULT 'AVAILABLE',
                purchase_order_id INTEGER,
                work_order_id INTEGER,
                current_location VARCHAR(255),
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Phase 3: Performance reviews (L7)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS hr_performance_reviews (
                id SERIAL PRIMARY KEY,
                employee_id INTEGER NOT NULL,
                reviewer_id INTEGER,
                review_period VARCHAR(50),
                review_date DATE,
                rating DECIMAL(3,1),
                goals TEXT,
                achievements TEXT,
                areas_for_improvement TEXT,
                comments TEXT,
                status VARCHAR(50) DEFAULT 'DRAFT',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Phase 3: Standing/blanket POs (L3)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS standing_purchase_orders (
                id SERIAL PRIMARY KEY,
                supplier_id INTEGER NOT NULL,
                po_number VARCHAR(100) UNIQUE,
                description TEXT,
                start_date DATE,
                end_date DATE,
                max_amount DECIMAL(15,2),
                used_amount DECIMAL(15,2) DEFAULT 0,
                currency VARCHAR(10) DEFAULT 'EGP',
                status VARCHAR(50) DEFAULT 'ACTIVE',
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Phase 3: Bank reconciliation rules (L6)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS bank_reconciliation_rules (
                id SERIAL PRIMARY KEY,
                rule_name VARCHAR(255) NOT NULL,
                match_field VARCHAR(100),
                match_pattern VARCHAR(255),
                account_code VARCHAR(50),
                auto_match INTEGER DEFAULT 1,
                priority INTEGER DEFAULT 0,
                is_active INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // COGS Workflow: selling_price on order_items
        try { await pool.query(`ALTER TABLE order_items ADD COLUMN selling_price DECIMAL(15,4) DEFAULT 0`); } catch (e) { }
        try { await pool.query(`ALTER TABLE order_items ADD COLUMN discount_pct DECIMAL(5,2) DEFAULT 0`); } catch (e) { }

        // COGS Workflow: Sales Invoices
        await pool.query(`
            CREATE TABLE IF NOT EXISTS sales_invoices (
                id SERIAL PRIMARY KEY,
                invoice_no VARCHAR(100) UNIQUE,
                order_id INTEGER,
                customer_id INTEGER,
                customer_name VARCHAR(255),
                invoice_date DATE DEFAULT CURRENT_DATE,
                due_date DATE,
                currency VARCHAR(10) DEFAULT 'EGP',
                subtotal DECIMAL(15,4) DEFAULT 0,
                tax_rate DECIMAL(5,2) DEFAULT 0,
                tax_amount DECIMAL(15,4) DEFAULT 0,
                discount_amount DECIMAL(15,4) DEFAULT 0,
                total_amount DECIMAL(15,4) DEFAULT 0,
                total_cost DECIMAL(15,4) DEFAULT 0,
                gross_profit DECIMAL(15,4) DEFAULT 0,
                status VARCHAR(50) DEFAULT 'DRAFT',
                revenue_je_id INTEGER,
                cogs_je_id INTEGER,
                notes TEXT,
                created_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS sales_invoice_items (
                id SERIAL PRIMARY KEY,
                sales_invoice_id INTEGER NOT NULL,
                order_item_id INTEGER,
                bom_model_id INTEGER,
                description VARCHAR(500),
                quantity DECIMAL(10,4) DEFAULT 1,
                unit_cost DECIMAL(15,4) DEFAULT 0,
                selling_price DECIMAL(15,4) DEFAULT 0,
                discount_pct DECIMAL(5,2) DEFAULT 0,
                line_total DECIMAL(15,4) DEFAULT 0,
                line_cost DECIMAL(15,4) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Quotations
        await pool.query(`
            CREATE TABLE IF NOT EXISTS quotations (
                id SERIAL PRIMARY KEY,
                quote_number VARCHAR(100) UNIQUE,
                customer_id INTEGER,
                customer_name VARCHAR(255),
                status VARCHAR(50) DEFAULT 'DRAFT',
                valid_until DATE,
                subtotal DECIMAL(15,4) DEFAULT 0,
                tax_rate DECIMAL(5,2) DEFAULT 0,
                tax_amount DECIMAL(15,4) DEFAULT 0,
                discount_pct DECIMAL(5,2) DEFAULT 0,
                discount_amount DECIMAL(15,4) DEFAULT 0,
                total_amount DECIMAL(15,4) DEFAULT 0,
                total_cost DECIMAL(15,4) DEFAULT 0,
                margin_pct DECIMAL(8,2) DEFAULT 0,
                converted_order_id INTEGER,
                revision INTEGER DEFAULT 1,
                notes TEXT,
                created_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS quotation_items (
                id SERIAL PRIMARY KEY,
                quotation_id INTEGER NOT NULL,
                bom_model_id INTEGER,
                description VARCHAR(500),
                quantity DECIMAL(10,4) DEFAULT 1,
                unit_cost DECIMAL(15,4) DEFAULT 0,
                selling_price DECIMAL(15,4) DEFAULT 0,
                line_total DECIMAL(15,4) DEFAULT 0,
                line_cost DECIMAL(15,4) DEFAULT 0,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Delivery Notes
        await pool.query(`
            CREATE TABLE IF NOT EXISTS delivery_notes (
                id SERIAL PRIMARY KEY,
                delivery_number VARCHAR(100) UNIQUE,
                order_id INTEGER,
                customer_name VARCHAR(255),
                delivery_date DATE DEFAULT CURRENT_DATE,
                status VARCHAR(50) DEFAULT 'PENDING',
                driver_name VARCHAR(255),
                vehicle_info VARCHAR(255),
                delivery_address TEXT,
                contact_phone VARCHAR(100),
                total_items INTEGER DEFAULT 0,
                notes TEXT,
                delivered_at TIMESTAMP,
                created_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Maintenance Work Orders
        await pool.query(`
            CREATE TABLE IF NOT EXISTS maintenance_orders (
                id SERIAL PRIMARY KEY,
                mo_number VARCHAR(100) UNIQUE,
                machine_id INTEGER,
                maintenance_type VARCHAR(50) DEFAULT 'PREVENTIVE',
                priority VARCHAR(50) DEFAULT 'medium',
                status VARCHAR(50) DEFAULT 'PLANNED',
                description TEXT,
                assigned_to VARCHAR(255),
                scheduled_date DATE,
                completed_date DATE,
                downtime_minutes INTEGER DEFAULT 0,
                cost DECIMAL(15,4) DEFAULT 0,
                parts_used TEXT,
                notes TEXT,
                created_by INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Warranty Claims
        await pool.query(`
            CREATE TABLE IF NOT EXISTS warranty_claims (
                id SERIAL PRIMARY KEY,
                claim_number VARCHAR(100) UNIQUE,
                order_id INTEGER,
                customer_name VARCHAR(255),
                product_name VARCHAR(255),
                issue_type VARCHAR(100),
                description TEXT,
                priority VARCHAR(50) DEFAULT 'medium',
                status VARCHAR(50) DEFAULT 'OPEN',
                resolution VARCHAR(50),
                resolution_notes TEXT,
                cost DECIMAL(15,4) DEFAULT 0,
                received_date DATE DEFAULT CURRENT_DATE,
                resolved_date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Material Requisition System
        await pool.query(`
            CREATE TABLE IF NOT EXISTS material_requisitions(
            id SERIAL PRIMARY KEY,
            requisition_no VARCHAR(100) UNIQUE,
            requested_by INTEGER,
            department VARCHAR(255),
            status VARCHAR(50) DEFAULT 'DRAFT',
            work_order_id INTEGER,
            notes TEXT,
            approved_by INTEGER,
            approved_at TIMESTAMP,
            issued_by INTEGER,
            issued_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
            `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS material_requisition_items(
                id SERIAL PRIMARY KEY,
                requisition_id INTEGER NOT NULL,
                material_id INTEGER NOT NULL,
                sales_order_id INTEGER,
                sales_invoice_id INTEGER,
                work_order_id INTEGER,
                bom_model_id INTEGER,
                requested_qty DECIMAL(15, 4) DEFAULT 0,
                approved_qty DECIMAL(15, 4) DEFAULT 0,
                issued_qty DECIMAL(15, 4) DEFAULT 0,
                unit VARCHAR(50),
                unit_cost_at_issue DECIMAL(15, 4) DEFAULT 0,
                bom_estimated_cost DECIMAL(15, 4) DEFAULT 0,
                line_cost DECIMAL(15, 4) DEFAULT 0,
                notes TEXT,
                status VARCHAR(50) DEFAULT 'PENDING',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            `);

        // Actual cost tracking on sales invoices for variance analysis
        try { await pool.query(`ALTER TABLE sales_invoices ADD COLUMN actual_material_cost DECIMAL(15, 4) DEFAULT 0`); } catch (e) { }
        try { await pool.query(`ALTER TABLE sales_invoices ADD COLUMN cost_variance DECIMAL(15, 4) DEFAULT 0`); } catch (e) { }
        try { await pool.query(`ALTER TABLE sales_invoices ADD COLUMN variance_pct DECIMAL(8, 2) DEFAULT 0`); } catch (e) { }

        // Configurable default account codes for auto-JE
        await pool.query(`
            CREATE TABLE IF NOT EXISTS accounting_default_accounts (
                id SERIAL PRIMARY KEY,
                account_key VARCHAR(100) UNIQUE NOT NULL,
                account_code VARCHAR(50) NOT NULL,
                description VARCHAR(255),
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Seed default accounts if empty
        const acctCheck = await pool.query(`SELECT COUNT(*) as cnt FROM accounting_default_accounts`);
        if (!acctCheck.rows[0].cnt || Number(acctCheck.rows[0].cnt) === 0) {
            const defaults = [
                // Asset accounts
                ['CASH_BANK', '1000', 'Cash & Bank'],
                ['ACCOUNTS_RECEIVABLE', '1200', 'Accounts Receivable'],
                ['INVENTORY_RAW_MATERIALS', '1300', 'Raw Materials Inventory'],
                ['INVENTORY_FINISHED_GOODS', '1310', 'Finished Goods Inventory'],
                ['INVENTORY_TOOLS', '1320', 'Consumable Tools Inventory'],
                ['INVENTORY_MAINTENANCE', '1330', 'Maintenance Supplies Inventory'],
                ['GR_IR_CLEARING', '1350', 'Goods Receipt / Invoice Clearing'],
                ['WIP', '1400', 'Work in Progress'],
                // Liabilities
                ['ACCOUNTS_PAYABLE', '2001', 'Accounts Payable'],
                ['SALARY_PAYABLE', '2100', 'Salaries Payable'],
                ['TAX_WITHHELD', '2110', 'Tax Withheld'],
                ['SOCIAL_INSURANCE_PAYABLE', '2200', 'Social Insurance Payable'],
                // Equity
                ['RETAINED_EARNINGS', '3100', 'Retained Earnings'],
                // Revenue
                ['REVENUE', '4001', 'Sales Revenue'],
                // COGS
                ['COGS', '5001', 'Cost of Goods Sold'],
                ['INVENTORY_ADJUSTMENT', '5500', 'Inventory Adjustment'],
                // Expenses
                ['SALARY_EXPENSE', '6100', 'Salary Expense'],
                ['SOCIAL_INSURANCE_EXPENSE', '6110', 'Social Insurance Expense'],
                ['DIRECT_LABOR_EXPENSE', '6200', 'Direct Labor Expense'],
                ['MANUFACTURING_OVERHEAD', '6300', 'Manufacturing Overhead'],
                ['CONSUMABLE_TOOLS_EXPENSE', '6310', 'Consumable Tools Expense'],
                ['MAINTENANCE_EXPENSE', '6400', 'Machine Maintenance Expense'],
            ];
            for (const [key, code, desc] of defaults) {
                try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ($1, $2, $3)`, [key, code, desc]); } catch (e) { }
            }
        }

        // BOM Operations (non-material costs: labor, machine, overhead)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS bom_operations (
                id SERIAL PRIMARY KEY,
                bom_model_id INTEGER NOT NULL,
                operation_name VARCHAR(255) NOT NULL,
                cost_type VARCHAR(50) DEFAULT 'LABOR',
                cost_per_unit DECIMAL(15,4) DEFAULT 0,
                time_minutes DECIMAL(10,2) DEFAULT 0,
                rate_per_hour DECIMAL(15,4) DEFAULT 0,
                machine_name VARCHAR(255),
                account_code VARCHAR(50),
                notes TEXT,
                sort_order INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Add operation cost accounts
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('LABOR_EXPENSE', '6200', 'Direct Labor Expense')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('MANUFACTURING_OVERHEAD', '6300', 'Manufacturing Overhead')`); } catch (e) { }

        // Cost Centers
        await pool.query(`
            CREATE TABLE IF NOT EXISTS cost_centers (
                id SERIAL PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                name VARCHAR(255) NOT NULL,
                type VARCHAR(50) DEFAULT 'PRODUCTION',
                parent_id INTEGER,
                description TEXT,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Machines (linked to cost centers)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS machines (
                id SERIAL PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                name VARCHAR(255) NOT NULL,
                cost_center_id INTEGER REFERENCES cost_centers(id),
                machine_type VARCHAR(100),
                hourly_rate DECIMAL(15,4) DEFAULT 0,
                description TEXT,
                location VARCHAR(255),
                status VARCHAR(50) DEFAULT 'ACTIVE',
                purchase_date TIMESTAMP,
                purchase_cost DECIMAL(15,4) DEFAULT 0,
                depreciation_rate DECIMAL(8,4) DEFAULT 0,
                maintenance_schedule TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Add cost_center_id to JEs, requisitions, and inventory_movements
        try { await pool.query(`ALTER TABLE accounting_journal_entries ADD COLUMN cost_center_id INTEGER`); } catch (e) { }
        try { await pool.query(`ALTER TABLE material_requisitions ADD COLUMN cost_center_id INTEGER`); } catch (e) { }
        try { await pool.query(`ALTER TABLE material_requisition_items ADD COLUMN cost_center_id INTEGER`); } catch (e) { }
        try { await pool.query(`ALTER TABLE inventory_movements ADD COLUMN cost_center_id INTEGER`); } catch (e) { }
        try { await pool.query(`ALTER TABLE bom_operations ADD COLUMN machine_id INTEGER`); } catch (e) { }
        try { await pool.query(`ALTER TABLE bom_operations ADD COLUMN cost_center_id INTEGER`); } catch (e) { }
        try { await pool.query(`ALTER TABLE bom_operations ADD COLUMN accounting_hint TEXT`); } catch (e) { }

        // Material category for separating production vs consumable tools vs maintenance
        try { await pool.query(`ALTER TABLE materials ADD COLUMN material_category VARCHAR(50) DEFAULT 'PRODUCTION'`); } catch (e) { }

        // Additional default accounts for consumables and maintenance
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('CONSUMABLE_TOOLS', '6310', 'Consumable Tools Expense')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('MACHINE_MAINTENANCE', '6400', 'Machine Maintenance Expense')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('CONSUMABLE_TOOLS_INV', '1320', 'Consumable Tools Inventory')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('MAINTENANCE_SUPPLIES_INV', '1330', 'Maintenance Supplies Inventory')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('LUBRICANT', '6320', 'Lubricants & Oils Expense')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('LUBRICANT_INV', '1340', 'Lubricants & Oils Inventory')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('CLEANING', '6330', 'Cleaning Supplies Expense')`); } catch (e) { }
        try { await pool.query(`INSERT INTO accounting_default_accounts (account_key, account_code, description) VALUES ('CLEANING_INV', '1350', 'Cleaning Supplies Inventory')`); } catch (e) { }

        // MRP tables
        await pool.query(`
            CREATE TABLE IF NOT EXISTS lead_times (
                id SERIAL PRIMARY KEY,
                material_id INTEGER NOT NULL REFERENCES materials(id),
                supplier_id INTEGER,
                days INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS supplier_price_breaks (
                id SERIAL PRIMARY KEY,
                supplier_id INTEGER NOT NULL,
                material_id INTEGER NOT NULL,
                min_qty DECIMAL(10,4) NOT NULL,
                price DECIMAL(15,4) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS mrp_recommendations (
                id SERIAL PRIMARY KEY,
                type VARCHAR(50) NOT NULL,
                material_id INTEGER NOT NULL REFERENCES materials(id),
                qty DECIMAL(10,4) NOT NULL,
                due_date TIMESTAMP,
                source_order_id INTEGER,
                status VARCHAR(50) DEFAULT 'DRAFT',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS purchase_requests (
                id SERIAL PRIMARY KEY,
                pr_no VARCHAR(100) UNIQUE,
                requester_id INTEGER REFERENCES users(id),
                department VARCHAR(100),
                status VARCHAR(50) DEFAULT 'DRAFT',
                notes TEXT,
                approved_by INTEGER REFERENCES users(id),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS purchase_request_items (
                id SERIAL PRIMARY KEY,
                purchase_request_id INTEGER REFERENCES purchase_requests(id) ON DELETE CASCADE,
                material_id INTEGER REFERENCES materials(id),
                requested_qty DECIMAL(10,4) DEFAULT 0,
                unit VARCHAR(50),
                target_date TIMESTAMP,
                supplier_id INTEGER,
                remarks TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS quality_inspections (
                id SERIAL PRIMARY KEY,
                work_order_id INTEGER REFERENCES work_orders(id),
                cabinet_instance_id INTEGER,
                stage VARCHAR(100) DEFAULT 'Final',
                inspector VARCHAR(200),
                checklist_json TEXT,
                overall_status VARCHAR(50) DEFAULT 'PASS',
                pass_rate DECIMAL(5,2) DEFAULT 100,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS qc_defects (
                id SERIAL PRIMARY KEY,
                inspection_id INTEGER REFERENCES quality_inspections(id),
                work_order_id INTEGER REFERENCES work_orders(id),
                defect_type VARCHAR(200) NOT NULL,
                severity VARCHAR(50) DEFAULT 'MINOR',
                description TEXT,
                location VARCHAR(200),
                reported_by VARCHAR(200),
                resolution VARCHAR(50) DEFAULT 'OPEN',
                resolution_notes TEXT,
                resolved_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS warranty_claims (
                id SERIAL PRIMARY KEY,
                claim_number VARCHAR(100) UNIQUE,
                order_id INTEGER REFERENCES orders(id),
                customer_name VARCHAR(200),
                product_name VARCHAR(200),
                issue_type VARCHAR(100),
                description TEXT,
                priority VARCHAR(50) DEFAULT 'medium',
                status VARCHAR(50) DEFAULT 'OPEN',
                resolution VARCHAR(50),
                resolution_notes TEXT,
                cost DECIMAL(12,2) DEFAULT 0,
                received_date DATE,
                resolved_date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        // Ensure quality_inspections has all required columns (may have been created with older schema)
        const qiCols = [
            ['work_order_id', 'INTEGER REFERENCES work_orders(id)'],
            ['cabinet_instance_id', 'INTEGER'],
            ['stage', "VARCHAR(100) DEFAULT 'Final'"],
            ['inspector', 'VARCHAR(200)'],
            ['checklist_json', 'TEXT'],
            ['overall_status', "VARCHAR(50) DEFAULT 'PASS'"],
            ['pass_rate', 'DECIMAL(5,2) DEFAULT 100'],
            ['notes', 'TEXT'],
            ['created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
            ['updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP']
        ];
        for (const [col, def] of qiCols) {
            await pool.query(`ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS ${col} ${def}`).catch(() => { });
        }

        // Ensure qc_defects has all required columns
        const qdCols = [
            ['inspection_id', 'INTEGER REFERENCES quality_inspections(id)'],
            ['work_order_id', 'INTEGER REFERENCES work_orders(id)'],
            ['defect_type', "VARCHAR(200) NOT NULL DEFAULT ''"],
            ['severity', "VARCHAR(50) DEFAULT 'MINOR'"],
            ['description', 'TEXT'],
            ['location', 'VARCHAR(200)'],
            ['reported_by', 'VARCHAR(200)'],
            ['resolution', "VARCHAR(50) DEFAULT 'OPEN'"],
            ['resolution_notes', 'TEXT'],
            ['resolved_at', 'TIMESTAMP'],
            ['created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
            ['updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP']
        ];
        for (const [col, def] of qdCols) {
            await pool.query(`ALTER TABLE qc_defects ADD COLUMN IF NOT EXISTS ${col} ${def}`).catch(() => { });
        }

        // Ensure warranty_claims has all required columns
        const wcCols = [
            ['claim_number', 'VARCHAR(100) UNIQUE'],
            ['order_id', 'INTEGER'],
            ['customer_name', 'VARCHAR(200)'],
            ['product_name', 'VARCHAR(200)'],
            ['issue_type', 'VARCHAR(100)'],
            ['description', 'TEXT'],
            ['priority', "VARCHAR(50) DEFAULT 'medium'"],
            ['status', "VARCHAR(50) DEFAULT 'OPEN'"],
            ['resolution', 'VARCHAR(50)'],
            ['resolution_notes', 'TEXT'],
            ['cost', 'DECIMAL(12,2) DEFAULT 0'],
            ['received_date', 'DATE'],
            ['resolved_date', 'DATE'],
            ['created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
            ['updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP']
        ];
        for (const [col, def] of wcCols) {
            await pool.query(`ALTER TABLE warranty_claims ADD COLUMN IF NOT EXISTS ${col} ${def}`).catch(() => { });
        }
        logger.info('Database initialized successfully');
        return true;
    } catch (error) {
        logger.error('Database initialization error:', error);
        throw error;
    }
}

/**
 * Run database migrations (placeholder for future use)
 */
async function runMigrations() {
    logger.info('Running pending database migrations...');
    // Future: implement migration system
    logger.info('No pending migrations to run');
}

module.exports = {
    getDatabase,
    initializeDatabase,
    runMigrations,
    getPostgresPool
};
