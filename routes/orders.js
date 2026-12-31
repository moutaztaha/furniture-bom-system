/**
 * Orders API Routes
 * Handles customer orders and material requirement calculations
 */

const express = require('express');
const { getDatabase } = require('../database/init');
const { calculatePurchaseQuantity, convertUnits } = require('../utils/unitConversion');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { validateBody } = require('../middleware/validation');

const router = express.Router();

// Helper: compute unit-aware BOM unit cost using explicit conversion factors
// Now includes BOTH material costs AND operations (labor/machine/overhead)
async function computeBomUnitCost(db, bomModelId) {
    return new Promise((resolve, reject) => {
        const sql = `
      SELECT 
        m.current_cost AS material_cost,
        m.purchase_to_stock,
        m.bom_to_stock,
        bi.quantity AS bom_qty
      FROM bom_items bi
      JOIN materials m ON bi.material_id = m.id
      WHERE bi.bom_model_id = ?
    `;
        db.all(sql, [bomModelId], (err, rows) => {
            if (err) return reject(err);
            let materialSum = 0;
            for (const row of rows || []) {
                const materialCost = Number(row.material_cost) || 0;
                const bomQty = Number(row.bom_qty) || 0;
                const purchaseToStock = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
                const bomToStock = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
                const bomUnitCost = purchaseToStock > 0
                    ? (materialCost * bomToStock / purchaseToStock)
                    : materialCost;
                materialSum += bomQty * bomUnitCost;
            }

            // Add operations cost (labor, machine, overhead)
            db.all(`SELECT cost_per_unit, time_minutes, rate_per_hour FROM bom_operations WHERE bom_model_id = ?`, [bomModelId], (opErr, ops) => {
                let opsSum = 0;
                for (const op of ops || []) {
                    const flat = Number(op.cost_per_unit) || 0;
                    if (flat > 0) { opsSum += flat; continue; }
                    const mins = Number(op.time_minutes) || 0;
                    const rate = Number(op.rate_per_hour) || 0;
                    if (mins > 0 && rate > 0) opsSum += (mins / 60) * rate;
                }
                resolve(materialSum + opsSum);
            });
        });
    });
}

/**
 * Generate unique order number
 */
function generateOrderNumber() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const ms = String(now.getMilliseconds()).padStart(3, '0');
    const rand = Math.random().toString(16).substr(2, 4).toUpperCase();
    return `ORD-${year}${month}${day}-${hh}${mm}${ss}${ms}-${rand}`;
}

/**
 * GET /api/orders
 * Retrieve all orders with summary information
 */
router.get('/', async (req, res) => {
    const db = await getDatabase();

    const query = `SELECT o.* FROM orders o ORDER BY o.order_date DESC`;

    db.all(query, [], async (err, orders) => {
        if (err) {
            console.error('Error fetching orders:', err);
            res.status(500).json({ error: 'Failed to fetch orders' });
            db.close();
            return;
        }
        try {
            const recomputed = [];
            for (const o of orders || []) {
                const items = await new Promise((resolve, reject) => {
                    db.all('SELECT * FROM order_items WHERE order_id = ?', [o.id], (e, rows) => e ? reject(e) : resolve(rows));
                });
                let total = 0;
                for (const item of items || []) {
                    const qty = Number(item.quantity) || 0;
                    if (item.item_type === 'bom' && item.bom_model_id) {
                        const unitCost = await computeBomUnitCost(db, item.bom_model_id);
                        total += unitCost * qty;
                    } else {
                        total += Number(item.total_cost) || 0;
                    }
                }
                recomputed.push({
                    ...o,
                    items_count: (items || []).length,
                    total_cost: total
                });
            }
            res.json(recomputed);
        } catch (calcErr) {
            console.error('Error recomputing orders list totals:', calcErr);
            res.json(orders);
        }
        db.close();
    });
});

/**
 * GET /api/orders/:id/items
 * Retrieve all items for a specific order (both BOMs and bundles)
 */
router.get('/:id/items', async (req, res) => {
    const orderId = req.params.id;
    const db = await getDatabase();

    const query = `
        SELECT 
            oi.*,
            CASE 
                WHEN oi.item_type = 'bom' THEN bm.name
                WHEN oi.item_type = 'bundle' THEN pb.name
                ELSE 'Unknown'
            END as item_name,
            CASE 
                WHEN oi.item_type = 'bom' THEN bm.description
                WHEN oi.item_type = 'bundle' THEN pb.description
                ELSE 'Unknown item type'
            END as item_description,
            oi.item_type
        FROM order_items oi
        LEFT JOIN bom_models bm ON oi.bom_model_id = bm.id AND oi.item_type = 'bom'
        LEFT JOIN product_bundles pb ON oi.bundle_id = pb.id AND oi.item_type = 'bundle'
        WHERE oi.order_id = ?
        ORDER BY oi.id
    `;

    db.all(query, [orderId], async (err, items) => {
        if (err) {
            console.error('Error fetching order items:', err);
            res.status(500).json({ error: 'Failed to fetch order items' });
            db.close();
            return;
        }
        try {
            const recalculated = await Promise.all((items || []).map(async (item) => {
                if (item.item_type === 'bom' && item.bom_model_id) {
                    try {
                        const unitCost = await computeBomUnitCost(db, item.bom_model_id);
                        item.unit_cost = unitCost;
                        item.total_cost = unitCost * (Number(item.quantity) || 0);
                    } catch (e) {
                        // Keep original if recalculation fails
                    }
                }
                return item;
            }));
            res.json(recalculated);
        } catch (e) {
            console.error('Error recalculating BOM item cost:', e);
            res.json(items);
        }
        db.close();
    });
});

/**
 * GET /api/orders/:id/cost
 * Calculate total cost for a specific order
 */
router.get('/:id/cost', async (req, res) => {
    const orderId = req.params.id;
    const db = await getDatabase();

    const query = `SELECT * FROM order_items WHERE order_id = ?`;
    db.all(query, [orderId], async (err, items) => {
        if (err) {
            console.error('Error calculating order cost:', err);
            res.status(500).json({ error: 'Failed to calculate order cost' });
            db.close();
            return;
        }
        try {
            let total = 0;
            for (const item of items || []) {
                const qty = Number(item.quantity) || 0;
                if (item.item_type === 'bom' && item.bom_model_id) {
                    const unitCost = await computeBomUnitCost(db, item.bom_model_id);
                    total += unitCost * qty;
                } else {
                    total += Number(item.total_cost) || 0;
                }
            }
            res.json({
                order_id: Number(orderId),
                item_count: (items || []).length,
                total_cost: total
            });
        } catch (calcErr) {
            console.error('Error recomputing order total:', calcErr);
            res.status(500).json({ error: 'Failed to recompute order total' });
        }
        db.close();
    });
});

/**
 * GET /api/orders/:id
 * Retrieve a specific order with all its items
 */
router.get('/:id', async (req, res) => {
    const orderId = req.params.id;
    const db = await getDatabase();

    db.serialize(() => {
        // Get order info
        db.get('SELECT * FROM orders WHERE id = ?', [orderId], (err, order) => {
            if (err) {
                console.error('Error fetching order:', err);
                res.status(500).json({ error: 'Failed to fetch order' });
                db.close();
                return;
            }

            if (!order) {
                res.status(404).json({ error: 'Order not found' });
                db.close();
                return;
            }

            // Get order items with BOM details
            const itemsQuery = `
                SELECT 
                    oi.*,
                    bm.name as bom_name,
                    bm.description as bom_description
                FROM order_items oi
                JOIN bom_models bm ON oi.bom_model_id = bm.id
                WHERE oi.order_id = ?
                ORDER BY bm.name ASC
            `;

            db.all(itemsQuery, [orderId], (err, items) => {
                if (err) {
                    console.error('Error fetching order items:', err);
                    res.status(500).json({ error: 'Failed to fetch order items' });
                    db.close();
                    return;
                }

                res.json({
                    ...order,
                    items,
                    item_count: items.length
                });
                db.close();
            });
        });
    });
});

/**
 * POST /api/orders
 * Create a new order
 */
router.post('/', authenticateToken, checkPermission('orders', 'create'), auditMiddleware('orders', 'create'), validateBody({
    customer_name: { required: true, type: 'string', minLength: 1 }
}), async (req, res) => {
    const { customer_name, notes, items, status, order_date } = req.body;

    if (!customer_name) {
        return res.status(400).json({ error: 'Customer name is required' });
    }

    // Items are optional during initial order creation
    // They can be added later via the /api/orders/:id/items endpoint

    const db = await getDatabase();
    const orderNumber = generateOrderNumber();

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');

        // Create order
        const insertOrder = `
            INSERT INTO orders (order_number, customer_name, notes, status, order_date)
            VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
        `;

        db.run(insertOrder, [orderNumber, customer_name, notes || '', status || 'pending', order_date || null], function (err) {
            if (err) {
                console.error('[POST /orders] Error creating order:', err);
                db.run('ROLLBACK');
                res.status(500).json({ error: 'Failed to create order', details: err.message, code: err.code || null });
                db.close();
                return;
            }

            const orderId = this.lastID;

            // If no items provided, just create the order and return
            if (!items || !Array.isArray(items) || items.length === 0) {
                db.run('COMMIT');
                res.status(201).json({
                    id: orderId,
                    order_number: orderNumber,
                    customer_name,
                    notes: notes || '',
                    status: 'pending',
                    total_cost: 0,
                    item_count: 0
                });
                db.close();
                return;
            }

            let totalOrderCost = 0;
            let itemsProcessed = 0;
            let hasError = false;

            // Process each order item
            items.forEach(item => {
                if (hasError) return;

                const { bom_model_id, quantity } = item;

                if (!bom_model_id || !quantity || quantity <= 0) {
                    hasError = true;
                    db.run('ROLLBACK');
                    res.status(400).json({ error: 'Invalid item: BOM model ID and positive quantity required' });
                    db.close();
                    return;
                }

                // Calculate BOM cost
                const bomCostQuery = `
                    SELECT COALESCE(SUM(bi.quantity * m.current_cost), 0) as bom_cost
                    FROM bom_items bi
                    JOIN materials m ON bi.material_id = m.id
                    WHERE bi.bom_model_id = ?
                `;

                db.get(bomCostQuery, [bom_model_id], (err, result) => {
                    if (err || hasError) {
                        if (!hasError) {
                            hasError = true;
                            console.error('[POST /orders] Error calculating BOM cost:', err);
                            db.run('ROLLBACK');
                            res.status(500).json({ error: 'Failed to calculate BOM cost', details: err && err.message, code: err && err.code || null });
                            db.close();
                        }
                        return;
                    }

                    const unitCost = result.bom_cost || 0;
                    const itemTotalCost = unitCost * quantity;
                    totalOrderCost += itemTotalCost;

                    // Insert order item
                    const insertItem = `
                        INSERT INTO order_items (order_id, bom_model_id, quantity, unit_cost, total_cost)
                        VALUES (?, ?, ?, ?, ?)
                    `;

                    db.run(insertItem, [orderId, bom_model_id, quantity, unitCost, itemTotalCost], (err) => {
                        if (err || hasError) {
                            if (!hasError) {
                                hasError = true;
                                console.error('[POST /orders] Error inserting order item:', err);
                                db.run('ROLLBACK');
                                res.status(500).json({ error: 'Failed to create order item', details: err && err.message, code: err && err.code || null });
                                db.close();
                            }
                            return;
                        }

                        itemsProcessed++;

                        // If all items processed, update order total and commit
                        if (itemsProcessed === items.length) {
                            const updateTotal = `
                                UPDATE orders SET total_cost = ? WHERE id = ?
                            `;

                            db.run(updateTotal, [totalOrderCost, orderId], (err) => {
                                if (err) {
                                    console.error('[POST /orders] Error updating order total:', err);
                                    db.run('ROLLBACK');
                                    res.status(500).json({ error: 'Failed to update order total', details: err.message, code: err.code || null });
                                    db.close();
                                    return;
                                }

                                db.run('COMMIT');

                                // Return created order
                                db.get('SELECT * FROM orders WHERE id = ?', [orderId], (err, order) => {
                                    if (err) {
                                        console.error('[POST /orders] Error fetching created order:', err);
                                        res.status(500).json({ error: 'Order created but failed to fetch', details: err.message, code: err.code || null });
                                    } else {
                                        res.status(201).json(order);
                                    }
                                    db.close();
                                });
                            });
                        }
                    });
                });
            });
        });
    });
});

/**
 * PUT /api/orders/:id
 * Update an existing order
 */
router.put('/:id', authenticateToken, checkPermission('orders', 'update'), auditMiddleware('orders', 'update'), async (req, res) => {
    const orderId = req.params.id;
    const { customer_name, notes, status } = req.body;

    if (!customer_name) {
        return res.status(400).json({ error: 'Customer name is required' });
    }

    const db = await getDatabase();

    const updateQuery = `
        UPDATE orders 
        SET customer_name = ?, notes = ?, status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;

    db.run(updateQuery, [customer_name, notes || '', status || 'pending', orderId], function (err) {
        if (err) {
            console.error('Error updating order:', err);
            res.status(500).json({ error: 'Failed to update order' });
            db.close();
            return;
        }

        if (this.changes === 0) {
            res.status(404).json({ error: 'Order not found' });
            db.close();
            return;
        }

        // Return updated order
        db.get('SELECT * FROM orders WHERE id = ?', [orderId], (err, row) => {
            if (err) {
                console.error('Error fetching updated order:', err);
                res.status(500).json({ error: 'Order updated but failed to fetch' });
            } else {
                res.json(row);
            }
            db.close();
        });
    });
});

/**
 * DELETE /api/orders/:id
 * Delete an order and all its items
 */
router.delete('/:id', authenticateToken, checkPermission('orders', 'delete'), auditMiddleware('orders', 'delete'), async (req, res) => {
    const orderId = req.params.id;
    const db = await getDatabase();

    // Keep it simple: rely on FK constraints (CASCADE/SET NULL) and delete the order
    db.serialize(() => {
        // Ensure FK enforcement for this connection
        db.run('PRAGMA foreign_keys = ON');

        // Verify order exists first
        db.get('SELECT id FROM orders WHERE id = ?', [orderId], (getErr, row) => {
            if (getErr) {
                console.error('[DELETE /orders] Verify existence failed:', getErr);
                res.status(500).json({ error: 'Failed to verify order', details: getErr.message, code: getErr.code || null });
                db.close();
                return;
            }
            if (!row) {
                res.status(404).json({ error: 'Order not found' });
                db.close();
                return;
            }

            const proceedDelete = () => {
                // Foreign keys are enforced in getDatabase() via PRAGMA foreign_keys=ON
                db.run('DELETE FROM orders WHERE id = ?', [orderId], function (delErr) {
                    if (delErr) {
                        // If FK constraint failed, attempt explicit cleanup then retry once
                        const msg = delErr && delErr.message || '';
                        const isFKFail = msg.includes('FOREIGN KEY constraint failed');
                        if (isFKFail) {
                            console.warn('[DELETE /orders] FK failed, running explicit cleanup before retry');
                            db.run('DELETE FROM order_items WHERE order_id = ?', [orderId], (oiErr) => {
                                if (oiErr) {
                                    console.error('[DELETE /orders] Cleanup order_items failed:', oiErr);
                                    res.status(500).json({ error: 'Failed to delete order (order_items cleanup)', details: oiErr.message, code: oiErr.code || null });
                                    db.close();
                                    return;
                                }
                                db.run('UPDATE purchase_orders SET order_id = NULL WHERE order_id = ?', [orderId], (poErr) => {
                                    if (poErr) {
                                        console.error('[DELETE /orders] Cleanup purchase_orders detach failed:', poErr);
                                        res.status(500).json({ error: 'Failed to delete order (purchase_orders detach)', details: poErr.message, code: poErr.code || null });
                                        db.close();
                                        return;
                                    }
                                    // Retry delete
                                    db.run('DELETE FROM orders WHERE id = ?', [orderId], function (retryErr) {
                                        if (retryErr) {
                                            console.error('[DELETE /orders] Retry delete failed:', retryErr);
                                            res.status(500).json({ error: 'Failed to delete order after cleanup', details: retryErr.message, code: retryErr.code || null });
                                            db.close();
                                            return;
                                        }
                                        if (this.changes === 0) {
                                            res.status(404).json({ error: 'Order not found' });
                                            db.close();
                                            return;
                                        }
                                        res.json({ message: 'Order deleted successfully' });
                                        db.close();
                                    });
                                });
                            });
                            return;
                        }
                        console.error('[DELETE /orders] Delete failed:', delErr);
                        res.status(500).json({ error: 'Failed to delete order', details: delErr.message, code: delErr.code || null });
                        db.close();
                        return;
                    }

                    // Check that a row was actually deleted
                    if (this.changes === 0) {
                        res.status(404).json({ error: 'Order not found' });
                        db.close();
                        return;
                    }

                    res.json({ message: 'Order deleted successfully' });
                    db.close();
                });
            };

            // Best-effort detach purchase_orders for older DBs where FK may be RESTRICT
            db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='purchase_orders'", (tblErr, poRow) => {
                if (tblErr) {
                    console.warn('[DELETE /orders] Warning: could not verify purchase_orders table presence:', tblErr.message);
                    return proceedDelete();
                }
                if (!poRow) {
                    return proceedDelete();
                }
                db.run('UPDATE purchase_orders SET order_id = NULL WHERE order_id = ?', [orderId], (updErr) => {
                    if (updErr) {
                        console.warn('[DELETE /orders] Warning: failed to detach purchase_orders before delete:', updErr.message);
                    }
                    proceedDelete();
                });
            });
        });
    });
});

/**
 * GET /api/orders/:id/material-requirements
 * Calculate total material requirements for an order (including bundles)
 */
router.get('/:id/material-requirements', async (req, res) => {
    const orderId = req.params.id;
    const db = await getDatabase();

    const bomRowsQuery = `
        SELECT 
            m.id AS material_id,
            m.name AS material_name,
            m.current_cost AS material_cost,
            m.consumption_unit AS material_unit,
            m.bom_unit,
            m.purchase_unit,
            m.purchase_pack_size,
            m.unit_category,
            m.custom_conversions,
            m.description AS material_description,
            (bi.quantity * oi.quantity) AS bom_qty_needed
        FROM order_items oi
        JOIN bom_items bi ON oi.bom_model_id = bi.bom_model_id AND oi.item_type = 'bom'
        JOIN materials m ON bi.material_id = m.id
        WHERE oi.order_id = ?
    `;

    const bundleRowsQuery = `
        SELECT 
            m.id AS material_id,
            m.name AS material_name,
            m.current_cost AS material_cost,
            m.consumption_unit AS material_unit,
            m.bom_unit,
            m.purchase_unit,
            m.purchase_pack_size,
            m.unit_category,
            m.custom_conversions,
            m.description AS material_description,
            (bundle_bi.quantity * bundle_items.quantity * oi.quantity) AS bom_qty_needed
        FROM order_items oi
        JOIN bundle_items bundle_items ON oi.bundle_id = bundle_items.bundle_id AND oi.item_type = 'bundle'
        JOIN bom_items bundle_bi ON bundle_items.bom_model_id = bundle_bi.bom_model_id
        JOIN materials m ON bundle_bi.material_id = m.id
        WHERE oi.order_id = ?
    `;

    db.all(bomRowsQuery, [orderId], (err, bomRows) => {
        if (err) {
            console.error('Error calculating BOM material requirements:', err);
            res.status(500).json({ error: 'Failed to calculate material requirements (BOM)' });
            db.close();
            return;
        }

        db.all(bundleRowsQuery, [orderId], (err2, bundleRows) => {
            if (err2) {
                console.error('Error calculating bundle material requirements:', err2);
                res.status(500).json({ error: 'Failed to calculate material requirements (Bundle)' });
                db.close();
                return;
            }

            const rows = [...(bomRows || []), ...(bundleRows || [])];

            const materialMap = new Map();

            rows.forEach(row => {
                const id = row.material_id;
                const bomQty = Number(row.bom_qty_needed) || 0;

                let customConversions = {};
                try {
                    customConversions = JSON.parse(row.custom_conversions || '{}');
                } catch (e) {
                    customConversions = {};
                }

                if (!materialMap.has(id)) {
                    materialMap.set(id, {
                        material_id: id,
                        material_name: row.material_name,
                        material_cost: Number(row.material_cost) || 0,
                        material_unit: row.material_unit,
                        bom_unit: row.bom_unit || row.material_unit,
                        purchase_unit: row.purchase_unit || row.material_unit,
                        purchase_pack_size: Number(row.purchase_pack_size) || 1,
                        unit_category: row.unit_category || null,
                        material_description: row.material_description || '',
                        custom_conversions: customConversions,
                        total_bom_quantity: 0,
                        purchase_quantity_needed: 0,
                        packages_needed: 0,
                        total_quantity_needed: 0,
                        total_cost: 0
                    });
                }

                const m = materialMap.get(id);
                m.total_bom_quantity += bomQty;
            });

            // Compute unit-aware purchase quantities and costs
            materialMap.forEach(m => {
                try {
                    const calc = calculatePurchaseQuantity(
                        m.total_bom_quantity,
                        m.bom_unit || m.material_unit,
                        m.purchase_unit || m.material_unit,
                        m.purchase_pack_size || 1,
                        m.custom_conversions || {}
                    );

                    m.purchase_quantity_needed = calc.purchaseQuantityNeeded;
                    m.packages_needed = calc.packagesNeeded;
                    m.total_quantity_needed = calc.purchaseQuantityNeeded; // alias for frontend
                    // Usage cost (normalized per consumption unit from purchase-unit pricing)
                    let unitsPerPurchaseUnit = 1;
                    try {
                        if ((m.purchase_unit || m.material_unit) && m.material_unit) {
                            if (m.purchase_unit === m.material_unit) {
                                unitsPerPurchaseUnit = (m.purchase_pack_size || 1);
                            } else {
                                const conv = convertUnits(1, m.purchase_unit || m.material_unit, m.material_unit, m.custom_conversions || {});
                                const packMul = (m.purchase_pack_size || 1);
                                unitsPerPurchaseUnit = conv * packMul;
                            }
                        }
                    } catch (_) {
                        unitsPerPurchaseUnit = (m.purchase_pack_size || 1);
                    }
                    const normalizedUnitCost = unitsPerPurchaseUnit > 0 ? ((m.material_cost || 0) / unitsPerPurchaseUnit) : (m.material_cost || 0);
                    // Report total_cost as usage cost to match BOM expectations
                    m.total_cost = (m.total_bom_quantity || 0) * normalizedUnitCost;
                    // Also include purchase_cost for procurement visibility
                    m.purchase_cost = (m.packages_needed || 0) * (m.material_cost || 0);
                } catch (e) {
                    console.warn('Unit conversion failed for material', m.material_id, e.message);
                    // Fallback: approximate by packs based on BOM qty
                    const packSize = m.purchase_pack_size || 1;
                    m.purchase_quantity_needed = m.total_bom_quantity;
                    m.packages_needed = Math.ceil(m.total_bom_quantity / packSize);
                    m.total_cost = (m.packages_needed || 0) * (m.material_cost || 0);
                }
            });

            const materials = Array.from(materialMap.values()).sort((a, b) => a.material_name.localeCompare(b.material_name));
            const totalCost = materials.reduce((sum, mat) => sum + (mat.total_cost || 0), 0);

            res.json({
                order_id: Number(orderId),
                materials,
                total_materials: materials.length,
                total_cost: totalCost,
                calculated_at: new Date().toISOString()
            });

            db.close();
        });
    });
});

/**
 * POST /api/orders/:id/items
 * Add an item (BOM or bundle) to an existing order
 */
router.post('/:id/items', authenticateToken, checkPermission('orders', 'update'), auditMiddleware('orders', 'update'), validateBody({
    quantity: { required: true, type: 'number', min: 1 }
}), async (req, res) => {
    const orderId = req.params.id;
    const { bom_model_id, bundle_id, quantity, item_type, selling_price, discount_pct } = req.body;

    // Validate input
    if (!quantity || quantity <= 0) {
        return res.status(400).json({ error: 'Positive quantity is required' });
    }

    if (!item_type || (item_type !== 'bom' && item_type !== 'bundle')) {
        return res.status(400).json({ error: 'Item type must be either "bom" or "bundle"' });
    }

    if (item_type === 'bom' && !bom_model_id) {
        return res.status(400).json({ error: 'BOM model ID is required for BOM items' });
    }

    if (item_type === 'bundle' && !bundle_id) {
        return res.status(400).json({ error: 'Bundle ID is required for bundle items' });
    }

    const db = await getDatabase();

    db.serialize(() => {
        if (item_type === 'bom') {
            addBomItem(db, orderId, bom_model_id, quantity, selling_price || 0, discount_pct || 0, res);
        } else {
            addBundleItem(db, orderId, bundle_id, quantity, res);
        }
    });
});

function addBomItem(db, orderId, bom_model_id, quantity, sellingPrice, discountPct, res) {
    // Calculate BOM cost using unit-aware conversion
    computeBomUnitCost(db, bom_model_id)
        .then((unitCost) => {
            const totalCost = unitCost * quantity;

            // Insert order item with selling_price and discount
            const insertItem = `
            INSERT INTO order_items (order_id, bom_model_id, item_type, quantity, unit_cost, total_cost, selling_price, discount_pct)
            VALUES (?, ?, 'bom', ?, ?, ?, ?, ?)
        `;

            db.run(insertItem, [orderId, bom_model_id, quantity, unitCost, totalCost, sellingPrice, discountPct], function (err) {
                if (err) {
                    console.error('Error adding BOM order item:', err);
                    if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
                        res.status(400).json({ error: 'Invalid order or BOM model ID' });
                    } else {
                        res.status(500).json({ error: 'Failed to add order item' });
                    }
                    db.close();
                    return;
                }

                finishAddingItem(db, orderId, this.lastID, res);
            });
        })
        .catch((err) => {
            console.error('Error calculating BOM cost:', err);
            res.status(500).json({ error: 'Failed to calculate BOM cost' });
            db.close();
        });
}

function addBundleItem(db, orderId, bundle_id, quantity, res) {
    // Calculate bundle cost
    const bundleCostQuery = `
        SELECT pb.total_cost as bundle_cost
        FROM product_bundles pb
        WHERE pb.id = ?
    `;

    db.get(bundleCostQuery, [bundle_id], (err, result) => {
        if (err) {
            console.error('Error calculating bundle cost:', err);
            res.status(500).json({ error: 'Failed to calculate bundle cost' });
            db.close();
            return;
        }

        if (!result) {
            res.status(400).json({ error: 'Bundle not found' });
            db.close();
            return;
        }

        const unitCost = result.bundle_cost || 0;
        const totalCost = unitCost * quantity;

        // Insert order item
        const insertItem = `
            INSERT INTO order_items (order_id, bundle_id, item_type, quantity, unit_cost, total_cost)
            VALUES (?, ?, 'bundle', ?, ?, ?)
        `;

        db.run(insertItem, [orderId, bundle_id, quantity, unitCost, totalCost], function (err) {
            if (err) {
                console.error('Error adding bundle order item:', err);
                if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
                    res.status(400).json({ error: 'Invalid order or bundle ID' });
                } else {
                    res.status(500).json({ error: 'Failed to add order item' });
                }
                db.close();
                return;
            }

            finishAddingItem(db, orderId, this.lastID, res);
        });
    });
}

function finishAddingItem(db, orderId, itemId, res) {
    // Update order total
    const updateTotal = `
        UPDATE orders 
        SET total_cost = (
            SELECT COALESCE(SUM(total_cost), 0) 
            FROM order_items 
            WHERE order_id = ?
        ),
        updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;

    db.run(updateTotal, [orderId, orderId], (err) => {
        if (err) {
            console.error('Error updating order total:', err);
        }

        // Return created item with details
        const query = `
            SELECT 
                oi.*,
                CASE 
                    WHEN oi.item_type = 'bom' THEN bm.name
                    WHEN oi.item_type = 'bundle' THEN pb.name
                    ELSE 'Unknown'
                END as item_name,
                CASE 
                    WHEN oi.item_type = 'bom' THEN bm.description
                    WHEN oi.item_type = 'bundle' THEN pb.description
                    ELSE 'Unknown item type'
                END as item_description
            FROM order_items oi
            LEFT JOIN bom_models bm ON oi.bom_model_id = bm.id AND oi.item_type = 'bom'
            LEFT JOIN product_bundles pb ON oi.bundle_id = pb.id AND oi.item_type = 'bundle'
            WHERE oi.id = ?
        `;

        db.get(query, [itemId], (err, row) => {
            if (err) {
                console.error('Error fetching created order item:', err);
                res.status(500).json({ error: 'Order item created but failed to fetch' });
            } else {
                res.status(201).json(row);
            }
            db.close();
        });
    });
}

/**
 * DELETE /api/orders/:orderId/items/:itemId
 * Remove an item from an order
 */
router.delete('/:orderId/items/:itemId', authenticateToken, checkPermission('orders', 'update'), auditMiddleware('orders', 'update'), async (req, res) => {
    const { orderId, itemId } = req.params;
    const db = await getDatabase();

    db.serialize(() => {
        // Delete order item
        const deleteQuery = `
            DELETE FROM order_items 
            WHERE id = ? AND order_id = ?
        `;

        db.run(deleteQuery, [itemId, orderId], function (err) {
            if (err) {
                console.error('Error deleting order item:', err);
                res.status(500).json({ error: 'Failed to delete order item' });
                db.close();
                return;
            }

            if (this.changes === 0) {
                res.status(404).json({ error: 'Order item not found' });
                db.close();
                return;
            }

            // Update order total
            const updateTotal = `
                UPDATE orders 
                SET total_cost = (
                    SELECT COALESCE(SUM(total_cost), 0) 
                    FROM order_items 
                    WHERE order_id = ?
                ),
                updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `;

            db.run(updateTotal, [orderId, orderId], (err) => {
                if (err) {
                    console.error('Error updating order total:', err);
                }

                res.json({ message: 'Order item deleted successfully' });
                db.close();
            });
        });
    });
});

// O1: Update shipping/delivery tracking
router.put('/:id/shipping', authenticateToken, checkPermission('orders', 'update'), auditMiddleware('orders', 'update'), async (req, res) => {
    const orderId = req.params.id;
    const { shipping_address, shipping_status, tracking_number, shipped_date, delivered_date } = req.body || {};
    const db = await getDatabase();
    const updates = [];
    const params = [];
    if (shipping_address !== undefined) { updates.push('shipping_address = ?'); params.push(shipping_address); }
    if (shipping_status) { updates.push('shipping_status = ?'); params.push(shipping_status); }
    if (tracking_number !== undefined) { updates.push('tracking_number = ?'); params.push(tracking_number); }
    if (shipped_date) { updates.push('shipped_date = ?'); params.push(shipped_date); }
    if (delivered_date) { updates.push('delivered_date = ?'); params.push(delivered_date); }
    if (!updates.length) { db.close(); return res.status(400).json({ error: 'No fields to update' }); }
    params.push(orderId);
    db.run(`UPDATE orders SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, params, function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to update shipping' });
        if (this.changes === 0) return res.status(404).json({ error: 'Order not found' });
        const response = { id: orderId, shipping_status };
        // If delivered, hint to generate sales invoice
        if (shipping_status === 'delivered' || delivered_date) {
            response.next_step = 'POST /api/sales-invoices/from-order with { order_id: ' + orderId + ' } to auto-generate sales invoice';
        }
        res.json(response);
    });
});

// O2: Order approval workflow
router.put('/:id/approve', authenticateToken, checkPermission('orders', 'update'), auditMiddleware('orders', 'update'), async (req, res) => {
    const orderId = req.params.id;
    const { action } = req.body || {}; // approve or reject
    const db = await getDatabase();
    const newStatus = action === 'reject' ? 'rejected' : 'approved';
    db.run(`UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [newStatus, orderId], function (err) {
        db.close();
        if (err) return res.status(500).json({ error: 'Failed to update approval' });
        if (this.changes === 0) return res.status(404).json({ error: 'Order not found' });
        res.json({ id: orderId, status: newStatus });
    });
});

module.exports = router;

