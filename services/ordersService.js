/**
 * Orders Service Layer
 * Handles business logic for order management, cost calculations, and material requirements
 */

const { getDatabase } = require('../database/init');
const { calculatePurchaseQuantity, convertUnits } = require('../utils/unitConversion');
const { ValidationError, NotFoundError, DatabaseError } = require('../utils/errors');

class OrdersService {
    constructor() {
        this.db = null;
    }

    async executeQuery(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    reject(new DatabaseError(`Database query failed: ${err.message}`));
                } else {
                    resolve(rows);
                }
            });
        });
    }

    async executeGet(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.get(sql, params, (err, row) => {
                if (err) {
                    reject(new DatabaseError(`Database query failed: ${err.message}`));
                } else {
                    resolve(row);
                }
            });
        });
    }

    async executeRun(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function(err) {
                if (err) {
                    reject(new DatabaseError(`Database operation failed: ${err.message}`));
                } else {
                    resolve({ lastID: this.lastID, changes: this.changes });
                }
            });
        });
    }

    /**
     * Compute unit-aware BOM unit cost (fractional purchase quantities)
     */
    async computeBomUnitCost(bomModelId) {
        const sql = `
            SELECT 
                m.current_cost AS material_cost,
                m.consumption_unit AS material_unit,
                m.bom_unit,
                m.purchase_unit,
                m.purchase_pack_size,
                m.custom_conversions,
                bi.quantity AS bom_qty
            FROM bom_items bi
            JOIN materials m ON bi.material_id = m.id
            WHERE bi.bom_model_id = ?
        `;

        const rows = await this.executeQuery(sql, [bomModelId]);
        
        let sum = 0;
        for (const row of rows || []) {
            const materialCostPerPurchaseUnit = Number(row.material_cost) || 0;
            const bomQty = Number(row.bom_qty) || 0;
            const materialUnit = row.material_unit;
            const purchaseUnit = row.purchase_unit || materialUnit;
            const packSize = Number(row.purchase_pack_size) || 1;
            
            let conversions = {};
            try {
                conversions = row.custom_conversions ? JSON.parse(row.custom_conversions) : {};
            } catch (_) {
                conversions = {};
            }

            // Compute how many consumption units exist per purchase unit (including pack size)
            let unitsPerPurchaseUnit = 1;
            try {
                if (purchaseUnit && materialUnit) {
                    if (purchaseUnit === materialUnit) {
                        unitsPerPurchaseUnit = packSize > 0 ? packSize : 1;
                    } else {
                        const conv = convertUnits(1, purchaseUnit, materialUnit, conversions);
                        const packMul = packSize > 0 ? packSize : 1;
                        unitsPerPurchaseUnit = conv * packMul;
                    }
                }
            } catch (convErr) {
                // Fallback: assume pack size expresses material units per purchase unit
                const packMul = packSize > 0 ? packSize : 1;
                unitsPerPurchaseUnit = packMul;
            }
            
            const normalizedUnitCost = unitsPerPurchaseUnit > 0
                ? (materialCostPerPurchaseUnit / unitsPerPurchaseUnit)
                : materialCostPerPurchaseUnit;
            sum += bomQty * normalizedUnitCost;
        }
        
        return sum;
    }

    /**
     * Generate unique order number
     */
    generateOrderNumber() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        const ms = String(now.getMilliseconds()).padStart(3, '0');
        return `ORD-${year}${month}${day}-${hh}${mm}${ss}${ms}`;
    }

    /**
     * Get all orders with summary information
     */
    async getOrders(options = {}) {
        this.db = await getDatabase();
        
        try {
            const { limit = 100, offset = 0, status, customer_name } = options;
            
            let query = `SELECT o.* FROM orders o WHERE 1=1`;
            const params = [];
            
            if (status) {
                query += ` AND o.status = ?`;
                params.push(status);
            }
            
            if (customer_name) {
                query += ` AND o.customer_name LIKE ?`;
                params.push(`%${customer_name}%`);
            }
            
            query += ` ORDER BY o.order_date DESC LIMIT ? OFFSET ?`;
            params.push(limit, offset);
            
            const orders = await this.executeQuery(query, params);
            
            // Recompute totals for each order
            const recomputed = [];
            for (const o of orders || []) {
                const items = await this.executeQuery(
                    'SELECT * FROM order_items WHERE order_id = ?',
                    [o.id]
                );
                
                let total = 0;
                for (const item of items || []) {
                    const qty = Number(item.quantity) || 0;
                    if (item.item_type === 'bom' && item.bom_model_id) {
                        const unitCost = await this.computeBomUnitCost(item.bom_model_id);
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
            
            return recomputed;
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Get order by ID
     */
    async getOrderById(orderId) {
        this.db = await getDatabase();
        
        try {
            const order = await this.executeGet('SELECT * FROM orders WHERE id = ?', [orderId]);
            
            if (!order) {
                throw new NotFoundError('Order not found');
            }
            
            // Get order items with details
            const items = await this.executeQuery(`
                SELECT 
                    oi.*,
                    bm.name as bom_name,
                    bm.description as bom_description
                FROM order_items oi
                JOIN bom_models bm ON oi.bom_model_id = bm.id
                WHERE oi.order_id = ?
                ORDER BY bm.name ASC
            `, [orderId]);
            
            return {
                ...order,
                items,
                item_count: items.length
            };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Get order items
     */
    async getOrderItems(orderId) {
        this.db = await getDatabase();
        
        try {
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
            
            const items = await this.executeQuery(query, [orderId]);
            
            // Recalculate costs for BOM items
            const recalculated = await Promise.all((items || []).map(async (item) => {
                if (item.item_type === 'bom' && item.bom_model_id) {
                    try {
                        const unitCost = await this.computeBomUnitCost(item.bom_model_id);
                        item.unit_cost = unitCost;
                        item.total_cost = unitCost * (Number(item.quantity) || 0);
                    } catch (e) {
                        // Keep original if recalculation fails
                    }
                }
                return item;
            }));
            
            return recalculated;
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Create new order
     */
    async createOrder(orderData) {
        this.db = await getDatabase();
        
        try {
            const { customer_name, notes, items, status, order_date } = orderData;
            
            // Validation
            if (!customer_name || customer_name.trim().length === 0) {
                throw new ValidationError('Customer name is required');
            }
            
            const orderNumber = this.generateOrderNumber();
            
            // Start transaction
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                // Create order
                const insertOrder = `
                    INSERT INTO orders (order_number, customer_name, notes, status, order_date)
                    VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
                `;
                
                const orderResult = await this.executeRun(insertOrder, [
                    orderNumber, 
                    customer_name.trim(), 
                    notes || '', 
                    status || 'pending', 
                    order_date || null
                ]);
                
                const orderId = orderResult.lastID;
                
                // If no items provided, just return the created order
                if (!items || !Array.isArray(items) || items.length === 0) {
                    await this.executeRun('COMMIT');
                    
                    const order = await this.executeGet('SELECT * FROM orders WHERE id = ?', [orderId]);
                    return {
                        ...order,
                        total_cost: 0,
                        item_count: 0
                    };
                }
                
                // Process order items
                let totalOrderCost = 0;
                
                for (const item of items) {
                    const { bom_model_id, quantity } = item;
                    
                    if (!bom_model_id || !quantity || quantity <= 0) {
                        throw new ValidationError('Invalid item: BOM model ID and positive quantity required');
                    }
                    
                    // Calculate BOM cost
                    const bomCostQuery = `
                        SELECT COALESCE(SUM(bi.quantity * m.current_cost), 0) as bom_cost
                        FROM bom_items bi
                        JOIN materials m ON bi.material_id = m.id
                        WHERE bi.bom_model_id = ?
                    `;
                    
                    const result = await this.executeGet(bomCostQuery, [bom_model_id]);
                    const unitCost = result.bom_cost || 0;
                    const itemTotalCost = unitCost * quantity;
                    totalOrderCost += itemTotalCost;
                    
                    // Insert order item
                    const insertItem = `
                        INSERT INTO order_items (order_id, bom_model_id, quantity, unit_cost, total_cost)
                        VALUES (?, ?, ?, ?, ?)
                    `;
                    
                    await this.executeRun(insertItem, [orderId, bom_model_id, quantity, unitCost, itemTotalCost]);
                }
                
                // Update order total
                await this.executeRun('UPDATE orders SET total_cost = ? WHERE id = ?', [totalOrderCost, orderId]);
                
                await this.executeRun('COMMIT');
                
                // Return created order
                const order = await this.executeGet('SELECT * FROM orders WHERE id = ?', [orderId]);
                return {
                    ...order,
                    total_cost: totalOrderCost,
                    item_count: items.length
                };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Update order
     */
    async updateOrder(orderId, updateData) {
        this.db = await getDatabase();
        
        try {
            const { customer_name, notes, status } = updateData;
            
            // Validation
            if (!customer_name || customer_name.trim().length === 0) {
                throw new ValidationError('Customer name is required');
            }
            
            const updateQuery = `
                UPDATE orders 
                SET customer_name = ?, notes = ?, status = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `;
            
            const result = await this.executeRun(updateQuery, [
                customer_name.trim(), 
                notes || '', 
                status || 'pending', 
                orderId
            ]);
            
            if (result.changes === 0) {
                throw new NotFoundError('Order not found');
            }
            
            // Return updated order
            const order = await this.executeGet('SELECT * FROM orders WHERE id = ?', [orderId]);
            return order;
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Delete order
     */
    async deleteOrder(orderId) {
        this.db = await getDatabase();
        
        try {
            // Verify order exists
            const order = await this.executeGet('SELECT id FROM orders WHERE id = ?', [orderId]);
            if (!order) {
                throw new NotFoundError('Order not found');
            }
            
            // Enable foreign key constraints
            await this.executeRun('PRAGMA foreign_keys = ON');
            
            // Attempt to delete order (cascade will handle related items)
            const result = await this.executeRun('DELETE FROM orders WHERE id = ?', [orderId]);
            
            if (result.changes === 0) {
                throw new NotFoundError('Order not found');
            }
            
            return { message: 'Order deleted successfully' };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Calculate order cost
     */
    async calculateOrderCost(orderId) {
        this.db = await getDatabase();
        
        try {
            const items = await this.executeQuery('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
            
            let total = 0;
            for (const item of items || []) {
                const qty = Number(item.quantity) || 0;
                if (item.item_type === 'bom' && item.bom_model_id) {
                    const unitCost = await this.computeBomUnitCost(item.bom_model_id);
                    total += unitCost * qty;
                } else {
                    total += Number(item.total_cost) || 0;
                }
            }
            
            return {
                order_id: Number(orderId),
                item_count: (items || []).length,
                total_cost: total
            };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Calculate material requirements for order
     */
    async calculateMaterialRequirements(orderId) {
        this.db = await getDatabase();
        
        try {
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

            const bomRows = await this.executeQuery(bomRowsQuery, [orderId]);
            const bundleRows = await this.executeQuery(bundleRowsQuery, [orderId]);
            
            const rows = [...bomRows, ...bundleRows];
            const materialMap = new Map();

            // Aggregate material requirements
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
                    m.total_quantity_needed = calc.purchaseQuantityNeeded;
                    
                    // Calculate normalized unit cost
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
                    
                    const normalizedUnitCost = unitsPerPurchaseUnit > 0 ? 
                        ((m.material_cost || 0) / unitsPerPurchaseUnit) : (m.material_cost || 0);
                    
                    m.total_cost = (m.total_bom_quantity || 0) * normalizedUnitCost;
                    m.purchase_cost = (m.packages_needed || 0) * (m.material_cost || 0);
                } catch (e) {
                    console.warn('Unit conversion failed for material', m.material_id, e.message);
                    // Fallback calculation
                    const packSize = m.purchase_pack_size || 1;
                    m.purchase_quantity_needed = m.total_bom_quantity;
                    m.packages_needed = Math.ceil(m.total_bom_quantity / packSize);
                    m.total_cost = (m.packages_needed || 0) * (m.material_cost || 0);
                }
            });

            const materials = Array.from(materialMap.values())
                .sort((a, b) => a.material_name.localeCompare(b.material_name));
            
            const totalCost = materials.reduce((sum, mat) => sum + (mat.total_cost || 0), 0);

            return {
                order_id: Number(orderId),
                materials,
                total_materials: materials.length,
                total_cost: totalCost,
                calculated_at: new Date().toISOString()
            };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Add item to order
     */
    async addOrderItem(orderId, itemData) {
        this.db = await getDatabase();
        
        try {
            const { bom_model_id, bundle_id, quantity, item_type } = itemData;
            
            // Validation
            if (!quantity || quantity <= 0) {
                throw new ValidationError('Positive quantity is required');
            }
            
            if (!item_type || (item_type !== 'bom' && item_type !== 'bundle')) {
                throw new ValidationError('Item type must be either "bom" or "bundle"');
            }
            
            if (item_type === 'bom' && !bom_model_id) {
                throw new ValidationError('BOM model ID is required for BOM items');
            }
            
            if (item_type === 'bundle' && !bundle_id) {
                throw new ValidationError('Bundle ID is required for bundle items');
            }
            
            // Verify order exists
            const order = await this.executeGet('SELECT id FROM orders WHERE id = ?', [orderId]);
            if (!order) {
                throw new NotFoundError('Order not found');
            }
            
            let itemResult;
            
            if (item_type === 'bom') {
                itemResult = await this.addBomItem(orderId, bom_model_id, quantity);
            } else {
                itemResult = await this.addBundleItem(orderId, bundle_id, quantity);
            }
            
            return itemResult;
        } finally {
            if (this.db) this.db.close();
        }
    }

    async addBomItem(orderId, bomModelId, quantity) {
        // Calculate BOM cost using unit-aware conversion
        const unitCost = await this.computeBomUnitCost(bomModelId);
        const totalCost = unitCost * quantity;
        
        // Insert order item
        const insertItem = `
            INSERT INTO order_items (order_id, bom_model_id, item_type, quantity, unit_cost, total_cost)
            VALUES (?, ?, 'bom', ?, ?, ?)
        `;
        
        const result = await this.executeRun(insertItem, [orderId, bomModelId, quantity, unitCost, totalCost]);
        
        // Update order total
        await this.updateOrderTotal(orderId);
        
        // Return created item with details
        const query = `
            SELECT 
                oi.*,
                bm.name as item_name,
                bm.description as item_description
            FROM order_items oi
            JOIN bom_models bm ON oi.bom_model_id = bm.id
            WHERE oi.id = ?
        `;
        
        return await this.executeGet(query, [result.lastID]);
    }

    async addBundleItem(orderId, bundleId, quantity) {
        // Calculate bundle cost
        const bundleCostQuery = `
            SELECT pb.total_cost as bundle_cost
            FROM product_bundles pb
            WHERE pb.id = ?
        `;
        
        const result = await this.executeGet(bundleCostQuery, [bundleId]);
        
        if (!result) {
            throw new NotFoundError('Bundle not found');
        }
        
        const unitCost = result.bundle_cost || 0;
        const totalCost = unitCost * quantity;
        
        // Insert order item
        const insertItem = `
            INSERT INTO order_items (order_id, bundle_id, item_type, quantity, unit_cost, total_cost)
            VALUES (?, ?, 'bundle', ?, ?, ?)
        `;
        
        const insertResult = await this.executeRun(insertItem, [orderId, bundleId, quantity, unitCost, totalCost]);
        
        // Update order total
        await this.updateOrderTotal(orderId);
        
        // Return created item with details
        const query = `
            SELECT 
                oi.*,
                pb.name as item_name,
                pb.description as item_description
            FROM order_items oi
            JOIN product_bundles pb ON oi.bundle_id = pb.id
            WHERE oi.id = ?
        `;
        
        return await this.executeGet(query, [insertResult.lastID]);
    }

    async updateOrderTotal(orderId) {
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
        
        await this.executeRun(updateTotal, [orderId, orderId]);
    }

    /**
     * Remove item from order
     */
    async removeOrderItem(orderId, itemId) {
        this.db = await getDatabase();
        
        try {
            // Delete order item
            const deleteQuery = `
                DELETE FROM order_items 
                WHERE id = ? AND order_id = ?
            `;
            
            const result = await this.executeRun(deleteQuery, [itemId, orderId]);
            
            if (result.changes === 0) {
                throw new NotFoundError('Order item not found');
            }
            
            // Update order total
            await this.updateOrderTotal(orderId);
            
            return { message: 'Order item deleted successfully' };
        } finally {
            if (this.db) this.db.close();
        }
    }
}

module.exports = { OrdersService };