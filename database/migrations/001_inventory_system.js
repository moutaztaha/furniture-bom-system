/**
 * Database Migration: Inventory System
 * Adds inventory tracking, supplier management, and reorder point functionality
 */

const sqlite3 = require('sqlite3').verbose();
const logger = require('../../utils/logger');

/**
 * Migration: Add inventory system tables
 */
async function up(db) {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            // Suppliers table - manage supplier information
            db.run(`
                CREATE TABLE IF NOT EXISTS suppliers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    contact_person TEXT,
                    email TEXT,
                    phone TEXT,
                    address TEXT,
                    website TEXT,
                    payment_terms TEXT DEFAULT 'Net 30',
                    lead_time_days INTEGER DEFAULT 7,
                    minimum_order_amount REAL DEFAULT 0,
                    discount_percentage REAL DEFAULT 0,
                    rating INTEGER DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
                    notes TEXT,
                    is_active BOOLEAN DEFAULT 1,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `, (err) => {
                if (err) {
                    console.error('Error creating suppliers table:', err);
                    reject(err);
                    return;
                }
            });

            // Material suppliers - link materials to suppliers with pricing
            db.run(`
                CREATE TABLE IF NOT EXISTS material_suppliers (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    material_id INTEGER NOT NULL,
                    supplier_id INTEGER NOT NULL,
                    supplier_part_number TEXT,
                    cost REAL NOT NULL,
                    minimum_order_quantity REAL DEFAULT 1,
                    lead_time_days INTEGER DEFAULT 7,
                    is_preferred BOOLEAN DEFAULT 0,
                    last_order_date DATETIME,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE,
                    FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE CASCADE,
                    UNIQUE(material_id, supplier_id)
                )
            `, (err) => {
                if (err) {
                    console.error('Error creating material_suppliers table:', err);
                    reject(err);
                    return;
                }
            });

            // Inventory table - track current stock levels
            db.run(`
                CREATE TABLE IF NOT EXISTS inventory (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    material_id INTEGER NOT NULL UNIQUE,
                    current_stock REAL DEFAULT 0,
                    reserved_stock REAL DEFAULT 0,
                    available_stock REAL GENERATED ALWAYS AS (current_stock - reserved_stock) STORED,
                    minimum_stock REAL DEFAULT 0,
                    maximum_stock REAL DEFAULT 1000,
                    reorder_point REAL DEFAULT 10,
                    reorder_quantity REAL DEFAULT 50,
                    last_counted_date DATETIME,
                    last_movement_date DATETIME,
                    location TEXT DEFAULT 'Main Warehouse',
                    bin_location TEXT,
                    unit_cost REAL DEFAULT 0,
                    total_value REAL GENERATED ALWAYS AS (current_stock * unit_cost) STORED,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE
                )
            `, (err) => {
                if (err) {
                    console.error('Error creating inventory table:', err);
                    reject(err);
                    return;
                }
            });

            // Inventory movements - track all stock movements
            db.run(`
                CREATE TABLE IF NOT EXISTS inventory_movements (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    material_id INTEGER NOT NULL,
                    movement_type TEXT NOT NULL CHECK (movement_type IN ('IN', 'OUT', 'ADJUSTMENT', 'TRANSFER')),
                    quantity REAL NOT NULL,
                    unit_cost REAL DEFAULT 0,
                    reference_type TEXT, -- 'ORDER', 'PURCHASE', 'ADJUSTMENT', 'TRANSFER'
                    reference_id INTEGER,
                    notes TEXT,
                    location_from TEXT,
                    location_to TEXT,
                    user_id INTEGER,
                    movement_date DATETIME DEFAULT CURRENT_TIMESTAMP,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE
                )
            `, (err) => {
                if (err) {
                    console.error('Error creating inventory_movements table:', err);
                    reject(err);
                    return;
                }
            });

            // Reorder alerts - track items that need reordering
            db.run(`
                CREATE TABLE IF NOT EXISTS reorder_alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    material_id INTEGER NOT NULL,
                    alert_type TEXT NOT NULL CHECK (alert_type IN ('LOW_STOCK', 'OUT_OF_STOCK', 'OVERSTOCK')),
                    current_stock REAL NOT NULL,
                    threshold_value REAL NOT NULL,
                    suggested_order_quantity REAL,
                    preferred_supplier_id INTEGER,
                    status TEXT DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED')),
                    acknowledged_by INTEGER,
                    acknowledged_at DATETIME,
                    resolved_at DATETIME,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (material_id) REFERENCES materials (id) ON DELETE CASCADE,
                    FOREIGN KEY (preferred_supplier_id) REFERENCES suppliers (id) ON DELETE SET NULL
                )
            `, (err) => {
                if (err) {
                    console.error('Error creating reorder_alerts table:', err);
                    reject(err);
                    return;
                }
            });

            // Add new columns to existing purchase_order_items table
            db.run(`ALTER TABLE purchase_order_items ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id)`, (err) => {
                // Ignore error if column already exists
            });

            db.run(`ALTER TABLE purchase_order_items ADD COLUMN received_quantity REAL DEFAULT 0`, (err) => {
                // Ignore error if column already exists
            });

            db.run(`ALTER TABLE purchase_order_items ADD COLUMN status TEXT DEFAULT 'PENDING'`, (err) => {
                // Ignore error if column already exists
            });

            db.run(`ALTER TABLE purchase_order_items ADD COLUMN expected_delivery_date DATETIME`, (err) => {
                // Ignore error if column already exists
            });

            db.run(`ALTER TABLE purchase_order_items ADD COLUMN actual_delivery_date DATETIME`, (err) => {
                // Ignore error if column already exists
            });

            db.run(`ALTER TABLE purchase_order_items ADD COLUMN notes TEXT`, (err) => {
                // Ignore error if column already exists
            });

            db.run(`ALTER TABLE purchase_order_items ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`, (err) => {
                // Ignore error if column already exists
            });

            // Performance indexes for inventory system
            const indexes = [
                "CREATE INDEX IF NOT EXISTS idx_inventory_material ON inventory(material_id)",
                "CREATE INDEX IF NOT EXISTS idx_inventory_reorder ON inventory(reorder_point, current_stock)",
                "CREATE INDEX IF NOT EXISTS idx_inventory_movements_material ON inventory_movements(material_id)",
                "CREATE INDEX IF NOT EXISTS idx_inventory_movements_date ON inventory_movements(movement_date)",
                "CREATE INDEX IF NOT EXISTS idx_inventory_movements_type ON inventory_movements(movement_type)",
                "CREATE INDEX IF NOT EXISTS idx_material_suppliers_material ON material_suppliers(material_id)",
                "CREATE INDEX IF NOT EXISTS idx_material_suppliers_supplier ON material_suppliers(supplier_id)",
                "CREATE INDEX IF NOT EXISTS idx_material_suppliers_preferred ON material_suppliers(is_preferred)",
                "CREATE INDEX IF NOT EXISTS idx_reorder_alerts_material ON reorder_alerts(material_id)",
                "CREATE INDEX IF NOT EXISTS idx_reorder_alerts_status ON reorder_alerts(status)",
                "CREATE INDEX IF NOT EXISTS idx_reorder_alerts_type ON reorder_alerts(alert_type)",
                "CREATE INDEX IF NOT EXISTS idx_po_items_po ON purchase_order_items(purchase_order_id)",
                "CREATE INDEX IF NOT EXISTS idx_po_items_material ON purchase_order_items(material_id)"
            ];

            let indexCount = 0;
            indexes.forEach(indexSQL => {
                db.run(indexSQL, (err) => {
                    if (err) {
                        console.error('Error creating index:', err);
                    } else {
                        indexCount++;
                        if (indexCount === indexes.length) {
                            console.log('Inventory system migration completed successfully');
                            resolve();
                        }
                    }
                });
            });
        });
    });
}

/**
 * Rollback migration
 */
async function down(db) {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            const tables = [
                'purchase_order_items',
                'reorder_alerts',
                'inventory_movements',
                'inventory',
                'material_suppliers',
                'suppliers'
            ];

            let dropCount = 0;
            tables.forEach(table => {
                db.run(`DROP TABLE IF EXISTS ${table}`, (err) => {
                    if (err) {
                        console.error(`Error dropping table ${table}:`, err);
                        reject(err);
                        return;
                    }
                    dropCount++;
                    if (dropCount === tables.length) {
                        console.log('Inventory system migration rolled back successfully');
                        resolve();
                    }
                });
            });
        });
    });
}

module.exports = { up, down };
