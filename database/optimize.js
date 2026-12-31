/**
 * Database optimization and indexing for improved performance
 * Adds comprehensive indexes and query optimization for large datasets
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const logger = require('../utils/logger');
const { getDatabase } = require('./init');

/**
 * Create comprehensive indexes for optimal query performance
 */
async function createOptimizedIndexes() {
    const db = await getDatabase();
    
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            if (process.env.NODE_ENV !== 'production') {
                logger.database('Creating optimized database indexes...');
            }
            
            // Materials table indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_name_lower ON materials(LOWER(name))", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_category ON materials(category_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_subcategory ON materials(subcategory_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_cost ON materials(current_cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_created_at ON materials(created_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_updated_at ON materials(updated_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_description ON materials(description)", logError);
            
            // Composite indexes for common queries
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_category_cost ON materials(category_id, current_cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_materials_name_category ON materials(name, category_id)", logError);
            
            // BOM models table indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_models_name_lower ON bom_models(LOWER(name))", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_models_created_at ON bom_models(created_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_models_updated_at ON bom_models(updated_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_models_description ON bom_models(description)", logError);
            
            // BOM items table indexes (enhanced)
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_items_material ON bom_items(material_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_items_quantity ON bom_items(quantity)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_items_created_at ON bom_items(created_at)", logError);
            
            // Composite indexes for BOM calculations
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_items_model_material ON bom_items(bom_model_id, material_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_bom_items_model_quantity ON bom_items(bom_model_id, quantity)", logError);
            
            // Orders table indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_number ON orders(order_number)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_customer_lower ON orders(LOWER(customer_name))", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_total_cost ON orders(total_cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_updated_at ON orders(updated_at)", logError);
            
            // Composite indexes for order queries
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_status_date ON orders(status, order_date)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_orders_customer_date ON orders(customer_name, order_date)", logError);
            
            // Order items table indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_order_items_bom_model ON order_items(bom_model_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_order_items_quantity ON order_items(quantity)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_order_items_unit_cost ON order_items(unit_cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_order_items_total_cost ON order_items(total_cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_order_items_created_at ON order_items(created_at)", logError);
            
            // Categories and subcategories indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_categories_name_lower ON categories(LOWER(name))", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_categories_created_at ON categories(created_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_subcategories_name_lower ON subcategories(LOWER(name))", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_subcategories_category ON subcategories(category_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_subcategories_created_at ON subcategories(created_at)", logError);
            
            // Material price history indexes (enhanced)
            db.run("CREATE INDEX IF NOT EXISTS idx_price_history_date ON material_price_history(effective_date)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_price_history_cost ON material_price_history(cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_price_history_created_at ON material_price_history(created_at)", logError);
            
            // Purchase orders indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_order ON purchase_orders(order_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_number ON purchase_orders(po_number)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_date ON purchase_orders(generated_date)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_total_cost ON purchase_orders(total_cost)", logError);
            // Added indexes for supplier lookup and status checks
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders(supplier_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier_status ON purchase_orders(supplier_id, status)", logError);
            
            // Purchase order items indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_po_items_material ON purchase_order_items(material_id)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_po_items_quantity_needed ON purchase_order_items(quantity_needed)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_po_items_unit_cost ON purchase_order_items(unit_cost)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_po_items_total_cost ON purchase_order_items(total_cost)", logError);
            // Added composite index to accelerate EXISTS subquery joins
            db.run("CREATE INDEX IF NOT EXISTS idx_po_items_po_material ON purchase_order_items(purchase_order_id, material_id)", logError);
            
            // Reorder rules indexes
            db.run("CREATE INDEX IF NOT EXISTS idx_reorder_rules_created_at ON reorder_rules(created_at)", logError);
            db.run("CREATE INDEX IF NOT EXISTS idx_po_items_po_material ON purchase_order_items(purchase_order_id, material_id)", logError);
            
            if (process.env.NODE_ENV !== 'production') {
                logger.database('Optimized indexes created successfully');
            }
            
            // Analyze tables for query optimization
            analyzeTables(db, () => {
                db.close((err) => {
                    if (err) {
                        logger.error('Error closing database:', err.message);
                        reject(err);
                    } else {
                        if (process.env.NODE_ENV !== 'production') {
                            logger.database('Database optimization completed');
                        }
                        resolve();
                    }
                });
            });
        });
    });
}

/**
 * Analyze tables to update SQLite statistics for better query planning
 */
function analyzeTables(db, callback) {
    if (process.env.NODE_ENV !== 'production') {
        logger.database('Analyzing tables for query optimization...');
    }
    
    const tables = [
        'materials', 'categories', 'subcategories', 'material_price_history',
        'bom_models', 'bom_items', 'orders', 'order_items',
        'purchase_orders', 'purchase_order_items'
    ];
    
    let completed = 0;
    
    tables.forEach(table => {
        db.run(`ANALYZE ${table}`, (err) => {
            if (err) {
                logger.error(`Error analyzing table ${table}:`, err.message);
            } else {
                if (process.env.NODE_ENV !== 'production') {
                    logger.database(`Analyzed table: ${table}`);
                }
            }
            
            completed++;
            if (completed === tables.length) {
                if (process.env.NODE_ENV !== 'production') {
                    logger.database('Table analysis completed');
                }
                callback();
            }
        });
    });
}

/**
 * Get database performance statistics
 */
async function getDatabaseStats() {
    const db = await getDatabase();
    
    return new Promise((resolve, reject) => {
        const stats = {};
        
        db.serialize(() => {
            // Get table row counts
            const tables = [
                'materials', 'categories', 'subcategories', 'material_price_history',
                'bom_models', 'bom_items', 'orders', 'order_items',
                'purchase_orders', 'purchase_order_items'
            ];
            
            let completed = 0;
            
            tables.forEach(table => {
                db.get(`SELECT COUNT(*) as count FROM ${table}`, (err, row) => {
                    if (err) {
                        console.error(`Error counting ${table}:`, err.message);
                        stats[table] = 0;
                    } else {
                        stats[table] = row.count;
                    }
                    
                    completed++;
                    if (completed === tables.length) {
                        // Get database file size
                        db.get("PRAGMA page_count", (err, pageCount) => {
                            if (!err && pageCount) {
                                db.get("PRAGMA page_size", (err, pageSize) => {
                                    if (!err && pageSize) {
                                        stats.database_size_bytes = pageCount.page_count * pageSize.page_size;
                                        stats.database_size_mb = (stats.database_size_bytes / (1024 * 1024)).toFixed(2);
                                    }
                                    
                                    db.close();
                                    resolve(stats);
                                });
                            } else {
                                db.close();
                                resolve(stats);
                            }
                        });
                    }
                });
            });
        });
    });
}

/**
 * Optimize database by running VACUUM and other maintenance operations
 */
async function optimizeDatabase() {
    const db = await getDatabase();
    
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            if (process.env.NODE_ENV !== 'production') {
                logger.database('Running database optimization...');
            }
            
            // Update statistics
            db.run("ANALYZE", (err) => {
                if (err) {
                    logger.error('Error running ANALYZE:', err.message);
                } else {
                    if (process.env.NODE_ENV !== 'production') {
                        logger.database('Database statistics updated');
                    }
                }
            });
            
            // Rebuild database to optimize storage
            db.run("VACUUM", (err) => {
                if (err) {
                    logger.error('Error running VACUUM:', err.message);
                } else {
                    if (process.env.NODE_ENV !== 'production') {
                        logger.database('Database vacuumed successfully');
                    }
                }
            });
            
            // Set optimal pragma settings for performance
            db.run("PRAGMA cache_size = 10000", logError); // 10MB cache
            db.run("PRAGMA temp_store = MEMORY", logError);
            db.run("PRAGMA journal_mode = WAL", logError); // Write-Ahead Logging
            db.run("PRAGMA synchronous = NORMAL", logError);
            db.run("PRAGMA foreign_keys = ON", logError);
            
            if (process.env.NODE_ENV !== 'production') {
                logger.database('Database optimization completed');
            }
            
            db.close((err) => {
                if (err) {
                    logger.error('Error closing database:', err.message);
                    reject(err);
                } else {
                    resolve();
                }
            });
        });
    });
}

/**
 * Log database errors
 */
function logError(err) {
    if (err) {
        logger.error('Database error:', err.message);
    }
}

/**
 * Get query execution plan for debugging slow queries
 */
async function explainQuery(query, params = []) {
    const db = await getDatabase();
    
    return new Promise((resolve, reject) => {
        const explainQuery = `EXPLAIN QUERY PLAN ${query}`;
        
        db.all(explainQuery, params, (err, rows) => {
            if (err) {
                logger.error('Error explaining query:', err.message);
                reject(err);
            } else {
                if (process.env.NODE_ENV !== 'production') {
                    logger.database('Query execution plan:');
                    rows.forEach(row => {
                        logger.database(`${row.id}|${row.parent}|${row.notused}|${row.detail}`);
                    });
                }
                resolve(rows);
            }
            
            db.close();
        });
    });
}

module.exports = {
    createOptimizedIndexes,
    getDatabaseStats,
    optimizeDatabase,
    explainQuery
};