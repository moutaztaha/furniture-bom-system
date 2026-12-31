/**
 * Create Orders Table and Sample Data
 * This script creates the missing orders table and populates it with sample data including bundle orders
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

function createOrdersTable() {
    const db = new sqlite3.Database(DB_PATH);
    
    console.log('Creating orders table and sample data...');
    
    db.serialize(() => {
        // Create orders table
        db.run(`
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_number TEXT UNIQUE,
                customer_name TEXT,
                order_date DATETIME DEFAULT CURRENT_TIMESTAMP,
                status TEXT DEFAULT 'pending',
                notes TEXT,
                total_cost REAL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `, (err) => {
            if (err) {
                console.error('Error creating orders table:', err);
            } else {
                console.log('✓ Orders table created successfully');
            }
        });

        // Insert sample orders
        const sampleOrders = [
            {
                order_number: 'ORD-001',
                customer_name: 'Test Customer',
                order_date: '2025-01-08',
                status: 'pending',
                notes: 'Sample order with BOM models',
                total_cost: 1500.00
            },
            {
                order_number: 'ORD-002',
                customer_name: 'Test Customer',
                order_date: '2025-01-08',
                status: 'processing',
                notes: 'Sample order with product bundles',
                total_cost: 2200.00
            },
            {
                order_number: 'ORD-003',
                customer_name: 'Test Customer',
                order_date: '2025-01-08',
                status: 'pending',
                notes: 'Mixed order with BOMs and bundles',
                total_cost: 3100.00
            },
            {
                order_number: 'ORD-004',
                customer_name: 'Test Customer',
                order_date: '2025-01-08',
                status: 'completed',
                notes: 'Bundle-only order',
                total_cost: 1800.00
            }
        ];

        // Insert orders
        const insertOrder = db.prepare(`
            INSERT OR IGNORE INTO orders (order_number, customer_name, order_date, status, notes, total_cost)
            VALUES (?, ?, ?, ?, ?, ?)
        `);

        sampleOrders.forEach(order => {
            insertOrder.run([
                order.order_number,
                order.customer_name,
                order.order_date,
                order.status,
                order.notes,
                order.total_cost
            ]);
        });

        insertOrder.finalize();

        // Now insert order items (both BOMs and bundles)
        setTimeout(() => {
            insertOrderItems(db);
        }, 100);
    });
}

function insertOrderItems(db) {
    console.log('Creating sample order items...');

    // First, get the order IDs and available BOMs/bundles
    db.all('SELECT id FROM orders ORDER BY id', (err, orders) => {
        if (err) {
            console.error('Error getting orders:', err);
            db.close();
            return;
        }

        db.all('SELECT id FROM bom_models LIMIT 2', (err, boms) => {
            if (err) {
                console.error('Error getting BOMs:', err);
                db.close();
                return;
            }

            db.all('SELECT id FROM product_bundles LIMIT 2', (err, bundles) => {
                if (err) {
                    console.error('Error getting bundles:', err);
                    db.close();
                    return;
                }

                if (orders.length === 0) {
                    console.log('No orders found to add items to');
                    db.close();
                    return;
                }

                const sampleOrderItems = [];

                // Order 1: BOM models only
                if (orders[0] && boms.length > 0) {
                    sampleOrderItems.push({
                        order_id: orders[0].id,
                        item_type: 'bom',
                        bom_model_id: boms[0].id,
                        bundle_id: null,
                        quantity: 2,
                        unit_cost: 500.00,
                        total_cost: 1000.00
                    });
                    if (boms[1]) {
                        sampleOrderItems.push({
                            order_id: orders[0].id,
                            item_type: 'bom',
                            bom_model_id: boms[1].id,
                            bundle_id: null,
                            quantity: 1,
                            unit_cost: 500.00,
                            total_cost: 500.00
                        });
                    }
                }

                // Order 2: Product bundles only
                if (orders[1] && bundles.length > 0) {
                    sampleOrderItems.push({
                        order_id: orders[1].id,
                        item_type: 'bundle',
                        bom_model_id: null,
                        bundle_id: bundles[0].id,
                        quantity: 1,
                        unit_cost: 1200.00,
                        total_cost: 1200.00
                    });
                    if (bundles[1]) {
                        sampleOrderItems.push({
                            order_id: orders[1].id,
                            item_type: 'bundle',
                            bom_model_id: null,
                            bundle_id: bundles[1].id,
                            quantity: 2,
                            unit_cost: 500.00,
                            total_cost: 1000.00
                        });
                    }
                }

                // Order 3: Mixed BOMs and bundles
                if (orders[2] && boms.length > 0 && bundles.length > 0) {
                    sampleOrderItems.push({
                        order_id: orders[2].id,
                        item_type: 'bom',
                        bom_model_id: boms[0].id,
                        bundle_id: null,
                        quantity: 1,
                        unit_cost: 600.00,
                        total_cost: 600.00
                    });
                    sampleOrderItems.push({
                        order_id: orders[2].id,
                        item_type: 'bundle',
                        bom_model_id: null,
                        bundle_id: bundles[0].id,
                        quantity: 2,
                        unit_cost: 1250.00,
                        total_cost: 2500.00
                    });
                }

                // Order 4: Bundle only
                if (orders[3] && bundles.length > 0) {
                    sampleOrderItems.push({
                        order_id: orders[3].id,
                        item_type: 'bundle',
                        bom_model_id: null,
                        bundle_id: bundles[0].id,
                        quantity: 1,
                        unit_cost: 900.00,
                        total_cost: 900.00
                    });
                    if (bundles[1]) {
                        sampleOrderItems.push({
                            order_id: orders[3].id,
                            item_type: 'bundle',
                            bom_model_id: null,
                            bundle_id: bundles[1].id,
                            quantity: 1,
                            unit_cost: 900.00,
                            total_cost: 900.00
                        });
                    }
                }

                // Insert order items
                const insertItem = db.prepare(`
                    INSERT OR IGNORE INTO order_items (order_id, item_type, bom_model_id, bundle_id, quantity, unit_cost, total_cost)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `);

                sampleOrderItems.forEach(item => {
                    insertItem.run([
                        item.order_id,
                        item.item_type,
                        item.bom_model_id,
                        item.bundle_id,
                        item.quantity,
                        item.unit_cost,
                        item.total_cost
                    ]);
                });

                insertItem.finalize();

                console.log(`✓ Created ${sampleOrderItems.length} sample order items`);
                console.log('✓ Database setup complete!');
                
                // Verify the data
                verifyData(db);
            });
        });
    });
}

function verifyData(db) {
    console.log('\n=== VERIFICATION ===');
    
    db.all(`
        SELECT 
            o.id, o.order_number, o.customer_name, o.status,
            COUNT(oi.id) as item_count,
            SUM(CASE WHEN oi.item_type = 'bundle' THEN 1 ELSE 0 END) as bundle_count,
            SUM(CASE WHEN oi.item_type = 'bom' THEN 1 ELSE 0 END) as bom_count
        FROM orders o
        LEFT JOIN order_items oi ON o.id = oi.order_id
        GROUP BY o.id
        ORDER BY o.id
    `, (err, results) => {
        if (err) {
            console.error('Error verifying data:', err);
        } else {
            console.log('Orders created:');
            results.forEach(row => {
                console.log(`  ${row.order_number} - ${row.customer_name} (${row.status})`);
                console.log(`    Items: ${row.item_count} total (${row.bom_count} BOMs, ${row.bundle_count} bundles)`);
            });
        }
        
        db.close();
        console.log('\nDatabase connection closed.');
    });
}

// Run the script
createOrdersTable();