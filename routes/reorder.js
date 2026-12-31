const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { mediumTermCache } = require('../middleware/cache');

// Get all reorder rules with current stock status (supports limit/offset and optional pending_po)
router.get('/reorder-rules', async (req, res) => {
    try {
        const db = await getDatabase();
        const { limit, offset } = req.query;

        let query = `
            SELECT 
                rr.*,
                m.name as material_name,
                m.consumption_unit as unit,
                s.name as supplier_name,
                COALESCE(i.current_stock, 0) as current_stock,
                CASE 
                    WHEN COALESCE(i.current_stock, 0) <= rr.reorder_point THEN 1 
                    ELSE 0 
                END as needs_reorder,
                0 as pending_po
            FROM reorder_rules rr
            JOIN materials m ON rr.material_id = m.id
            JOIN suppliers s ON rr.supplier_id = s.id
            LEFT JOIN inventory i ON rr.material_id = i.material_id
            ORDER BY rr.created_at DESC
        `;

        const params = [];
        if (limit) {
            query += ' LIMIT ?';
            params.push(Number(limit));
            if (offset) {
                query += ' OFFSET ?';
                params.push(Number(offset));
            }
        }

        const rules = await db.all(query, params);
        res.json(rules);
    } catch (error) {
        console.error('Error fetching reorder rules:', error);
        res.status(500).json({ error: 'Failed to fetch reorder rules' });
    }
});

// Create new reorder rule
router.post('/reorder-rules', auditMiddleware, async (req, res) => {
    try {
        const db = await getDatabase();
        const { material_id, supplier_id, reorder_point, reorder_quantity, auto_reorder, lead_time_days, notes } = req.body;
        
        // Validate required fields
        if (!material_id || !supplier_id || !reorder_point || !reorder_quantity) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        // Check if rule already exists for this material-supplier combination
        const existingRule = await db.get(
            'SELECT id FROM reorder_rules WHERE material_id = ? AND supplier_id = ?',
            [material_id, supplier_id]
        );
        
        if (existingRule) {
            return res.status(400).json({ error: 'Reorder rule already exists for this material-supplier combination' });
        }
        
        const result = await db.run(`
            INSERT INTO reorder_rules (
                material_id, supplier_id, reorder_point, reorder_quantity, 
                auto_reorder, lead_time_days, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, [material_id, supplier_id, reorder_point, reorder_quantity, auto_reorder || false, lead_time_days, notes]);
        
        res.status(201).json({ 
            id: result.lastID, 
            message: 'Reorder rule created successfully' 
        });
    } catch (error) {
        console.error('Error creating reorder rule:', error);
        res.status(500).json({ error: 'Failed to create reorder rule' });
    }
});

// Update reorder rule
router.put('/reorder-rules/:id', auditMiddleware, async (req, res) => {
    try {
        const db = await getDatabase();
        const { id } = req.params;
        const { material_id, supplier_id, reorder_point, reorder_quantity, auto_reorder, lead_time_days, notes } = req.body;
        
        // Check if rule exists
        const existingRule = await db.get('SELECT id FROM reorder_rules WHERE id = ?', [id]);
        if (!existingRule) {
            return res.status(404).json({ error: 'Reorder rule not found' });
        }
        
        await db.run(`
            UPDATE reorder_rules 
            SET material_id = ?, supplier_id = ?, reorder_point = ?, reorder_quantity = ?, 
                auto_reorder = ?, lead_time_days = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [material_id, supplier_id, reorder_point, reorder_quantity, auto_reorder || false, lead_time_days, notes, id]);
        
        res.json({ message: 'Reorder rule updated successfully' });
    } catch (error) {
        console.error('Error updating reorder rule:', error);
        res.status(500).json({ error: 'Failed to update reorder rule' });
    }
});

// Delete reorder rule
router.delete('/reorder-rules/:id', auditMiddleware, async (req, res) => {
    try {
        const db = await getDatabase();
        const { id } = req.params;
        
        const result = await db.run('DELETE FROM reorder_rules WHERE id = ?', [id]);
        
        if (result.changes === 0) {
            return res.status(404).json({ error: 'Reorder rule not found' });
        }
        
        res.json({ message: 'Reorder rule deleted successfully' });
    } catch (error) {
        console.error('Error deleting reorder rule:', error);
        res.status(500).json({ error: 'Failed to delete reorder rule' });
    }
});

// Generate purchase order for specific reorder rule
router.post('/generate-po/:ruleId', auditMiddleware, async (req, res) => {
    try {
        const db = await getDatabase();
        const { ruleId } = req.params;
        
        // Get reorder rule with material and supplier info
        const rule = await db.get(`
            SELECT 
                rr.*,
                m.name as material_name,
                m.consumption_unit as unit,
                s.name as supplier_name,
                COALESCE(i.current_stock, 0) as current_stock,
                ms.price as unit_price
            FROM reorder_rules rr
            JOIN materials m ON rr.material_id = m.id
            JOIN suppliers s ON rr.supplier_id = s.id
            LEFT JOIN inventory i ON rr.material_id = i.material_id
            LEFT JOIN material_suppliers ms ON rr.material_id = ms.material_id AND rr.supplier_id = ms.supplier_id
            WHERE rr.id = ?
        `, [ruleId]);
        
        if (!rule) {
            return res.status(404).json({ error: 'Reorder rule not found' });
        }
        
        // Check if reorder is needed
        if (rule.current_stock > rule.reorder_point) {
            return res.status(400).json({ error: 'Material stock is above reorder point' });
        }
        
        // Check if there's already a pending PO for this material-supplier
        const existingPO = await db.get(`
            SELECT po.id 
            FROM purchase_orders po
            JOIN purchase_order_items poi ON po.id = poi.purchase_order_id
            WHERE poi.material_id = ? AND po.supplier_id = ? AND po.status IN ('PENDING', 'SENT')
        `, [rule.material_id, rule.supplier_id]);
        
        if (existingPO) {
            return res.status(400).json({ error: 'Purchase order already exists for this material' });
        }
        
        // Generate PO number
        const poCount = await db.get('SELECT COUNT(*) as count FROM purchase_orders');
        const poNumber = `PO-${String(poCount.count + 1).padStart(6, '0')}`;
        
        // Calculate total amount
        const unitPrice = rule.unit_price || 0;
        const totalAmount = unitPrice * rule.reorder_quantity;
        
        // Create purchase order
        const poResult = await db.run(`
            INSERT INTO purchase_orders (
                po_number, supplier_id, status, total_amount, 
                notes, created_at, updated_at
            ) VALUES (?, ?, 'PENDING', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, [poNumber, rule.supplier_id, totalAmount, `Auto-generated from reorder rule for ${rule.material_name}`]);
        
        // Add purchase order item
        await db.run(`
            INSERT INTO purchase_order_items (
                purchase_order_id, material_id, quantity, unit_price, 
                total_price, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, [poResult.lastID, rule.material_id, rule.reorder_quantity, unitPrice, totalAmount]);
        
        // Create reorder alert
        await db.run(`
            INSERT INTO reorder_alerts (
                material_id, alert_type, current_stock, reorder_point, 
                status, created_at, updated_at
            ) VALUES (?, 'REORDER_GENERATED', ?, ?, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, [rule.material_id, rule.current_stock, rule.reorder_point]);
        
        res.json({ 
            message: 'Purchase order generated successfully',
            po_number: poNumber,
            po_id: poResult.lastID
        });
    } catch (error) {
        console.error('Error generating purchase order:', error);
        res.status(500).json({ error: 'Failed to generate purchase order' });
    }
});

// Bulk reorder processing
router.post('/bulk-reorder', auditMiddleware, async (req, res) => {
    try {
        const db = await getDatabase();
        // Get all rules that need reordering and have auto_reorder enabled
        const rules = await db.all(`
            SELECT 
                rr.*,
                m.name as material_name,
                m.consumption_unit as unit,
                s.name as supplier_name,
                COALESCE(i.current_stock, 0) as current_stock,
                ms.price as unit_price
            FROM reorder_rules rr
            JOIN materials m ON rr.material_id = m.id
            JOIN suppliers s ON rr.supplier_id = s.id
            LEFT JOIN inventory i ON rr.material_id = i.material_id
            LEFT JOIN material_suppliers ms ON rr.material_id = ms.material_id AND rr.supplier_id = ms.supplier_id
            WHERE rr.auto_reorder = 1 
            AND COALESCE(i.current_stock, 0) <= rr.reorder_point
            AND NOT EXISTS (
                SELECT 1 FROM purchase_orders po 
                JOIN purchase_order_items poi ON po.id = poi.purchase_order_id 
                WHERE poi.material_id = rr.material_id 
                AND po.supplier_id = rr.supplier_id 
                AND po.status IN ('PENDING', 'SENT')
            )
        `);
        
        let generatedPOs = 0;
        const processedRules = rules.length;
        
        for (const rule of rules) {
            try {
                // Generate PO number
                const poCount = await db.get('SELECT COUNT(*) as count FROM purchase_orders');
                const poNumber = `PO-${String(poCount.count + 1).padStart(6, '0')}`;
                
                // Calculate total amount
                const unitPrice = rule.unit_price || 0;
                const totalAmount = unitPrice * rule.reorder_quantity;
                
                // Create purchase order
                const poResult = await db.run(`
                    INSERT INTO purchase_orders (
                        po_number, supplier_id, status, total_amount, 
                        notes, created_at, updated_at
                    ) VALUES (?, ?, 'PENDING', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                `, [poNumber, rule.supplier_id, totalAmount, `Auto-generated from reorder rule for ${rule.material_name}`]);
                
                // Add purchase order item
                await db.run(`
                    INSERT INTO purchase_order_items (
                        purchase_order_id, material_id, quantity, unit_price, 
                        total_price, status, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, 'PENDING', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                `, [poResult.lastID, rule.material_id, rule.reorder_quantity, unitPrice, totalAmount]);
                
                // Create reorder alert
                await db.run(`
                    INSERT INTO reorder_alerts (
                        material_id, alert_type, current_stock, reorder_point, 
                        status, created_at, updated_at
                    ) VALUES (?, 'REORDER_GENERATED', ?, ?, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                `, [rule.material_id, rule.current_stock, rule.reorder_point]);
                
                generatedPOs++;
            } catch (error) {
                console.error(`Error processing reorder rule ${rule.id}:`, error);
                // Continue with other rules
            }
        }
        
        res.json({ 
            message: `Bulk reorder processing completed`,
            processed_rules: processedRules,
            generated_pos: generatedPOs
        });
    } catch (error) {
        console.error('Error processing bulk reorder:', error);
        res.status(500).json({ error: 'Failed to process bulk reorder' });
    }
});

// Get reorder recommendations
router.get('/recommendations', auditMiddleware, async (req, res) => {
    try {
        const db = await getDatabase();
        const recommendations = await db.all(`
            SELECT 
                m.id as material_id,
                m.name as material_name,
                m.consumption_unit as unit,
                COALESCE(i.current_stock, 0) as current_stock,
                i.minimum_stock,
                i.reorder_point,
                CASE 
                    WHEN COALESCE(i.current_stock, 0) = 0 THEN 'OUT_OF_STOCK'
                    WHEN COALESCE(i.current_stock, 0) <= i.minimum_stock THEN 'CRITICAL'
                    WHEN COALESCE(i.current_stock, 0) <= i.reorder_point THEN 'LOW'
                    ELSE 'NORMAL'
                END as stock_status,
                (
                    SELECT COUNT(*) FROM reorder_rules rr 
                    WHERE rr.material_id = m.id
                ) as has_reorder_rule,
                (
                    SELECT s.name FROM suppliers s
                    JOIN material_suppliers ms ON s.id = ms.supplier_id
                    WHERE ms.material_id = m.id
                    ORDER BY ms.price ASC
                    LIMIT 1
                ) as best_supplier
            FROM materials m
            LEFT JOIN inventory i ON m.id = i.material_id
            WHERE COALESCE(i.current_stock, 0) <= COALESCE(i.reorder_point, i.minimum_stock, 0)
            ORDER BY 
                CASE 
                    WHEN COALESCE(i.current_stock, 0) = 0 THEN 1
                    WHEN COALESCE(i.current_stock, 0) <= i.minimum_stock THEN 2
                    ELSE 3
                END,
                m.name
        `);
        
        res.json(recommendations);
    } catch (error) {
        console.error('Error fetching reorder recommendations:', error);
        res.status(500).json({ error: 'Failed to fetch reorder recommendations' });
    }
});

module.exports = router;

