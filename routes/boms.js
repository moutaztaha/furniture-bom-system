/**
 * BOMs (Bill of Materials) API Routes
 * Handles BOM models and their associated materials/quantities
 */

const express = require('express');
const { getDatabase } = require('../database/init');
const {
    convertUnits,
    calculatePurchaseQuantity,
    formatUnitName
} = require('../utils/unitConversion');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { validateBody } = require('../middleware/validation');

const router = express.Router();

/**
 * GET /api/boms
 * Retrieve all BOM models with their item counts and total costs
 * Supports pagination, search, and sorting
 */
router.get('/', async (req, res) => {
    const db = await getDatabase();

    // Extract query parameters
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const search = req.query.search || '';
    const sortField = req.query.sortField || 'name';
    const sortOrder = req.query.sortOrder || 'ASC';

    // Calculate offset
    const offset = (page - 1) * pageSize;

    // Build WHERE clause for search
    let whereClause = '';
    let searchParams = [];
    if (search) {
        whereClause = 'WHERE (bm.name LIKE ? OR bm.description LIKE ?)';
        searchParams = [`%${search}%`, `%${search}%`];
    }

    // Validate sort field to prevent SQL injection
    const allowedSortFields = ['name', 'description', 'created_at', 'updated_at', 'item_count', 'total_cost'];
    const validSortField = allowedSortFields.includes(sortField) ? sortField : 'name';
    const validSortOrder = sortOrder.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

    // Get total count for pagination
    const countQuery = `
        SELECT COUNT(DISTINCT bm.id) as total
        FROM bom_models bm
        LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
        LEFT JOIN materials m ON bi.material_id = m.id
        ${whereClause}
    `;

    db.get(countQuery, searchParams, (err, countResult) => {
        if (err) {
            console.error('Error counting BOMs:', err);
            res.status(500).json({ error: 'Failed to count BOMs' });
            db.close();
            return;
        }

        const total = countResult.total;

        // Get paginated data
        const dataQuery = `
            SELECT 
                bm.*,
                COUNT(bi.id) as item_count,
                COALESCE(SUM(bi.quantity * m.current_cost), 0) as total_cost
            FROM bom_models bm
            LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
            LEFT JOIN materials m ON bi.material_id = m.id
            ${whereClause}
            GROUP BY bm.id
            ORDER BY ${validSortField} ${validSortOrder}
            LIMIT ? OFFSET ?
        `;

        const queryParams = [...searchParams, pageSize, offset];

        db.all(dataQuery, queryParams, (err, rows) => {
            if (err) {
                console.error('Error fetching BOMs:', err);
                res.status(500).json({ error: 'Failed to fetch BOMs' });
                db.close();
                return;
            }

            // Helper to compute normalized total cost for a BOM, mirroring /:id logic
            const computeNormalizedTotal = (bomId, callback) => {
                const itemsQuery = `
                    SELECT 
                        bi.quantity,
                        m.name as material_name,
                        m.current_cost as material_cost,
                        m.consumption_unit as material_unit,
                        m.stock_unit,
                        m.bom_unit,
                        m.purchase_unit,
                        m.purchase_pack_size,
                        m.purchase_to_stock,
                        m.bom_to_stock,
                        m.unit_category,
                        m.custom_conversions
                    FROM bom_items bi
                    JOIN materials m ON bi.material_id = m.id
                    WHERE bi.bom_model_id = ?
                `;
                db.all(itemsQuery, [bomId], (err2, items) => {
                    if (err2 || !items) {
                        if (err2) {
                            console.warn('Error fetching items for BOM', bomId, err2);
                        }
                        callback(0);
                        return;
                    }
                    let materialTotal = 0;
                    for (const item of items) {
                        try {
                            const purchaseToStock = Number(item.purchase_to_stock) > 0 ? Number(item.purchase_to_stock) : 1;
                            const bomToStock = Number(item.bom_to_stock) > 0 ? Number(item.bom_to_stock) : 1;
                            const bomUnitCost = purchaseToStock > 0 ? (item.material_cost * bomToStock / purchaseToStock) : item.material_cost;
                            materialTotal += (item.quantity * bomUnitCost);
                        } catch (e) {
                            materialTotal += (item.quantity * item.material_cost);
                        }
                    }

                    // Add operations cost
                    db.all(`SELECT cost_per_unit, time_minutes, rate_per_hour FROM bom_operations WHERE bom_model_id = ?`, [bomId], (opErr, ops) => {
                        let opsTotal = 0;
                        for (const op of ops || []) {
                            const flat = Number(op.cost_per_unit) || 0;
                            if (flat > 0) { opsTotal += flat; continue; }
                            const mins = Number(op.time_minutes) || 0;
                            const rate = Number(op.rate_per_hour) || 0;
                            if (mins > 0 && rate > 0) opsTotal += (mins / 60) * rate;
                        }
                        callback(materialTotal + opsTotal);
                    });
                });
            };

            if (!rows || rows.length === 0) {
                res.json({
                    data: rows || [],
                    pagination: {
                        current: page,
                        pageSize: pageSize,
                        total: total,
                        totalPages: Math.ceil(total / pageSize)
                    }
                });
                db.close();
                return;
            }

            let pending = rows.length;
            rows.forEach(row => {
                computeNormalizedTotal(row.id, (normalizedTotal) => {
                    row.total_cost = normalizedTotal;
                    if (--pending === 0) {
                        res.json({
                            data: rows,
                            pagination: {
                                current: page,
                                pageSize: pageSize,
                                total: total,
                                totalPages: Math.ceil(total / pageSize)
                            }
                        });
                        db.close();
                    }
                });
            });
        });
    });
});

/**
 * GET /api/boms/:id
 * Retrieve a specific BOM with all its items and materials
 */
router.get('/:id', async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    db.serialize(() => {
        // Get BOM model info
        db.get('SELECT * FROM bom_models WHERE id = ?', [bomId], (err, bomModel) => {
            if (err) {
                console.error('Error fetching BOM model:', err);
                res.status(500).json({ error: 'Failed to fetch BOM model' });
                db.close();
                return;
            }

            if (!bomModel) {
                res.status(404).json({ error: 'BOM not found' });
                db.close();
                return;
            }

            // Get BOM items with material details including unit conversion fields
            const itemsQuery = `
                SELECT 
                    bi.*,
                    m.name as material_name,
                    m.current_cost as material_cost,
                    m.consumption_unit as material_unit,
                    m.stock_unit,
                    m.bom_unit,
                    m.purchase_unit,
                    m.purchase_pack_size,
                    m.purchase_to_stock,
                    m.bom_to_stock,
                    m.unit_category,
                    m.custom_conversions,
                    m.description as material_description,
                    (bi.quantity * m.current_cost) as line_total
                FROM bom_items bi
                JOIN materials m ON bi.material_id = m.id
                WHERE bi.bom_model_id = ?
                ORDER BY m.name ASC
            `;

            db.all(itemsQuery, [bomId], (err, items) => {
                if (err) {
                    console.error('Error fetching BOM items:', err);
                    res.status(500).json({ error: 'Failed to fetch BOM items' });
                } else {
                    // Process items with unit conversion
                    const processedItems = items.map(item => {
                        try {
                            const customConversions = JSON.parse(item.custom_conversions || '{}');

                            // Use explicit conversion factors from the materials table
                            const purchaseToStock = Number(item.purchase_to_stock) > 0 ? Number(item.purchase_to_stock) : 1;
                            const bomToStock = Number(item.bom_to_stock) > 0 ? Number(item.bom_to_stock) : 1;
                            const bomUnit = item.bom_unit || item.stock_unit || item.material_unit || 'pcs';
                            const purchaseUnit = item.purchase_unit || bomUnit;

                            // Cost per BOM unit:
                            // material_cost is price per 1 purchase unit
                            // 1 purchase unit = purchaseToStock stock units
                            // 1 BOM unit = bomToStock stock units
                            // So cost per BOM unit = material_cost * (bomToStock / purchaseToStock)
                            const bomUnitCost = purchaseToStock > 0 ? (item.material_cost * bomToStock / purchaseToStock) : item.material_cost;
                            const lineTotal = item.quantity * bomUnitCost;

                            // Purchase calculation using stock unit as bridge
                            // BOM qty in stock units = quantity * bomToStock
                            // Purchase units needed = stockUnitsNeeded / purchaseToStock
                            const stockUnitsNeeded = item.quantity * bomToStock;
                            const purchaseUnitsNeededRaw = purchaseToStock > 0 ? (stockUnitsNeeded / purchaseToStock) : item.quantity;
                            const packagesNeeded = Math.ceil(purchaseUnitsNeededRaw * 1000) / 1000; // round to 3 decimals, no ceiling for fractional purchases

                            const purchaseCalculation = {
                                bomQuantity: item.quantity,
                                bomUnit: bomUnit,
                                purchaseQuantityNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                                purchaseUnit: purchaseUnit,
                                packagesNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                                purchasePackSize: purchaseToStock,
                                totalPurchaseQuantity: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                                excessQuantity: 0
                            };

                            return {
                                ...item,
                                bom_unit_display: formatUnitName(bomUnit, customConversions),
                                purchase_unit_display: formatUnitName(purchaseUnit, customConversions),
                                purchase_calculation: purchaseCalculation,
                                normalized_unit_cost: bomUnitCost,
                                line_total: lineTotal
                            };
                        } catch (error) {
                            console.warn(`Error processing item ${item.material_name}:`, error.message);
                            return {
                                ...item,
                                bom_unit_display: item.bom_unit || item.material_unit,
                                purchase_unit_display: item.purchase_unit || item.material_unit,
                                purchase_calculation: null,
                                normalized_unit_cost: item.material_cost,
                                line_total: item.quantity * item.material_cost
                            };
                        }
                    });

                    const totalMaterialCost = processedItems.reduce((sum, item) => sum + item.line_total, 0);

                    // Also fetch operations (non-material costs)
                    db.all(`SELECT * FROM bom_operations WHERE bom_model_id = ? ORDER BY sort_order, id`, [bomId], (opErr, operations) => {
                        const ops = operations || [];
                        const operationsCost = ops.reduce((sum, op) => {
                            if (Number(op.cost_per_unit) > 0) return sum + Number(op.cost_per_unit);
                            if (Number(op.time_minutes) > 0 && Number(op.rate_per_hour) > 0) {
                                return sum + (Number(op.time_minutes) / 60) * Number(op.rate_per_hour);
                            }
                            return sum;
                        }, 0);

                        const totalCost = totalMaterialCost + operationsCost;

                        res.json({
                            ...bomModel,
                            items: processedItems,
                            operations: ops,
                            material_cost: totalMaterialCost,
                            operations_cost: operationsCost,
                            total_cost: totalCost,
                            item_count: processedItems.length,
                            operations_count: ops.length
                        });
                        db.close();
                    });
                }
            });
        });
    });
});

/**
 * POST /api/boms
 * Create a new BOM model
 */
router.post('/', authenticateToken, checkPermission('boms', 'create'), auditMiddleware('boms', 'create'), validateBody({
    name: { required: true, type: 'string', minLength: 1 }
}), async (req, res) => {
    const { name, description, image_url, technical_drawing_url } = req.body;

    if (!name) {
        return res.status(400).json({ error: 'Name is required' });
    }

    const db = await getDatabase();

    const insertQuery = `
        INSERT INTO bom_models (name, description, image_url, technical_drawing_url, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    `;

    db.run(insertQuery, [name, description || '', image_url || null, technical_drawing_url || null], function (err) {
        if (err) {
            console.error('Error creating BOM:', err);
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                res.status(409).json({ error: 'BOM with this name already exists' });
            } else {
                res.status(500).json({ error: 'Failed to create BOM' });
            }
            db.close();
            return;
        }

        const bomId = this.lastID;

        // Return the created BOM
        db.get('SELECT * FROM bom_models WHERE id = ?', [bomId], (err, row) => {
            if (err) {
                console.error('Error fetching created BOM:', err);
                res.status(500).json({ error: 'BOM created but failed to fetch' });
            } else {
                res.status(201).json({
                    ...row,
                    items: [],
                    total_cost: 0,
                    item_count: 0
                });
            }
            db.close();
        });
    });
});

/**
 * PUT /api/boms/:id
 * Update an existing BOM model
 */
router.put('/:id', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = req.params.id;
    const { name, description, image_url, technical_drawing_url } = req.body;

    console.log('🔧 BOM Update Request - ID:', bomId);
    console.log('🔧 BOM Update Data:', { name, description, image_url, technical_drawing_url });

    if (!name) {
        return res.status(400).json({ error: 'Name is required' });
    }

    const db = await getDatabase();

    const updateQuery = `
        UPDATE bom_models 
        SET name = ?, description = ?, image_url = ?, technical_drawing_url = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;

    console.log('🔧 Executing update query with values:', [name, description || '', image_url || null, technical_drawing_url || null, bomId]);

    db.run(updateQuery, [name, description || '', image_url || null, technical_drawing_url || null, bomId], function (err) {
        if (err) {
            console.error('Error updating BOM:', err);
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                res.status(409).json({ error: 'BOM with this name already exists' });
            } else {
                res.status(500).json({ error: 'Failed to update BOM' });
            }
            db.close();
            return;
        }

        console.log('🔧 Update result - changes:', this.changes);

        if (this.changes === 0) {
            res.status(404).json({ error: 'BOM not found' });
            db.close();
            return;
        }

        // Return updated BOM with items
        const query = `
            SELECT 
                bm.*,
                COUNT(bi.id) as item_count,
                COALESCE(SUM(bi.quantity * m.current_cost), 0) as total_cost
            FROM bom_models bm
            LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
            LEFT JOIN materials m ON bi.material_id = m.id
            WHERE bm.id = ?
            GROUP BY bm.id
        `;

        db.get(query, [bomId], (err, row) => {
            if (err) {
                console.error('Error fetching updated BOM:', err);
                res.status(500).json({ error: 'BOM updated but failed to fetch' });
            } else {
                res.json(row);
            }
            db.close();
        });
    });
});

/**
 * DELETE /api/boms/:id
 * Delete a BOM model and all its items
 */
router.delete('/:id', authenticateToken, checkPermission('boms', 'delete'), auditMiddleware('boms', 'delete'), async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    // Check if BOM is used in any orders
    const checkUsage = `
        SELECT COUNT(*) as usage_count 
        FROM order_items 
        WHERE bom_model_id = ?
    `;

    db.get(checkUsage, [bomId], (err, result) => {
        if (err) {
            console.error('Error checking BOM usage:', err);
            res.status(500).json({ error: 'Failed to check BOM usage' });
            db.close();
            return;
        }

        if (result.usage_count > 0) {
            res.status(409).json({
                error: 'Cannot delete BOM that is used in orders',
                usage_count: result.usage_count
            });
            db.close();
            return;
        }

        // Delete BOM (items will be deleted by CASCADE)
        db.run('DELETE FROM bom_models WHERE id = ?', [bomId], function (err) {
            if (err) {
                console.error('Error deleting BOM:', err);
                res.status(500).json({ error: 'Failed to delete BOM' });
            } else if (this.changes === 0) {
                res.status(404).json({ error: 'BOM not found' });
            } else {
                res.json({ message: 'BOM deleted successfully' });
            }
            db.close();
        });
    });
});

/**
 * GET /api/boms/:id/items
 * Get all items (materials) for a specific BOM
 */
router.get('/:id/items', async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    const query = `
        SELECT 
            bi.*, 
            m.name as material_name,
            m.current_cost as unit_cost,
            m.consumption_unit as material_unit,
            m.stock_unit,
            m.bom_unit,
            m.purchase_unit,
            m.purchase_pack_size,
            m.purchase_to_stock,
            m.bom_to_stock,
            m.unit_category,
            m.custom_conversions,
            m.description as material_description,
            (bi.quantity * m.current_cost) as line_total
        FROM bom_items bi
        JOIN materials m ON bi.material_id = m.id
        WHERE bi.bom_model_id = ?
        ORDER BY m.name ASC
    `;

    db.all(query, [bomId], (err, rows) => {
        if (err) {
            console.error('Error fetching BOM items:', err);
            res.status(500).json({ error: 'Failed to fetch BOM items' });
        } else {
            const processed = rows.map(row => {
                try {
                    const customConversions = JSON.parse(row.custom_conversions || '{}');
                    const purchaseToStock = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
                    const bomToStock = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
                    const bomUnit = row.bom_unit || row.stock_unit || row.material_unit || 'pcs';
                    const purchaseUnit = row.purchase_unit || bomUnit;

                    const bomUnitCost = purchaseToStock > 0 ? (row.unit_cost * bomToStock / purchaseToStock) : row.unit_cost;

                    const stockUnitsNeeded = row.quantity * bomToStock;
                    const purchaseUnitsNeededRaw = purchaseToStock > 0 ? (stockUnitsNeeded / purchaseToStock) : row.quantity;

                    const purchaseCalculation = {
                        bomQuantity: row.quantity,
                        bomUnit: bomUnit,
                        purchaseQuantityNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        purchaseUnit: purchaseUnit,
                        packagesNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        purchasePackSize: purchaseToStock,
                        totalPurchaseQuantity: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        excessQuantity: 0
                    };

                    return {
                        ...row,
                        bom_unit_display: formatUnitName(bomUnit, customConversions),
                        purchase_unit_display: formatUnitName(purchaseUnit, customConversions),
                        purchase_calculation: purchaseCalculation,
                        normalized_unit_cost: bomUnitCost
                    };
                } catch (error) {
                    console.warn('Error processing BOM item:', error.message);
                    return {
                        ...row,
                        bom_unit_display: row.bom_unit || row.material_unit,
                        purchase_unit_display: row.purchase_unit || row.material_unit,
                        purchase_calculation: null,
                        normalized_unit_cost: row.unit_cost
                    };
                }
            });
            res.json(processed);
        }
        db.close();
    });
});

/**
 * POST /api/boms/:id/items
 * Add a material to a BOM
 */
router.post('/:id/items', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), validateBody({
    material_id: { required: true, type: 'number', min: 1 },
    quantity: { required: true, type: 'number', min: 0 }
}), async (req, res) => {
    const bomId = req.params.id;
    const { material_id, quantity, notes } = req.body;

    if (!material_id || quantity === undefined || quantity <= 0) {
        return res.status(400).json({ error: 'Material ID and positive quantity are required' });
    }

    const db = await getDatabase();

    const insertQuery = `
        INSERT INTO bom_items (bom_model_id, material_id, quantity, notes)
        VALUES (?, ?, ?, ?)
    `;

    db.run(insertQuery, [bomId, material_id, quantity, notes || ''], function (err) {
        if (err) {
            console.error('Error adding BOM item:', err);
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                res.status(409).json({ error: 'Material already exists in this BOM' });
            } else if (err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
                res.status(400).json({ error: 'Invalid BOM or material ID' });
            } else {
                res.status(500).json({ error: 'Failed to add BOM item' });
            }
            db.close();
            return;
        }

        const itemId = this.lastID;

        // Return the created item with material details including unit conversion
        const query = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.current_cost as material_cost,
                m.consumption_unit as material_unit,
                m.stock_unit,
                m.bom_unit,
                m.purchase_unit,
                m.purchase_pack_size,
                m.purchase_to_stock,
                m.bom_to_stock,
                m.unit_category,
                m.custom_conversions,
                m.description as material_description,
                (bi.quantity * m.current_cost) as line_total
            FROM bom_items bi
            JOIN materials m ON bi.material_id = m.id
            WHERE bi.id = ?
        `;

        db.get(query, [itemId], (err, row) => {
            if (err) {
                console.error('Error fetching created BOM item:', err);
                res.status(500).json({ error: 'BOM item created but failed to fetch' });
            } else {
                try {
                    const customConversions = JSON.parse(row.custom_conversions || '{}');
                    const purchaseToStock = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
                    const bomToStock = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
                    const bomUnit = row.bom_unit || row.stock_unit || row.material_unit || 'pcs';
                    const purchaseUnit = row.purchase_unit || bomUnit;

                    const bomUnitCost = purchaseToStock > 0 ? (row.material_cost * bomToStock / purchaseToStock) : row.material_cost;
                    const stockUnitsNeeded = row.quantity * bomToStock;
                    const purchaseUnitsNeededRaw = purchaseToStock > 0 ? (stockUnitsNeeded / purchaseToStock) : row.quantity;

                    const purchaseCalculation = {
                        bomQuantity: row.quantity,
                        bomUnit: bomUnit,
                        purchaseQuantityNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        purchaseUnit: purchaseUnit,
                        packagesNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        purchasePackSize: purchaseToStock,
                        totalPurchaseQuantity: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        excessQuantity: 0
                    };

                    res.status(201).json({
                        ...row,
                        bom_unit_display: formatUnitName(bomUnit, customConversions),
                        purchase_unit_display: formatUnitName(purchaseUnit, customConversions),
                        purchase_calculation: purchaseCalculation,
                        normalized_unit_cost: bomUnitCost,
                        line_total: row.quantity * bomUnitCost
                    });
                } catch (error) {
                    console.warn(`Error processing created item:`, error.message);
                    res.status(201).json({
                        ...row,
                        bom_unit_display: row.bom_unit || row.material_unit,
                        purchase_unit_display: row.purchase_unit || row.material_unit,
                        purchase_calculation: null
                    });
                }
            }
            db.close();
        });
    });
});

/**
 * PUT /api/boms/:bomId/items/:itemId
 * Update a BOM item
 */
router.put('/:bomId/items/:itemId', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const { bomId, itemId } = req.params;
    const { quantity, notes, material_id } = req.body;

    if (quantity === undefined || quantity <= 0) {
        return res.status(400).json({ error: 'Positive quantity is required' });
    }

    const db = await getDatabase();

    // Check if updating material_id would violate unique constraint
    if (material_id) {
        const checkQuery = `SELECT id FROM bom_items WHERE bom_model_id = ? AND material_id = ? AND id != ?`;
        const existing = await new Promise((resolve) => {
            db.get(checkQuery, [bomId, material_id, itemId], (err, row) => resolve(row));
        });

        if (existing) {
            res.status(409).json({ error: 'Material already exists in this BOM' });
            db.close();
            return;
        }
    }

    let updateQuery;
    let params;

    if (material_id) {
        updateQuery = `
            UPDATE bom_items 
            SET quantity = ?, notes = ?, material_id = ?
            WHERE id = ? AND bom_model_id = ?
        `;
        params = [quantity, notes || '', material_id, itemId, bomId];
    } else {
        updateQuery = `
            UPDATE bom_items 
            SET quantity = ?, notes = ?
            WHERE id = ? AND bom_model_id = ?
        `;
        params = [quantity, notes || '', itemId, bomId];
    }

    db.run(updateQuery, params, function (err) {
        if (err) {
            console.error('Error updating BOM item:', err);
            res.status(500).json({ error: 'Failed to update BOM item' });
            db.close();
            return;
        }

        if (this.changes === 0) {
            res.status(404).json({ error: 'BOM item not found' });
            db.close();
            return;
        }

        // Return updated item with material details including unit conversion
        const query = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.current_cost as material_cost,
                m.consumption_unit as material_unit,
                m.stock_unit,
                m.bom_unit,
                m.purchase_unit,
                m.purchase_pack_size,
                m.purchase_to_stock,
                m.bom_to_stock,
                m.unit_category,
                m.custom_conversions,
                m.description as material_description,
                (bi.quantity * m.current_cost) as line_total
            FROM bom_items bi
            JOIN materials m ON bi.material_id = m.id
            WHERE bi.id = ?
        `;

        db.get(query, [itemId], (err, row) => {
            if (err) {
                console.error('Error fetching updated BOM item:', err);
                res.status(500).json({ error: 'BOM item updated but failed to fetch' });
            } else {
                try {
                    const customConversions = JSON.parse(row.custom_conversions || '{}');
                    const purchaseToStock = Number(row.purchase_to_stock) > 0 ? Number(row.purchase_to_stock) : 1;
                    const bomToStock = Number(row.bom_to_stock) > 0 ? Number(row.bom_to_stock) : 1;
                    const bomUnit = row.bom_unit || row.stock_unit || row.material_unit || 'pcs';
                    const purchaseUnit = row.purchase_unit || bomUnit;

                    const bomUnitCost = purchaseToStock > 0 ? (row.material_cost * bomToStock / purchaseToStock) : row.material_cost;
                    const stockUnitsNeeded = row.quantity * bomToStock;
                    const purchaseUnitsNeededRaw = purchaseToStock > 0 ? (stockUnitsNeeded / purchaseToStock) : row.quantity;

                    const purchaseCalculation = {
                        bomQuantity: row.quantity,
                        bomUnit: bomUnit,
                        purchaseQuantityNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        purchaseUnit: purchaseUnit,
                        packagesNeeded: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        purchasePackSize: purchaseToStock,
                        totalPurchaseQuantity: Math.round(purchaseUnitsNeededRaw * 10000) / 10000,
                        excessQuantity: 0
                    };

                    res.json({
                        ...row,
                        bom_unit_display: formatUnitName(bomUnit, customConversions),
                        purchase_unit_display: formatUnitName(purchaseUnit, customConversions),
                        purchase_calculation: purchaseCalculation,
                        normalized_unit_cost: bomUnitCost,
                        line_total: row.quantity * bomUnitCost
                    });
                } catch (error) {
                    console.warn(`Error processing updated item:`, error.message);
                    res.json({
                        ...row,
                        bom_unit_display: row.bom_unit || row.material_unit,
                        purchase_unit_display: row.purchase_unit || row.material_unit,
                        purchase_calculation: null
                    });
                }
            }
            db.close();
        });
    });
});

/**
 * DELETE /api/boms/:bomId/items/:itemId
 * Remove a material from a BOM
 */
router.delete('/:bomId/items/:itemId', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const { bomId, itemId } = req.params;
    const db = await getDatabase();

    const deleteQuery = `
        DELETE FROM bom_items 
        WHERE id = ? AND bom_model_id = ?
    `;

    db.run(deleteQuery, [itemId, bomId], function (err) {
        if (err) {
            console.error('Error deleting BOM item:', err);
            res.status(500).json({ error: 'Failed to delete BOM item' });
        } else if (this.changes === 0) {
            res.status(404).json({ error: 'BOM item not found' });
        } else {
            res.json({ message: 'BOM item deleted successfully' });
        }
        db.close();
    });
});

/**
 * GET /api/boms/:id/cost
 * Calculate total cost for a BOM (simplified endpoint)
 */
router.get('/:id/cost', async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    const query = `
        SELECT 
            COALESCE(SUM(bi.quantity * m.current_cost), 0) as total_cost,
            COUNT(bi.id) as item_count
        FROM bom_items bi
        JOIN materials m ON bi.material_id = m.id
        WHERE bi.bom_model_id = ?
    `;

    db.get(query, [bomId], (err, row) => {
        if (err) {
            console.error('Error calculating BOM cost:', err);
            res.status(500).json({ error: 'Failed to calculate BOM cost' });
        } else {
            res.json({
                total_cost: row.total_cost || 0,
                item_count: row.item_count || 0
            });
        }
        db.close();
    });
});

/**
 * GET /api/boms/:id/cost-calculation
 * Calculate BOM cost with optional historical pricing
 */
router.get('/:id/cost-calculation', async (req, res) => {
    const bomId = req.params.id;
    const { date } = req.query; // Optional date for historical pricing

    const db = await getDatabase();

    let priceQuery;
    let queryParams;

    if (date) {
        // Historical pricing calculation
        priceQuery = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.consumption_unit as material_unit,
                m.bom_unit,
                m.purchase_unit,
                m.purchase_pack_size,
                m.unit_category,
                m.custom_conversions,
                m.description as material_description,
                COALESCE(
                    (SELECT ph.cost 
                     FROM material_price_history ph 
                     WHERE ph.material_id = m.id 
                       AND ph.effective_date <= ? 
                     ORDER BY ph.effective_date DESC 
                     LIMIT 1), 
                    m.current_cost
                ) as material_cost
            FROM bom_items bi
            JOIN materials m ON bi.material_id = m.id
            WHERE bi.bom_model_id = ?
            ORDER BY m.name ASC
        `;
        queryParams = [date, bomId];
    } else {
        // Current pricing calculation
        priceQuery = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.current_cost as material_cost,
                m.consumption_unit as material_unit,
                m.bom_unit,
                m.purchase_unit,
                m.purchase_pack_size,
                m.unit_category,
                m.custom_conversions,
                m.description as material_description
            FROM bom_items bi
            JOIN materials m ON bi.material_id = m.id
            WHERE bi.bom_model_id = ?
            ORDER BY m.name ASC
        `;
        queryParams = [bomId];
    }

    db.all(priceQuery, queryParams, (err, items) => {
        if (err) {
            console.error('Error calculating BOM cost:', err);
            res.status(500).json({ error: 'Failed to calculate BOM cost' });
            db.close();
            return;
        }

        const itemsWithTotals = items.map(item => {
            try {
                const customConversions = JSON.parse(item.custom_conversions || '{}');

                let purchaseCalculation = null;
                if (item.bom_unit && item.purchase_unit && item.purchase_pack_size) {
                    try {
                        purchaseCalculation = calculatePurchaseQuantity(
                            item.quantity,
                            item.bom_unit,
                            item.purchase_unit,
                            item.purchase_pack_size,
                            customConversions
                        );
                    } catch (conversionError) {
                        console.warn(`Unit conversion error for material ${item.material_name}:`, conversionError.message);
                    }
                }

                // Normalize BOM unit cost from purchase-unit price
                let unitsPerPurchaseUnit = 1;
                try {
                    const packMul = Number(item.purchase_pack_size) > 1 ? Number(item.purchase_pack_size) : 1;
                    if (item.purchase_unit && item.material_unit) {
                        if (item.purchase_unit === item.material_unit) {
                            unitsPerPurchaseUnit = packMul;
                        } else {
                            let conv;
                            try {
                                conv = convertUnits(1, item.purchase_unit, item.material_unit, customConversions);
                            } catch (e) {
                                conv = null;
                            }
                            if (typeof conv === 'number' && isFinite(conv) && conv > 0) {
                                unitsPerPurchaseUnit = conv * packMul;
                            } else {
                                unitsPerPurchaseUnit = packMul;
                            }
                        }
                    } else {
                        unitsPerPurchaseUnit = packMul || 1;
                    }
                } catch (convErr) {
                    console.warn(`Cost normalization conversion error for material ${item.material_name}:`, convErr.message);
                    unitsPerPurchaseUnit = Number(item.purchase_pack_size) > 0 ? Number(item.purchase_pack_size) : 1;
                }
                const bomUnitCost = unitsPerPurchaseUnit > 0 ? (item.material_cost / unitsPerPurchaseUnit) : item.material_cost;

                return {
                    ...item,
                    line_total: item.quantity * bomUnitCost,
                    normalized_unit_cost: bomUnitCost,
                    bom_unit_display: formatUnitName(item.material_unit || item.bom_unit, customConversions),
                    purchase_unit_display: formatUnitName(item.purchase_unit || item.material_unit, customConversions),
                    purchase_calculation: purchaseCalculation
                };
            } catch (error) {
                console.warn(`Error processing item ${item.material_name}:`, error.message);
                return {
                    ...item,
                    line_total: item.quantity * item.material_cost,
                    bom_unit_display: item.material_unit,
                    purchase_unit_display: item.material_unit,
                    purchase_calculation: null
                };
            }
        });

        const totalCost = itemsWithTotals.reduce((sum, item) => sum + item.line_total, 0);

        res.json({
            bom_id: bomId,
            calculation_date: date || new Date().toISOString(),
            items: itemsWithTotals,
            total_cost: totalCost,
            item_count: items.length
        });

        db.close();
    });
});

/**
 * GET /api/boms/:id/print
 * Generate PDF report for a specific BOM
 */
router.get('/:id/print', async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    // First get BOM details
    const bomQuery = `
        SELECT * FROM bom_models WHERE id = ?
    `;

    db.get(bomQuery, [bomId], (err, bom) => {
        if (err) {
            console.error('Error fetching BOM:', err);
            res.status(500).json({ error: 'Failed to fetch BOM' });
            db.close();
            return;
        }

        if (!bom) {
            res.status(404).json({ error: 'BOM not found' });
            db.close();
            return;
        }

        // Get BOM items with material details
        const itemsQuery = `
            SELECT 
                bi.*,
                m.name as material_name,
                c.name as category,
                sc.name as subcategory,
                m.current_cost as material_cost,
                m.purchase_unit as material_unit,
                m.description as material_description
            FROM bom_items bi
            JOIN materials m ON bi.material_id = m.id
            LEFT JOIN categories c ON m.category_id = c.id
            LEFT JOIN categories sc ON m.subcategory_id = sc.id
            WHERE bi.bom_model_id = ?
            ORDER BY c.name, sc.name, m.name
        `;

        db.all(itemsQuery, [bomId], (err, items) => {
            if (err) {
                console.error('Error fetching BOM items:', err);
                res.status(500).json({ error: 'Failed to fetch BOM items' });
                db.close();
                return;
            }

            // Calculate totals and format data for PDF
            const itemsWithTotals = items.map(item => {
                const lineTotal = item.quantity * item.material_cost;
                return {
                    ...item,
                    line_total: lineTotal,
                    formatted_cost: `$${item.material_cost.toFixed(2)}`,
                    formatted_quantity: item.quantity.toString(),
                    formatted_total: `$${lineTotal.toFixed(2)}`
                };
            });

            const totalCost = itemsWithTotals.reduce((sum, item) => sum + item.line_total, 0);

            const pdfData = {
                bom: {
                    ...bom,
                    formatted_total_cost: `$${totalCost.toFixed(2)}`,
                    created_date: new Date(bom.created_at).toLocaleDateString(),
                    updated_date: new Date(bom.updated_at).toLocaleDateString()
                },
                items: itemsWithTotals,
                total_cost: totalCost,
                item_count: items.length,
                generated_date: new Date().toLocaleDateString(),
                generated_time: new Date().toLocaleTimeString()
            };

            res.json(pdfData);
            db.close();
        });
    });
});

/**
 * POST /api/boms/bulk-delete
 * Delete multiple BOMs
 */
router.post('/bulk-delete', authenticateToken, checkPermission('boms', 'delete'), auditMiddleware('boms', 'delete'), async (req, res) => {
    const { bomIds } = req.body;

    if (!bomIds || !Array.isArray(bomIds) || bomIds.length === 0) {
        return res.status(400).json({ error: 'BOM IDs array is required' });
    }

    const db = await getDatabase();

    // Check if any BOMs are used in orders
    const placeholders = bomIds.map(() => '?').join(',');
    const checkUsage = `
        SELECT bom_model_id, COUNT(*) as usage_count 
        FROM order_items 
        WHERE bom_model_id IN (${placeholders})
        GROUP BY bom_model_id
    `;

    db.all(checkUsage, bomIds, (err, usageResults) => {
        if (err) {
            console.error('Error checking BOM usage:', err);
            res.status(500).json({ error: 'Failed to check BOM usage' });
            db.close();
            return;
        }

        if (usageResults.length > 0) {
            const usedBomIds = usageResults.map(r => r.bom_model_id);
            res.status(409).json({
                error: 'Cannot delete BOMs that are used in orders',
                usedBomIds: usedBomIds,
                usageDetails: usageResults
            });
            db.close();
            return;
        }

        // Delete BOMs (items will be deleted by CASCADE)
        const deleteQuery = `DELETE FROM bom_models WHERE id IN (${placeholders})`;

        db.run(deleteQuery, bomIds, function (err) {
            if (err) {
                console.error('Error bulk deleting BOMs:', err);
                res.status(500).json({ error: 'Failed to delete BOMs' });
            } else {
                res.json({
                    message: `Successfully deleted ${this.changes} BOMs`,
                    deletedCount: this.changes
                });
            }
            db.close();
        });
    });
});

/**
 * POST /api/boms/bulk-update
 * Update multiple BOMs
 */
router.post('/bulk-update', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const { bomIds, updateData } = req.body;

    if (!bomIds || !Array.isArray(bomIds) || bomIds.length === 0) {
        return res.status(400).json({ error: 'BOM IDs array is required' });
    }

    if (!updateData || Object.keys(updateData).length === 0) {
        return res.status(400).json({ error: 'Update data is required' });
    }

    const db = await getDatabase();

    // Build dynamic update query
    const allowedFields = ['description', 'category', 'image_url', 'technical_drawing_url'];
    const updateFields = [];
    const updateValues = [];

    Object.keys(updateData).forEach(key => {
        if (allowedFields.includes(key) && updateData[key] !== undefined && updateData[key] !== null) {
            updateFields.push(`${key} = ?`);
            updateValues.push(updateData[key]);
        }
    });

    if (updateFields.length === 0) {
        return res.status(400).json({ error: 'No valid fields to update' });
    }

    // Add updated_at timestamp
    updateFields.push('updated_at = CURRENT_TIMESTAMP');

    const placeholders = bomIds.map(() => '?').join(',');
    const updateQuery = `
        UPDATE bom_models 
        SET ${updateFields.join(', ')}
        WHERE id IN (${placeholders})
    `;

    const queryParams = [...updateValues, ...bomIds];

    db.run(updateQuery, queryParams, function (err) {
        if (err) {
            console.error('Error bulk updating BOMs:', err);
            res.status(500).json({ error: 'Failed to update BOMs' });
        } else {
            res.json({
                message: `Successfully updated ${this.changes} BOMs`,
                updatedCount: this.changes
            });
        }
        db.close();
    });
});

/**
 * POST /api/boms/bulk-export
 * Export multiple BOMs data
 */
router.post('/bulk-export', authenticateToken, checkPermission('boms', 'export'), auditMiddleware('boms', 'export'), async (req, res) => {
    const { bomIds, format = 'json' } = req.body;

    if (!bomIds || !Array.isArray(bomIds) || bomIds.length === 0) {
        return res.status(400).json({ error: 'BOM IDs array is required' });
    }

    const db = await getDatabase();

    const placeholders = bomIds.map(() => '?').join(',');
    const query = `
        SELECT 
            bm.*,
            COUNT(bi.id) as item_count,
            COALESCE(SUM(bi.quantity * m.current_cost), 0) as total_cost
        FROM bom_models bm
        LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
        LEFT JOIN materials m ON bi.material_id = m.id
        WHERE bm.id IN (${placeholders})
        GROUP BY bm.id
        ORDER BY bm.name ASC
    `;

    db.all(query, bomIds, (err, boms) => {
        if (err) {
            console.error('Error fetching BOMs for export:', err);
            res.status(500).json({ error: 'Failed to fetch BOMs for export' });
            db.close();
            return;
        }

        if (format === 'csv') {
            // Convert to CSV format
            const csvHeaders = ['ID', 'Name', 'Description', 'Category', 'Item Count', 'Total Cost', 'Created At', 'Updated At'];
            const csvRows = boms.map(bom => [
                bom.id,
                bom.name,
                bom.description || '',
                bom.category || '',
                bom.item_count,
                bom.total_cost.toFixed(2),
                bom.created_at,
                bom.updated_at
            ]);

            const csvContent = [csvHeaders, ...csvRows]
                .map(row => row.map(field => `"${field}"`).join(','))
                .join('\n');

            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="boms_export_${Date.now()}.csv"`);
            res.send(csvContent);
        } else {
            // Return JSON format
            res.json({
                exportedCount: boms.length,
                exportDate: new Date().toISOString(),
                boms: boms
            });
        }

        db.close();
    });
});

/**
 * GET /api/boms/:id/versions
 * Get all versions of a specific BOM
 */
router.get('/:id/versions', async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    const query = `
        SELECT 
            bv.*,
            COUNT(bvi.id) as item_count
        FROM bom_versions bv
        LEFT JOIN bom_version_items bvi ON bv.id = bvi.version_id
        WHERE bv.bom_id = ?
        GROUP BY bv.id
        ORDER BY bv.version_number DESC
    `;

    db.all(query, [bomId], (err, versions) => {
        if (err) {
            console.error('Error fetching BOM versions:', err);
            res.status(500).json({ error: 'Failed to fetch BOM versions' });
        } else {
            res.json(versions);
        }
        db.close();
    });
});

/**
 * GET /api/boms/:id/versions/:versionNumber
 * Get a specific version of a BOM with its items
 */
router.get('/:id/versions/:versionNumber', async (req, res) => {
    const { id: bomId, versionNumber } = req.params;
    const db = await getDatabase();

    db.serialize(() => {
        // Get version info
        db.get(`
            SELECT * FROM bom_versions 
            WHERE bom_id = ? AND version_number = ?
        `, [bomId, versionNumber], (err, version) => {
            if (err) {
                console.error('Error fetching BOM version:', err);
                res.status(500).json({ error: 'Failed to fetch BOM version' });
                db.close();
                return;
            }

            if (!version) {
                res.status(404).json({ error: 'BOM version not found' });
                db.close();
                return;
            }

            // Get version items
            db.all(`
                SELECT 
                    bvi.*,
                    m.name as current_material_name,
                    m.current_cost as current_material_cost,
                    c.name as category,
                    sc.name as subcategory
                FROM bom_version_items bvi
                LEFT JOIN materials m ON bvi.material_id = m.id
                LEFT JOIN categories c ON m.category_id = c.id
                LEFT JOIN categories sc ON m.subcategory_id = sc.id
                WHERE bvi.bom_id = ? AND bvi.version_number = ?
                ORDER BY bvi.material_name
            `, [bomId, versionNumber], (err, items) => {
                if (err) {
                    console.error('Error fetching version items:', err);
                    res.status(500).json({ error: 'Failed to fetch version items' });
                } else {
                    res.json({
                        ...version,
                        items: items || []
                    });
                }
                db.close();
            });
        });
    });
});

/**
 * POST /api/boms/:id/versions
 * Create a new version of a BOM
 */
router.post('/:id/versions', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = req.params.id;
    const { changeNotes, createdBy = 'system' } = req.body;
    const db = await getDatabase();

    db.serialize(() => {
        // Get current BOM data
        db.get('SELECT * FROM bom_models WHERE id = ?', [bomId], (err, currentBom) => {
            if (err) {
                console.error('Error fetching current BOM:', err);
                res.status(500).json({ error: 'Failed to fetch current BOM' });
                db.close();
                return;
            }

            if (!currentBom) {
                res.status(404).json({ error: 'BOM not found' });
                db.close();
                return;
            }

            // Get next version number
            db.get(`
                SELECT MAX(version_number) as max_version 
                FROM bom_versions 
                WHERE bom_id = ?
            `, [bomId], (err, result) => {
                if (err) {
                    console.error('Error getting max version:', err);
                    res.status(500).json({ error: 'Failed to get version number' });
                    db.close();
                    return;
                }

                const nextVersion = (result.max_version || 0) + 1;

                // Update current BOM version number and mark as current
                db.run(`
                    UPDATE bom_models 
                    SET version_number = ?, 
                        is_current_version = 1,
                        change_notes = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [nextVersion, changeNotes, bomId], function (err) {
                    if (err) {
                        console.error('Error updating BOM version:', err);
                        res.status(500).json({ error: 'Failed to update BOM version' });
                        db.close();
                        return;
                    }

                    // Create version snapshot
                    db.run(`
                        INSERT INTO bom_versions (
                            bom_id, version_number, name, description, 
                            image_url, technical_drawing_url, created_by, 
                            change_notes, change_type
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'update')
                    `, [
                        bomId, nextVersion, currentBom.name, currentBom.description,
                        currentBom.image_url, currentBom.technical_drawing_url,
                        createdBy, changeNotes
                    ], function (err) {
                        if (err) {
                            console.error('Error creating version snapshot:', err);
                            res.status(500).json({ error: 'Failed to create version snapshot' });
                            db.close();
                            return;
                        }

                        const versionId = this.lastID;

                        // Create version items snapshot
                        db.run(`
                            INSERT INTO bom_version_items (
                                version_id, bom_id, version_number, material_id, 
                                material_name, quantity, unit_cost, total_cost, notes
                            )
                            SELECT 
                                ? as version_id,
                                bi.bom_model_id as bom_id,
                                ? as version_number,
                                bi.material_id,
                                m.name as material_name,
                                bi.quantity,
                                m.current_cost as unit_cost,
                                (bi.quantity * m.current_cost) as total_cost,
                                bi.notes
                            FROM bom_items bi
                            JOIN materials m ON bi.material_id = m.id
                            WHERE bi.bom_model_id = ?
                        `, [versionId, nextVersion, bomId], function (err) {
                            if (err) {
                                console.error('Error creating version items:', err);
                                res.status(500).json({ error: 'Failed to create version items' });
                            } else {
                                res.json({
                                    message: 'New BOM version created successfully',
                                    versionNumber: nextVersion,
                                    versionId: versionId
                                });
                            }
                            db.close();
                        });
                    });
                });
            });
        });
    });
});

/**
 * GET /api/boms/:id/versions/:v1/compare/:v2
 * Compare two versions of a BOM
 */
router.get('/:id/versions/:v1/compare/:v2', async (req, res) => {
    const { id: bomId, v1: version1, v2: version2 } = req.params;
    const db = await getDatabase();

    db.serialize(() => {
        // Get both versions
        const getVersionQuery = `
            SELECT 
                bv.*,
                GROUP_CONCAT(
                    bvi.material_name || '|' || 
                    bvi.quantity || '|' || 
                    bvi.unit_cost || '|' || 
                    bvi.total_cost || '|' || 
                    COALESCE(bvi.notes, ''), '||'
                ) as items_data
            FROM bom_versions bv
            LEFT JOIN bom_version_items bvi ON bv.id = bvi.version_id
            WHERE bv.bom_id = ? AND bv.version_number = ?
            GROUP BY bv.id
        `;

        db.get(getVersionQuery, [bomId, version1], (err, ver1) => {
            if (err) {
                console.error('Error fetching version 1:', err);
                res.status(500).json({ error: 'Failed to fetch version 1' });
                db.close();
                return;
            }

            db.get(getVersionQuery, [bomId, version2], (err, ver2) => {
                if (err) {
                    console.error('Error fetching version 2:', err);
                    res.status(500).json({ error: 'Failed to fetch version 2' });
                    db.close();
                    return;
                }

                if (!ver1 || !ver2) {
                    res.status(404).json({ error: 'One or both versions not found' });
                    db.close();
                    return;
                }

                // Parse items data
                const parseItems = (itemsData) => {
                    if (!itemsData) return [];
                    return itemsData.split('||').filter(item => item).map(item => {
                        const [name, quantity, unitCost, totalCost, notes] = item.split('|');
                        return { name, quantity: parseFloat(quantity), unitCost: parseFloat(unitCost), totalCost: parseFloat(totalCost), notes };
                    });
                };

                const items1 = parseItems(ver1.items_data);
                const items2 = parseItems(ver2.items_data);

                // Calculate differences
                const comparison = {
                    version1: { ...ver1, items: items1 },
                    version2: { ...ver2, items: items2 },
                    differences: {
                        basic: {},
                        items: {
                            added: [],
                            removed: [],
                            modified: []
                        }
                    }
                };

                // Basic field differences
                ['name', 'description', 'image_url', 'technical_drawing_url'].forEach(field => {
                    if (ver1[field] !== ver2[field]) {
                        comparison.differences.basic[field] = {
                            old: ver1[field],
                            new: ver2[field]
                        };
                    }
                });

                // Item differences
                const items1Map = new Map(items1.map(item => [item.name, item]));
                const items2Map = new Map(items2.map(item => [item.name, item]));

                // Find added items
                items2.forEach(item => {
                    if (!items1Map.has(item.name)) {
                        comparison.differences.items.added.push(item);
                    }
                });

                // Find removed items
                items1.forEach(item => {
                    if (!items2Map.has(item.name)) {
                        comparison.differences.items.removed.push(item);
                    }
                });

                // Find modified items
                items1.forEach(item1 => {
                    const item2 = items2Map.get(item1.name);
                    if (item2 && (item1.quantity !== item2.quantity || item1.unitCost !== item2.unitCost)) {
                        comparison.differences.items.modified.push({
                            name: item1.name,
                            old: item1,
                            new: item2
                        });
                    }
                });

                res.json(comparison);
                db.close();
            });
        });
    });
});

/**
 * POST /api/boms/:id/rollback/:versionNumber
 * Rollback BOM to a specific version
 */
router.post('/:id/rollback/:versionNumber', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const { id: bomId, versionNumber } = req.params;
    const { createdBy = 'system', changeNotes = 'Rollback to version ' + versionNumber } = req.body;
    const db = await getDatabase();

    db.serialize(() => {
        // Get the version to rollback to
        db.get(`
            SELECT * FROM bom_versions 
            WHERE bom_id = ? AND version_number = ?
        `, [bomId, versionNumber], (err, targetVersion) => {
            if (err) {
                console.error('Error fetching target version:', err);
                res.status(500).json({ error: 'Failed to fetch target version' });
                db.close();
                return;
            }

            if (!targetVersion) {
                res.status(404).json({ error: 'Target version not found' });
                db.close();
                return;
            }

            // Get target version items
            db.all(`
                SELECT * FROM bom_version_items 
                WHERE bom_id = ? AND version_number = ?
            `, [bomId, versionNumber], (err, targetItems) => {
                if (err) {
                    console.error('Error fetching target items:', err);
                    res.status(500).json({ error: 'Failed to fetch target items' });
                    db.close();
                    return;
                }

                // Update current BOM with target version data
                db.run(`
                    UPDATE bom_models 
                    SET name = ?, description = ?, image_url = ?, technical_drawing_url = ?,
                        change_notes = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [
                    targetVersion.name, targetVersion.description,
                    targetVersion.image_url, targetVersion.technical_drawing_url,
                    changeNotes, bomId
                ], function (err) {
                    if (err) {
                        console.error('Error updating BOM:', err);
                        res.status(500).json({ error: 'Failed to update BOM' });
                        db.close();
                        return;
                    }

                    // Clear current BOM items
                    db.run('DELETE FROM bom_items WHERE bom_model_id = ?', [bomId], (err) => {
                        if (err) {
                            console.error('Error clearing BOM items:', err);
                            res.status(500).json({ error: 'Failed to clear BOM items' });
                            db.close();
                            return;
                        }

                        // Insert target version items
                        if (targetItems.length > 0) {
                            const insertPromises = targetItems.map(item => {
                                return new Promise((resolve, reject) => {
                                    db.run(`
                                        INSERT INTO bom_items (bom_model_id, material_id, quantity, notes)
                                        VALUES (?, ?, ?, ?)
                                    `, [bomId, item.material_id, item.quantity, item.notes], (err) => {
                                        if (err) reject(err);
                                        else resolve();
                                    });
                                });
                            });

                            Promise.all(insertPromises)
                                .then(() => {
                                    // Create new version for the rollback
                                    createNewVersionAfterRollback();
                                })
                                .catch(err => {
                                    console.error('Error inserting rollback items:', err);
                                    res.status(500).json({ error: 'Failed to insert rollback items' });
                                    db.close();
                                });
                        } else {
                            createNewVersionAfterRollback();
                        }

                        function createNewVersionAfterRollback() {
                            // Get next version number and create new version
                            db.get(`
                                SELECT MAX(version_number) as max_version 
                                FROM bom_versions WHERE bom_id = ?
                            `, [bomId], (err, result) => {
                                if (err) {
                                    console.error('Error getting max version:', err);
                                    res.status(500).json({ error: 'Failed to get version number' });
                                    db.close();
                                    return;
                                }

                                const nextVersion = (result.max_version || 0) + 1;

                                // Update BOM version number
                                db.run(`
                                    UPDATE bom_models 
                                    SET version_number = ? 
                                    WHERE id = ?
                                `, [nextVersion, bomId], (err) => {
                                    if (err) {
                                        console.error('Error updating BOM version number:', err);
                                    }

                                    res.json({
                                        message: `Successfully rolled back to version ${versionNumber}`,
                                        newVersionNumber: nextVersion,
                                        rolledBackToVersion: versionNumber
                                    });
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
 * GET /api/boms/:id/changelog
 * Get change log for a BOM
 */
router.get('/:id/changelog', async (req, res) => {
    const bomId = req.params.id;
    const db = await getDatabase();

    const query = `
        SELECT 
            bcl.*,
            bv.name as version_name
        FROM bom_change_log bcl
        LEFT JOIN bom_versions bv ON bcl.bom_id = bv.bom_id AND bcl.version_number = bv.version_number
        WHERE bcl.bom_id = ?
        ORDER BY bcl.changed_at DESC, bcl.version_number DESC
    `;

    db.all(query, [bomId], (err, changelog) => {
        if (err) {
            console.error('Error fetching changelog:', err);
            res.status(500).json({ error: 'Failed to fetch changelog' });
        } else {
            res.json(changelog);
        }
        db.close();
    });
});

/**
 * POST /api/boms/validate-import
 * Validate BOM PDF before import
 * Returns analysis of missing materials and mismatches/variances
 */
const multer = require('multer');
const upload = multer({ dest: 'uploads/' });
const { PDFParse } = require('pdf-parse');
const fs = require('fs');

router.post('/validate-import', authenticateToken, checkPermission('boms', 'create'), upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    try {
        const dataBuffer = fs.readFileSync(req.file.path);
        const parser = new PDFParse({ data: dataBuffer });
        const pdfData = await parser.getText();
        const text = pdfData.text;

        const db = await getDatabase();

        const lines = text.split('\n');
        const sectionMap = { 'Vanity': [], 'Mirror': [], 'Wash Basin': [] };
        let activeSection = 'Vanity';
        let headerCount = 0;

        // Same parsing logic as import
        const units = ['Sheet', 'Meter', 'Gram', 'Piece', 'Pieces', 'Pcs', '1Hour', 'Hour', 'Hours', 'KG', 'Kg', 'Kgs', 'PKG', 'Pack', 'Packs', 'Box', 'Boxes', 'Set', 'Sets', 'Pair', 'Pairs', 'Gallon', 'Liter', 'Litre', 'Bag', 'Bags', 'Roll', 'Rolls', 'M2', 'M', 'Tube', 'Tubes', 'Can', 'Cans', 'Bottle', 'Bottles'];
        const shortUnits = ['m', 'g', 'kg', 'pcs', 'm2', 'l'];

        for (const line of lines) {
            // Header detection
            if (line.includes('Code') && line.includes('Item')) {
                headerCount++;
                if (headerCount === 1) activeSection = 'Vanity';
                else if (headerCount === 2) activeSection = 'Mirror';
                else if (headerCount === 3) activeSection = 'Wash Basin';
                continue;
            }

            const match = line.match(/^(\d{5})\s+(.*)/);
            if (match) {
                const code = match[1];
                const parts = line.trim().split(/\s+/);

                // Need at least Code, Name, Qty, Price (4 parts minimum)
                if (parts.length < 4) continue;

                let unitIndex = -1;
                let foundUnit = '';

                // Search for unit from right to left
                // Limit search to not include the last 2 items (Price, Total) usually
                for (let i = parts.length - 2; i >= 2; i--) {
                    const part = parts[i];
                    const isShort = shortUnits.includes(part.toLowerCase().replace('.', ''));
                    // Logic: Match if in units list. Strict match for short units.
                    const isMatch = units.some(u => {
                        if (shortUnits.includes(u.toLowerCase())) {
                            return part.toLowerCase() === u.toLowerCase();
                        }
                        return part.toLowerCase().includes(u.toLowerCase());
                    });

                    if (isMatch) {
                        unitIndex = i;
                        foundUnit = parts[i];
                        break;
                    }
                }

                if (unitIndex !== -1) {
                    const qtyStr = parts[unitIndex - 1];
                    const qty = parseFloat(qtyStr);
                    // Name is parts between Code (0) and Qty (unitIndex - 1)
                    const name = parts.slice(1, unitIndex - 1).join(' ');

                    // Price is usually at unitIndex + 2 (Unit <Size> Price) OR unitIndex + 1 (Unit Price)
                    let price = 0;
                    // Find first number look-alike after unit
                    for (let j = unitIndex + 1; j < parts.length; j++) {
                        // Check if it's a price (has dots/commas and is not a size like 122*280)
                        if (/[\d,\.]+/.test(parts[j]) && !parts[j].includes('*') && !parts[j].includes('-')) {
                            // Heuristic: Price is distinct from Size
                            // We assume the first valid number after unit is price, 
                            // UNLESS it's the very last one (Total) and there was one before it.
                            // But usually: Unit Size Price Total
                            price = parseFloat(parts[j].replace(/,/g, ''));
                            // If we found a price, and there are more tokens, assume this is Unit Price.
                            if (j < parts.length - 1) break;
                            // If this is the last token, it might be Total. 
                            // But if only 1 number after Unit, is it Price or Total? 
                            // Usually Price.
                        }
                    }

                    if (name && !isNaN(qty)) {
                        sectionMap[activeSection].push({ code, name, qty, unit: foundUnit, price });
                    }
                } else {
                    // Fallback: Parsing from Right (No Unit Found)
                    // Assume structure: Code ... Name ... Qty ... (Unit?) ... Price Total
                    let numericIndices = [];
                    for (let k = parts.length - 1; k >= 1; k--) {
                        if (/^[\d,]+\.?\d*$/.test(parts[k])) {
                            numericIndices.push(k);
                        }
                    }

                    // We expect at least Price, Total, Qty -> 3 numbers
                    if (numericIndices.length >= 2) {
                        // Assume last is Total, 2nd last is Price
                        // Indices are reversed in our list: [TotalIdx, PriceIdx, QtyIdx...]
                        const priceIdx = numericIndices[1];
                        const price = parseFloat(parts[priceIdx].replace(/,/g, '')) || 0;

                        // Identify Qty
                        if (numericIndices.length >= 3) {
                            const qtyIdx = numericIndices[2];
                            const qty = parseFloat(parts[qtyIdx]);
                            if (!isNaN(qty)) {
                                const name = parts.slice(1, qtyIdx).join(' ');
                                const unitGuess = (qtyIdx + 1 < priceIdx) ? parts[qtyIdx + 1] : 'Count';

                                if (name) {
                                    sectionMap[activeSection].push({ code, name, qty, unit: unitGuess, price });
                                    continue; // Done
                                }
                            }
                        }

                        // If logic failed but we have price and name...
                        // Try simpler assumption: Name is everything until the 3rd to last token?
                        // Risky. Let's rely on the numeric search logic above.
                    }
                }
            }
        }

        const report = {
            previewBoms: [],
            missingMaterials: [],
            mismatches: []
        };

        const uniqueMissingCodes = new Set();

        // Analyze Findings
        for (const [bomNameSuffix, items] of Object.entries(sectionMap)) {
            if (items.length === 0) continue;

            const bomName = `Giza 55 - ${bomNameSuffix}`;
            const previewItems = [];

            for (const item of items) {
                // Check if material exists
                const existingMaterial = await new Promise((resolve) => {
                    db.get('SELECT * FROM materials WHERE code = ?', [item.code], (err, row) => resolve(row));
                });

                let status = 'OK';
                let mismatchDetails = null;

                if (!existingMaterial) {
                    // Try fallback by name
                    const existingByName = await new Promise((resolve) => {
                        db.get('SELECT * FROM materials WHERE name = ?', [item.name], (err, row) => resolve(row));
                    });

                    if (existingByName) {
                        status = 'Found by Name';
                        // Check for variances
                        if (existingByName.consumption_unit?.toLowerCase() !== item.unit?.toLowerCase()) {
                            report.mismatches.push({
                                item: item.name,
                                issue: 'Unit Mismatch',
                                details: `PDF: ${item.unit} vs DB: ${existingByName.consumption_unit}`,
                                code: item.code
                            });
                        }
                    } else {
                        status = 'Missing';
                        if (!uniqueMissingCodes.has(item.code)) {
                            uniqueMissingCodes.add(item.code);
                            report.missingMaterials.push({
                                code: item.code,
                                name: item.name,
                                unit: item.unit,
                                price: item.price
                            });
                        }
                    }
                } else {
                    // Exists strictly by code
                    // Check for price variance (e.g. > 10%)
                    const dbPrice = existingMaterial.current_cost || 0;
                    const pdfPrice = item.price || 0;
                    const diff = Math.abs(dbPrice - pdfPrice);

                    // Simple logic: if difference is significant matches the case discussed (pieces vs packs)
                    // e.g. DB is 2.00, PDF is 110.00 -> huge variance
                    if (dbPrice > 0 && diff > (dbPrice * 0.5)) {
                        report.mismatches.push({
                            item: item.name,
                            issue: 'Price Variance',
                            details: `PDF Price: $${pdfPrice} vs DB Cost: $${dbPrice}. This might indicate a Unit/Pack size mismatch.`,
                            code: item.code
                        });
                    } else if (existingMaterial.consumption_unit?.toLowerCase() !== item.unit?.toLowerCase()) {
                        report.mismatches.push({
                            item: item.name,
                            issue: 'Unit Mismatch',
                            details: `PDF: ${item.unit} vs DB: ${existingMaterial.consumption_unit}`,
                            code: item.code
                        });
                    }
                }

                previewItems.push({
                    ...item,
                    status
                });
            }
            report.previewBoms.push({ name: bomName, items: previewItems });
        }

        fs.unlinkSync(req.file.path);
        res.json(report);

    } catch (error) {
        console.error('Validation Error:', error);
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        res.status(500).json({ error: 'Failed to validate PDF file' });
    }
});

/**
 * POST /api/boms/import-pdf
 * Import BOMs from a PDF file (Giza 55 format)
 */


router.post('/import-pdf', authenticateToken, checkPermission('boms', 'create'), upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    try {
        const dataBuffer = fs.readFileSync(req.file.path);
        const parser = new PDFParse({ data: dataBuffer });
        const pdfData = await parser.getText();
        const text = pdfData.text;

        const db = await getDatabase();

        const lines = text.split('\n');
        const sections = [];
        let currentSection = null;
        let currentItems = [];

        // Helper to identify section headers or relevant lines
        // Based on Giza 55 PDF: 
        // "Vanity" appears, then items. "Mirror" appears, then items. "Wash Basin" appears...
        // Items lines look like: Code Item Quantity Unit Size U.Price T.price
        // Example line: 10017 Nlam MDF 18mm 741 0.285714286 Sheet 122*280 1,855.00 5

        // Simple state machine
        let sectionName = 'Vanity'; // Default start? The PDF seems to start with Vanity items implicitly or explicitly?
        // Looking at the log: 
        // 14:56:24 02/02/2026 1
        // Code Item Quantity ...
        // ... items ...
        // 1,172.92 (Total)
        // Code Item ... (New Header for Mirror usually?)
        // ... items ...

        // Actually, the structure seems to be: 
        // - Section 1 (Implicitly Vanity?)
        // - Section 2 (Mirror?)
        // - Section 3 (Wash Basin?)
        // The PDF text log shows:
        // "40005 Mirror 4mm..." -> potentially Mirror section
        // "70004 Wash Basin 55..." -> Wash Basin section

        // Let's refine the parsing strategy.
        // We can look for specific items to detect section starts if headers aren't clear, 
        // OR we can assume order: Vanity -> Mirror -> Wash Basin based on the prompt "Vanity, Mirror, and Washbasin".

        // Parsing logic:
        const items = [];
        const sectionMap = {
            'Vanity': [],
            'Mirror': [],
            'Wash Basin': []
        };

        let activeSection = 'Vanity';

        // Regex to match item lines roughly: Code (number) ... 
        // Example: 10017 Nlam ...
        const itemRegex = /^(\d{5})\s+(.+?)\s+([\d\.]+)\s+(.*?)\s+([\d\.\*]+|-)\s+([\d,]+\.?\d*)\s+([\d,]+\.?\d*)/;

        // We know '40005' starts Mirror in the sample likely, and '70004' is Wash Basin.
        // But better to detect "Code Item" headers again to switch sections?
        // First "Code Item..." -> Vanity
        // Second "Code Item..." -> Mirror
        // Third "Code Item..." -> Wash Basin

        let headerCount = 0;

        const units = ['Sheet', 'Meter', 'Gram', 'Piece', 'Pieces', 'Pcs', '1Hour', 'Hour', 'Hours', 'KG', 'Kg', 'Kgs', 'PKG', 'Pack', 'Packs', 'Box', 'Boxes', 'Set', 'Sets', 'Pair', 'Pairs', 'Gallon', 'Liter', 'Litre', 'Bag', 'Bags', 'Roll', 'Rolls', 'M2', 'M', 'Tube', 'Tubes', 'Can', 'Cans', 'Bottle', 'Bottles'];
        const shortUnits = ['m', 'g', 'kg', 'pcs', 'm2', 'l'];

        for (const line of lines) {
            // Header detection
            if (line.includes('Code') && line.includes('Item')) {
                headerCount++;
                if (headerCount === 1) activeSection = 'Vanity';
                else if (headerCount === 2) activeSection = 'Mirror';
                else if (headerCount === 3) activeSection = 'Wash Basin';
                continue;
            }

            const match = line.match(/^(\d{5})\s+(.*)/);
            if (match) {
                const code = match[1];
                const parts = line.trim().split(/\s+/);

                // Need at least Code, Name, Qty, Price (4 parts minimum)
                if (parts.length < 4) continue;

                let unitIndex = -1;
                let foundUnit = '';

                // Search for unit from right to left
                for (let i = parts.length - 2; i >= 2; i--) {
                    const part = parts[i];
                    // Logic: Match if in units list. Strict match for short units.
                    const isMatch = units.some(u => {
                        if (shortUnits.includes(u.toLowerCase())) {
                            return part.toLowerCase() === u.toLowerCase();
                        }
                        return part.toLowerCase().includes(u.toLowerCase());
                    });

                    if (isMatch) {
                        unitIndex = i;
                        foundUnit = parts[i];
                        break;
                    }
                }

                if (unitIndex !== -1) {
                    const qtyStr = parts[unitIndex - 1];
                    const qty = parseFloat(qtyStr);
                    const name = parts.slice(1, unitIndex - 1).join(' ');

                    let price = 0;
                    for (let j = unitIndex + 1; j < parts.length; j++) {
                        if (/[\d,\.]+/.test(parts[j]) && !parts[j].includes('*') && !parts[j].includes('-')) {
                            price = parseFloat(parts[j].replace(/,/g, ''));
                            if (j < parts.length - 1) break;
                        }
                    }

                    if (name && !isNaN(qty)) {
                        sectionMap[activeSection].push({ code, name, qty, unit: foundUnit, price });
                    }
                } else {
                    // Fallback: Parsing from Right (No Unit Found)
                    let numericIndices = [];
                    for (let k = parts.length - 1; k >= 1; k--) {
                        if (/^[\d,]+\.?\d*$/.test(parts[k])) {
                            numericIndices.push(k);
                        }
                    }

                    if (numericIndices.length >= 2) {
                        const priceIdx = numericIndices[1];
                        const price = parseFloat(parts[priceIdx].replace(/,/g, '')) || 0;

                        if (numericIndices.length >= 3) {
                            const qtyIdx = numericIndices[2];
                            const qty = parseFloat(parts[qtyIdx]);
                            if (!isNaN(qty)) {
                                const name = parts.slice(1, qtyIdx).join(' ');
                                const unitGuess = (qtyIdx + 1 < priceIdx) ? parts[qtyIdx + 1] : 'Count';

                                if (name) {
                                    sectionMap[activeSection].push({ code, name, qty, unit: unitGuess, price });
                                }
                            }
                        }
                    }
                }
            }
        }

        const results = [];

        // Process each section
        for (const [bomNameSuffix, items] of Object.entries(sectionMap)) {
            if (items.length === 0) continue;

            const bomName = `Giza 55 - ${bomNameSuffix}`;

            // 1. Create/Get BOM Model
            // Check if exists?
            let bomId;
            const existingBom = await new Promise((resolve) => {
                db.get('SELECT id FROM bom_models WHERE name = ?', [bomName], (err, row) => resolve(row));
            });

            if (existingBom) {
                bomId = existingBom.id;
                // Optionally clear items? Let's just add new ones or update. 
                // For "Import", maybe clear old ones is safer to avoid dupes?
                // Let's delete existing items for this BOM to ensure clean state matching the PDF
                await new Promise((resolve) => {
                    db.run('DELETE FROM bom_items WHERE bom_model_id = ?', [bomId], () => resolve());
                });
            } else {
                bomId = await new Promise((resolve, reject) => {
                    db.run('INSERT INTO bom_models (name, description, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)',
                        [bomName, `Imported from PDF`],
                        function (err) {
                            if (err) reject(err);
                            else resolve(this.lastID);
                        }
                    );
                });
            }

            let itemCount = 0;

            // 2. Process Items
            for (const item of items) {
                // Find or Create Material
                let materialId;
                const existingMaterial = await new Promise((resolve) => {
                    db.get('SELECT id, current_cost FROM materials WHERE code = ?', [item.code], (err, row) => resolve(row));
                });

                if (existingMaterial) {
                    materialId = existingMaterial.id;
                    // Optionally update price?
                    // if (Math.abs(existingMaterial.current_cost - item.price) > 0.01) ...
                } else {
                    // Try by name fallback?
                    const existingByName = await new Promise((resolve) => {
                        db.get('SELECT id FROM materials WHERE name = ?', [item.name], (err, row) => resolve(row));
                    });

                    if (existingByName) {
                        // Update code?
                        materialId = existingByName.id;
                        await new Promise((resolve) => {
                            db.run('UPDATE materials SET code = ? WHERE id = ?', [item.code, materialId], () => resolve());
                        });
                    } else {
                        // Create New Material
                        materialId = await new Promise((resolve, reject) => {
                            db.run(`INSERT INTO materials (
                                name, code, consumption_unit, purchase_unit, current_cost, 
                                unit_category, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
                                [item.name, item.code, item.unit, item.unit, item.price, 'COUNT'], // Default category
                                function (err) {
                                    if (err) reject(err);
                                    else resolve(this.lastID);
                                });
                        });
                    }
                }

                // 3. Add to BOM
                await new Promise((resolve) => {
                    db.run('INSERT INTO bom_items (bom_model_id, material_id, quantity) VALUES (?, ?, ?)',
                        [bomId, materialId, item.qty],
                        (err) => {
                            if (!err) itemCount++;
                            resolve();
                        }
                    );
                });
            }
            results.push({ name: bomName, items: itemCount });
        }

        // Cleanup uploaded file
        fs.unlinkSync(req.file.path);

        res.json({ message: 'Import successful', created_boms: results });

    } catch (error) {
        console.error('PDF Import Error:', error);
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        res.status(500).json({ error: 'Failed to process PDF file' });
    }
});

module.exports = router;
router.post('/:id/eco', authenticateToken, checkPermission('eco', 'update'), auditMiddleware('eco', 'update'), validateBody({
    change_notes: { required: false, type: 'string' },
    effectivity_date: { required: false, type: 'string' }
}), async (req, res) => {
    const db = await getDatabase();
    const bomId = Number(req.params.id);
    const { change_notes, effectivity_date } = req.body || {};
    db.run(`INSERT INTO bom_eco (bom_id, change_notes, effectivity_date, status, created_by) VALUES (?, ?, ?, 'PROPOSED', NULL)`, [bomId, change_notes || null, effectivity_date || null], function (e) {
        if (e) { db.close(); return res.status(500).json({ error: 'Failed to propose ECO' }); }
        const ecoId = this.lastID;
        db.close();
        res.status(201).json({ id: ecoId });
    });
});

router.get('/:id/compare/:version', authenticateToken, checkPermission('eco', 'read'), auditMiddleware('eco', 'read'), async (req, res) => {
    const db = await getDatabase();
    const bomId = Number(req.params.id);
    const version = Number(req.params.version);
    const currentQ = `SELECT bi.material_id, bi.quantity FROM bom_items bi WHERE bi.bom_model_id = ? ORDER BY bi.material_id`;
    const versionQ = `SELECT snapshot FROM bom_versions WHERE bom_id = ? AND version_no = ?`;
    db.all(currentQ, [bomId], (err, cur) => {
        if (err) { db.close(); return res.status(500).json({ error: 'Failed to load current BOM' }); }
        db.get(versionQ, [bomId, version], (e2, vrow) => {
            if (e2) { db.close(); return res.status(500).json({ error: 'Failed to load version' }); }
            const vs = vrow && vrow.snapshot ? JSON.parse(vrow.snapshot) : [];
            db.close();
            res.json({ current: cur || [], version: vs || [] });
        });
    });
});

router.post('/:id/approve-eco', authenticateToken, checkPermission('eco', 'approve'), auditMiddleware('eco', 'approve'), validateBody({
    change_notes: { required: false, type: 'string' }
}), async (req, res) => {
    const db = await getDatabase();
    const bomId = Number(req.params.id);
    const curItemsQ = `SELECT material_id, quantity FROM bom_items WHERE bom_model_id = ? ORDER BY material_id`;
    db.all(curItemsQ, [bomId], (err, items) => {
        if (err) { db.close(); return res.status(500).json({ error: 'Failed to load BOM items' }); }
        const snap = JSON.stringify(items || []);
        const verQ = `SELECT COALESCE(MAX(version_no),0)+1 as next_ver FROM bom_versions WHERE bom_id = ?`;
        db.get(verQ, [bomId], (e2, r) => {
            if (e2) { db.close(); return res.status(500).json({ error: 'Failed to compute version' }); }
            const nextVer = r?.next_ver || 1;
            db.run(`INSERT INTO bom_versions (bom_id, version_no, snapshot, created_by) VALUES (?, ?, ?, NULL)`, [bomId, nextVer, snap], function (e3) {
                if (e3) { db.close(); return res.status(500).json({ error: 'Failed to create version' }); }
                db.run(`UPDATE bom_eco SET status = 'APPROVED', updated_at = CURRENT_TIMESTAMP WHERE bom_id = ? AND status = 'PROPOSED'`, [bomId], (e4) => {
                    db.close();
                    if (e4) return res.status(500).json({ error: 'Failed to update ECO status' });
                    res.json({ version_no: nextVer });
                });
            });
        });
    });
});


// ==========================================
// BOM OPERATIONS (Non-Material Costs: Labor, Machine, Overhead)
// Each response includes accounting_hint showing where the cost goes in accounting
// ==========================================

const OPERATION_ACCOUNTING_HINTS = {
    LABOR: 'Debit: Direct Labor Expense (6200) â†’ flows into BOM cost â†’ COGS on invoice post',
    MACHINE: 'Debit: Manufacturing Overhead (6300) â†’ tagged to machine cost center â†’ flows into BOM cost â†’ COGS',
    OVERHEAD: 'Debit: Manufacturing Overhead (6300) â†’ allocated across production â†’ flows into BOM cost â†’ COGS'
};

function enrichOp(op) {
    let effectiveCost = Number(op.cost_per_unit) || 0;
    if (effectiveCost === 0 && Number(op.time_minutes) > 0 && Number(op.rate_per_hour) > 0) {
        effectiveCost = (Number(op.time_minutes) / 60) * Number(op.rate_per_hour);
    }
    const costType = (op.cost_type || 'LABOR').toUpperCase();
    return {
        ...op,
        effective_cost: effectiveCost,
        accounting_hint: op.accounting_hint || OPERATION_ACCOUNTING_HINTS[costType] || OPERATION_ACCOUNTING_HINTS.LABOR
    };
}

router.get('/:id/operations', async (req, res) => {
    const bomId = req.params.id;
    try {
        const db = await getDatabase();
        db.all('SELECT * FROM bom_operations WHERE bom_model_id = ? ORDER BY sort_order, id', [bomId], (err, rows) => {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to list operations' });
            const ops = (rows || []).map(enrichOp);
            res.json({
                operations: ops,
                total_operations_cost: ops.reduce((s, o) => s + o.effective_cost, 0),
                accounting_hints_summary: {
                    LABOR: OPERATION_ACCOUNTING_HINTS.LABOR,
                    MACHINE: OPERATION_ACCOUNTING_HINTS.MACHINE,
                    OVERHEAD: OPERATION_ACCOUNTING_HINTS.OVERHEAD,
                    note: 'Operations are NOT issued from warehouse. They are embedded in BOM total cost and flow into COGS when the sales invoice is posted.'
                }
            });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.post('/:id/operations', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = req.params.id;
    const { operation_name, cost_type = 'LABOR', cost_per_unit = 0, time_minutes = 0, rate_per_hour = 0, machine_name, machine_id, cost_center_id, account_code, notes, sort_order = 0, accounting_hint } = req.body || {};
    if (!operation_name) return res.status(400).json({ error: 'operation_name is required' });
    try {
        const db = await getDatabase();
        db.run(
            'INSERT INTO bom_operations (bom_model_id, operation_name, cost_type, cost_per_unit, time_minutes, rate_per_hour, machine_name, machine_id, cost_center_id, account_code, notes, sort_order, accounting_hint) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [bomId, operation_name, cost_type.toUpperCase(), Number(cost_per_unit), Number(time_minutes), Number(rate_per_hour), machine_name || null, machine_id || null, cost_center_id || null, account_code || null, notes || null, Number(sort_order), accounting_hint || null],
            function (err) {
                if (err) { db.close(); return res.status(500).json({ error: 'Failed to add operation' }); }
                db.get('SELECT * FROM bom_operations WHERE id = ?', [this.lastID], (e2, row) => {
                    db.close();
                    res.status(201).json(enrichOp(row || {}));
                });
            }
        );
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.put('/:bomId/operations/:opId', authenticateToken, checkPermission('boms', 'update'), auditMiddleware('boms', 'update'), async (req, res) => {
    const bomId = req.params.bomId; const opId = req.params.opId;
    const b = req.body || {};
    try {
        const db = await getDatabase();
        const u = []; const p = [];
        if (b.operation_name !== undefined) { u.push('operation_name = ?'); p.push(b.operation_name); }
        if (b.cost_type !== undefined) { u.push('cost_type = ?'); p.push(b.cost_type.toUpperCase()); }
        if (b.cost_per_unit !== undefined) { u.push('cost_per_unit = ?'); p.push(Number(b.cost_per_unit)); }
        if (b.time_minutes !== undefined) { u.push('time_minutes = ?'); p.push(Number(b.time_minutes)); }
        if (b.rate_per_hour !== undefined) { u.push('rate_per_hour = ?'); p.push(Number(b.rate_per_hour)); }
        if (b.machine_name !== undefined) { u.push('machine_name = ?'); p.push(b.machine_name); }
        if (b.machine_id !== undefined) { u.push('machine_id = ?'); p.push(b.machine_id || null); }
        if (b.cost_center_id !== undefined) { u.push('cost_center_id = ?'); p.push(b.cost_center_id || null); }
        if (b.account_code !== undefined) { u.push('account_code = ?'); p.push(b.account_code); }
        if (b.notes !== undefined) { u.push('notes = ?'); p.push(b.notes); }
        if (b.sort_order !== undefined) { u.push('sort_order = ?'); p.push(Number(b.sort_order)); }
        if (b.accounting_hint !== undefined) { u.push('accounting_hint = ?'); p.push(b.accounting_hint); }
        u.push('updated_at = CURRENT_TIMESTAMP');
        p.push(opId, bomId);
        db.run('UPDATE bom_operations SET ' + u.join(', ') + ' WHERE id = ? AND bom_model_id = ?', p, function (err) {
            if (err) { db.close(); return res.status(500).json({ error: 'Failed to update' }); }
            if (this.changes === 0) { db.close(); return res.status(404).json({ error: 'Operation not found' }); }
            db.get('SELECT * FROM bom_operations WHERE id = ?', [opId], (e2, row) => {
                db.close();
                res.json(enrichOp(row || {}));
            });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});

router.delete('/:bomId/operations/:opId', authenticateToken, checkPermission('boms', 'delete'), auditMiddleware('boms', 'delete'), async (req, res) => {
    const bomId = req.params.bomId; const opId = req.params.opId;
    try {
        const db = await getDatabase();
        db.run('DELETE FROM bom_operations WHERE id = ? AND bom_model_id = ?', [opId, bomId], function (err) {
            db.close();
            if (err) return res.status(500).json({ error: 'Failed to delete' });
            if (this.changes === 0) return res.status(404).json({ error: 'Operation not found' });
            res.json({ message: 'Operation deleted' });
        });
    } catch (e) { res.status(500).json({ error: 'Internal error' }); }
});
