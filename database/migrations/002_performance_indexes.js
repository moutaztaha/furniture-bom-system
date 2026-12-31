/**
 * Migration: 002_performance_indexes.js
 * Description: Add performance indexes for better query optimization
 * Created: 2025-01-13
 */

const sqlite3 = require('sqlite3').verbose();

const up = (db) => {
    return new Promise((resolve, reject) => {
        console.log('Running migration: 002_performance_indexes.js (UP)');
        
        const queries = [
            // Materials table indexes
            `CREATE INDEX IF NOT EXISTS idx_materials_category_subcategory 
             ON materials(category_id, subcategory_id)`,
            
            `CREATE INDEX IF NOT EXISTS idx_materials_cost_range 
             ON materials(current_cost)`,
            
            `CREATE INDEX IF NOT EXISTS idx_materials_name_search 
             ON materials(name COLLATE NOCASE)`,
            
            `CREATE INDEX IF NOT EXISTS idx_materials_description_search 
             ON materials(description COLLATE NOCASE)`,
            
            // BOM related indexes
            `CREATE INDEX IF NOT EXISTS idx_bom_items_material_quantity 
             ON bom_items(material_id, quantity)`,
            
            `CREATE INDEX IF NOT EXISTS idx_bom_models_created_updated 
             ON bom_models(created_at, updated_at)`,
            
            // Orders and purchase orders indexes
            `CREATE INDEX IF NOT EXISTS idx_orders_status_date 
             ON orders(status, order_date)`,
            
            `CREATE INDEX IF NOT EXISTS idx_order_items_order_material 
             ON order_items(order_id, material_id)`,
            
            `CREATE INDEX IF NOT EXISTS idx_purchase_orders_status_date 
             ON purchase_orders(status, order_date)`,
            
            // Inventory system indexes
            `CREATE INDEX IF NOT EXISTS idx_inventory_stock_levels 
             ON inventory(current_stock, minimum_stock, reorder_point)`,
            
            `CREATE INDEX IF NOT EXISTS idx_inventory_movements_date_type 
             ON inventory_movements(movement_date, movement_type)`,
            
            `CREATE INDEX IF NOT EXISTS idx_inventory_movements_material_date 
             ON inventory_movements(material_id, movement_date DESC)`,
            
            // Supplier system indexes
            `CREATE INDEX IF NOT EXISTS idx_material_suppliers_price_date 
             ON material_suppliers(price, last_updated DESC)`,
            
            `CREATE INDEX IF NOT EXISTS idx_suppliers_rating_lead_time 
             ON suppliers(rating DESC, lead_time_days)`,
            
            // Audit and logging indexes
            `CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_action_date 
             ON audit_logs(entity_type, action, timestamp DESC)`,
            
            `CREATE INDEX IF NOT EXISTS idx_audit_logs_user_date 
             ON audit_logs(user_id, timestamp DESC)`,
            
            // Price history indexes
            `CREATE INDEX IF NOT EXISTS idx_material_price_history_date 
             ON material_price_history(material_id, effective_date DESC)`,
            
            // Categories and subcategories indexes
            `CREATE INDEX IF NOT EXISTS idx_categories_name 
             ON categories(name COLLATE NOCASE)`,
            
            `CREATE INDEX IF NOT EXISTS idx_subcategories_category_name 
             ON subcategories(category_id, name COLLATE NOCASE)`,
            
            // Reorder system indexes
            `CREATE INDEX IF NOT EXISTS idx_reorder_rules_auto_enabled 
             ON reorder_rules(auto_reorder, enabled)`,
            
            `CREATE INDEX IF NOT EXISTS idx_reorder_alerts_status_date 
             ON reorder_alerts(status, created_at DESC)`,
            
            // Composite indexes for common queries
            `CREATE INDEX IF NOT EXISTS idx_materials_search_composite 
             ON materials(category_id, current_cost, name COLLATE NOCASE)`,
            
            `CREATE INDEX IF NOT EXISTS idx_inventory_dashboard_composite 
             ON inventory(material_id, current_stock, minimum_stock, location)`,
            
            `CREATE INDEX IF NOT EXISTS idx_orders_analytics_composite 
             ON orders(status, order_date, total_cost)`,
            
            // Full-text search indexes (if supported)
            `CREATE INDEX IF NOT EXISTS idx_materials_fts_name 
             ON materials(name) WHERE name IS NOT NULL`,
            
            `CREATE INDEX IF NOT EXISTS idx_materials_fts_description 
             ON materials(description) WHERE description IS NOT NULL`
        ];
        
        let completed = 0;
        const total = queries.length;
        
        queries.forEach((query, index) => {
            db.run(query, (err) => {
                if (err) {
                    console.error(`Error creating index ${index + 1}:`, err.message);
                    // Continue with other indexes even if one fails
                }
                
                completed++;
                if (completed === total) {
                    console.log(`Performance indexes migration completed: ${total} indexes processed`);
                    resolve();
                }
            });
        });
    });
};

const down = (db) => {
    return new Promise((resolve, reject) => {
        console.log('Running migration: 002_performance_indexes.js (DOWN)');
        
        const dropQueries = [
            'DROP INDEX IF EXISTS idx_materials_category_subcategory',
            'DROP INDEX IF EXISTS idx_materials_cost_range',
            'DROP INDEX IF EXISTS idx_materials_name_search',
            'DROP INDEX IF EXISTS idx_materials_description_search',
            'DROP INDEX IF EXISTS idx_bom_items_material_quantity',
            'DROP INDEX IF EXISTS idx_bom_models_created_updated',
            'DROP INDEX IF EXISTS idx_orders_status_date',
            'DROP INDEX IF EXISTS idx_order_items_order_material',
            'DROP INDEX IF EXISTS idx_purchase_orders_status_date',
            'DROP INDEX IF EXISTS idx_inventory_stock_levels',
            'DROP INDEX IF EXISTS idx_inventory_movements_date_type',
            'DROP INDEX IF EXISTS idx_inventory_movements_material_date',
            'DROP INDEX IF EXISTS idx_material_suppliers_price_date',
            'DROP INDEX IF EXISTS idx_suppliers_rating_lead_time',
            'DROP INDEX IF EXISTS idx_audit_logs_entity_action_date',
            'DROP INDEX IF EXISTS idx_audit_logs_user_date',
            'DROP INDEX IF EXISTS idx_material_price_history_date',
            'DROP INDEX IF EXISTS idx_categories_name',
            'DROP INDEX IF EXISTS idx_subcategories_category_name',
            'DROP INDEX IF EXISTS idx_reorder_rules_auto_enabled',
            'DROP INDEX IF EXISTS idx_reorder_alerts_status_date',
            'DROP INDEX IF EXISTS idx_materials_search_composite',
            'DROP INDEX IF EXISTS idx_inventory_dashboard_composite',
            'DROP INDEX IF EXISTS idx_orders_analytics_composite',
            'DROP INDEX IF EXISTS idx_materials_fts_name',
            'DROP INDEX IF EXISTS idx_materials_fts_description'
        ];
        
        let completed = 0;
        const total = dropQueries.length;
        
        dropQueries.forEach((query, index) => {
            db.run(query, (err) => {
                if (err) {
                    console.error(`Error dropping index ${index + 1}:`, err.message);
                }
                
                completed++;
                if (completed === total) {
                    console.log(`Performance indexes rollback completed: ${total} indexes dropped`);
                    resolve();
                }
            });
        });
    });
};

module.exports = { up, down };
