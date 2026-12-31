/**
 * Product Bundles API Routes
 * Handles creating and managing product bundles/sets
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { authenticateToken, checkPermission } = require('./auth');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { validateBody } = require('../middleware/validation');

/**
 * GET /api/bundles
 * Retrieve all product bundles with their items and calculated costs
 */
router.get('/', async (req, res) => {
    const db = await getDatabase();
    const query = `
        SELECT 
            pb.id,
            pb.name,
            pb.description,
            pb.created_at,
            pb.updated_at,
            COALESCE(COUNT(bi.id), 0) as item_count,
            COALESCE(SUM(bi.quantity * (
                SELECT COALESCE(SUM(bom_items.quantity * m.current_cost), 0)
                FROM bom_items 
                LEFT JOIN materials m ON bom_items.material_id = m.id
                WHERE bom_items.bom_model_id = bi.bom_model_id
            )), 0) as total_cost
        FROM product_bundles pb
        LEFT JOIN bundle_items bi ON pb.id = bi.bundle_id
        WHERE pb.is_active = 1
        GROUP BY pb.id, pb.name, pb.description, pb.created_at, pb.updated_at
        ORDER BY pb.created_at DESC
    `;
    
    db.all(query, [], (err, rows) => {
        if (err) {
            console.error('Error fetching bundles:', err);
            res.status(500).json({ error: 'Failed to fetch bundles' });
        } else {
            res.json(rows);
        }
        db.close();
    });
});

/**
 * GET /api/bundles/:id
 * Retrieve a specific bundle with all its items and detailed information
 */
router.get('/:id', async (req, res) => {
    const bundleId = req.params.id;
    const db = await getDatabase();
    
    // Get bundle details
    const bundleQuery = `
        SELECT * FROM product_bundles 
        WHERE id = ? AND is_active = 1
    `;
    
    db.get(bundleQuery, [bundleId], (err, bundle) => {
        if (err) {
            console.error('Error fetching bundle:', err);
            res.status(500).json({ error: 'Failed to fetch bundle' });
            db.close();
            return;
        }
        
        if (!bundle) {
            res.status(404).json({ error: 'Bundle not found' });
            db.close();
            return;
        }
        
        // Get bundle items with BOM details
        const itemsQuery = `
            SELECT 
                bi.*,
                bm.name as bom_name,
                bm.description as bom_description,
                bm.image_url as bom_image_url,
                (
                    SELECT COUNT(bom_items.id) 
                    FROM bom_items 
                    WHERE bom_items.bom_model_id = bm.id
                ) as bom_materials_count,
                (
                    SELECT COALESCE(SUM(bom_items.quantity * m.current_cost), 0)
                    FROM bom_items 
                    LEFT JOIN materials m ON bom_items.material_id = m.id
                    WHERE bom_items.bom_model_id = bm.id
                ) as bom_cost
            FROM bundle_items bi
            LEFT JOIN bom_models bm ON bi.bom_model_id = bm.id
            WHERE bi.bundle_id = ?
            ORDER BY bi.id ASC
        `;
        
        db.all(itemsQuery, [bundleId], (err, items) => {
            if (err) {
                console.error('Error fetching bundle items:', err);
                res.status(500).json({ error: 'Failed to fetch bundle items' });
            } else {
                // Calculate total bundle cost
                const totalCost = items.reduce((sum, item) => {
                    return sum + (item.bom_cost * item.quantity);
                }, 0);
                
                // Apply discount if any
                const discountedCost = totalCost * (1 - (bundle.discount_percentage / 100));
                
                res.json({
                    ...bundle,
                    items: items,
                    total_cost: totalCost,
                    discounted_cost: discountedCost,
                    savings: totalCost - discountedCost
                });
            }
            db.close();
        });
    });
});

/**
 * POST /api/bundles
 * Create a new product bundle
 */
router.post('/', authenticateToken, checkPermission('bundles', 'create'), auditMiddleware('bundles', 'create'), validateBody({
    name: { required: true, type: 'string', minLength: 1 }
}), async (req, res) => {
    const { name, description, bundle_type, image_url, base_price, discount_percentage, items } = req.body;
    
    if (!name) {
        return res.status(400).json({ error: 'Bundle name is required' });
    }
    
    const db = await getDatabase();
    
    db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        
        // Insert bundle
        const bundleQuery = `
            INSERT INTO product_bundles (name, description, bundle_type, image_url, base_price, discount_percentage)
            VALUES (?, ?, ?, ?, ?, ?)
        `;
        
        db.run(bundleQuery, [
            name, 
            description || null, 
            bundle_type || 'set', 
            image_url || null, 
            base_price || 0, 
            discount_percentage || 0
        ], function(err) {
            if (err) {
                console.error('Error creating bundle:', err);
                db.run('ROLLBACK');
                res.status(500).json({ error: 'Failed to create bundle' });
                db.close();
                return;
            }
            
            const bundleId = this.lastID;
            
            // Insert bundle items if provided
            if (items && items.length > 0) {
                const itemStmt = db.prepare(`
                    INSERT INTO bundle_items (bundle_id, bom_model_id, quantity, notes)
                    VALUES (?, ?, ?, ?)
                `);
                
                let itemsProcessed = 0;
                let hasError = false;
                
                items.forEach(item => {
                    itemStmt.run([bundleId, item.bom_model_id, item.quantity || 1, item.notes || null], (err) => {
                        if (err && !hasError) {
                            hasError = true;
                            console.error('Error adding bundle item:', err);
                            db.run('ROLLBACK');
                            res.status(500).json({ error: 'Failed to add bundle items' });
                            db.close();
                            return;
                        }
                        
                        itemsProcessed++;
                        if (itemsProcessed === items.length && !hasError) {
                            itemStmt.finalize();
                            db.run('COMMIT');
                            res.status(201).json({ 
                                id: bundleId, 
                                message: 'Bundle created successfully',
                                items_added: items.length
                            });
                            db.close();
                        }
                    });
                });
            } else {
                db.run('COMMIT');
                res.status(201).json({ 
                    id: bundleId, 
                    message: 'Bundle created successfully' 
                });
                db.close();
            }
        });
    });
});

/**
 * PUT /api/bundles/:id
 * Update an existing bundle
 */
router.put('/:id', authenticateToken, checkPermission('bundles', 'update'), auditMiddleware('bundles', 'update'), async (req, res) => {
    const bundleId = req.params.id;
    const { name, description, bundle_type, image_url, base_price, discount_percentage, is_active } = req.body;
    
    const db = await getDatabase();
    
    const query = `
        UPDATE product_bundles 
        SET name = ?, description = ?, bundle_type = ?, image_url = ?, 
            base_price = ?, discount_percentage = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;
    
    db.run(query, [
        name, 
        description, 
        bundle_type, 
        image_url, 
        base_price, 
        discount_percentage, 
        is_active !== undefined ? is_active : 1, 
        bundleId
    ], function(err) {
        if (err) {
            console.error('Error updating bundle:', err);
            res.status(500).json({ error: 'Failed to update bundle' });
        } else if (this.changes === 0) {
            res.status(404).json({ error: 'Bundle not found' });
        } else {
            res.json({ message: 'Bundle updated successfully' });
        }
        db.close();
    });
});

/**
 * DELETE /api/bundles/:id
 * Soft delete a bundle (set is_active to 0)
 */
router.delete('/:id', authenticateToken, checkPermission('bundles', 'delete'), auditMiddleware('bundles', 'delete'), async (req, res) => {
    const bundleId = req.params.id;
    const db = await getDatabase();
    
    const query = `
        UPDATE product_bundles 
        SET is_active = 0, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;
    
    db.run(query, [bundleId], function(err) {
        if (err) {
            console.error('Error deleting bundle:', err);
            res.status(500).json({ error: 'Failed to delete bundle' });
        } else if (this.changes === 0) {
            res.status(404).json({ error: 'Bundle not found' });
        } else {
            res.json({ message: 'Bundle deleted successfully' });
        }
        db.close();
    });
});

/**
 * POST /api/bundles/:id/items
 * Add an item to a bundle
 */
router.post('/:id/items', authenticateToken, checkPermission('bundles', 'update'), auditMiddleware('bundles', 'update'), validateBody({
    bom_model_id: { required: true, type: 'number', min: 1 },
    quantity: { required: true, type: 'number', min: 0 }
}), async (req, res) => {
    const bundleId = req.params.id;
    const { bom_model_id, quantity, notes } = req.body;
    
    if (!bom_model_id) {
        return res.status(400).json({ error: 'BOM model ID is required' });
    }
    
    const db = await getDatabase();
    
    const query = `
        INSERT INTO bundle_items (bundle_id, bom_model_id, quantity, notes)
        VALUES (?, ?, ?, ?)
    `;
    
    db.run(query, [bundleId, bom_model_id, quantity || 1, notes || null], function(err) {
        if (err) {
            console.error('Error adding bundle item:', err);
            if (err.code === 'SQLITE_CONSTRAINT') {
                res.status(400).json({ error: 'This item is already in the bundle' });
            } else {
                res.status(500).json({ error: 'Failed to add item to bundle' });
            }
        } else {
            res.status(201).json({ 
                id: this.lastID, 
                message: 'Item added to bundle successfully' 
            });
        }
        db.close();
    });
});

/**
 * DELETE /api/bundles/:id/items/:itemId
 * Remove an item from a bundle
 */
router.delete('/:id/items/:itemId', authenticateToken, checkPermission('bundles', 'update'), auditMiddleware('bundles', 'update'), async (req, res) => {
    const bundleId = req.params.id;
    const itemId = req.params.itemId;
    const db = await getDatabase();
    
    const query = `
        DELETE FROM bundle_items 
        WHERE id = ? AND bundle_id = ?
    `;
    
    db.run(query, [itemId, bundleId], function(err) {
        if (err) {
            console.error('Error removing bundle item:', err);
            res.status(500).json({ error: 'Failed to remove item from bundle' });
        } else if (this.changes === 0) {
            res.status(404).json({ error: 'Bundle item not found' });
        } else {
            res.json({ message: 'Item removed from bundle successfully' });
        }
        db.close();
    });
});

/**
 * GET /api/bundles/:id/cost
 * Calculate total cost for a bundle
 */
router.get('/:id/cost', async (req, res) => {
    const bundleId = req.params.id;
    const db = await getDatabase();
    
    const query = `
        SELECT 
            pb.discount_percentage,
            SUM(
                bi.quantity * (
                    SELECT COALESCE(SUM(bom_items.quantity * m.current_cost), 0)
                    FROM bom_items 
                    LEFT JOIN materials m ON bom_items.material_id = m.id
                    WHERE bom_items.bom_model_id = bi.bom_model_id
                )
            ) as total_cost
        FROM product_bundles pb
        LEFT JOIN bundle_items bi ON pb.id = bi.bundle_id
        WHERE pb.id = ? AND pb.is_active = 1
        GROUP BY pb.id
    `;
    
    db.get(query, [bundleId], (err, result) => {
        if (err) {
            console.error('Error calculating bundle cost:', err);
            res.status(500).json({ error: 'Failed to calculate bundle cost' });
        } else if (!result) {
            res.status(404).json({ error: 'Bundle not found' });
        } else {
            const totalCost = result.total_cost || 0;
            const discountedCost = totalCost * (1 - (result.discount_percentage / 100));
            
            res.json({
                total_cost: totalCost,
                discount_percentage: result.discount_percentage,
                discounted_cost: discountedCost,
                savings: totalCost - discountedCost
            });
        }
        db.close();
    });
});

module.exports = router;

