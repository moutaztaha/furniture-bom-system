const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const { logger } = require('../utils/logger');
const { auditMiddleware } = require('../middleware/auditMiddleware');
const { authenticateToken, checkPermission } = require('./auth');
const { validateBody } = require('../middleware/validation');

// Get all suppliers
router.get('/', auditMiddleware('suppliers', 'read'), async (req, res) => {
    const db = await getDatabase();
    const query = `
        SELECT s.*, 
               COUNT(ms.material_id) as material_count,
               AVG(ms.cost) as avg_price,
               COUNT(CASE WHEN ms.is_preferred = 1 THEN 1 END) as preferred_materials
        FROM suppliers s
        LEFT JOIN material_suppliers ms ON s.id = ms.supplier_id
        GROUP BY s.id
        ORDER BY s.name
    `;
    
    db.all(query, [], (err, rows) => {
        if (err) {
            logger.error('Error fetching suppliers:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to fetch suppliers' });
        }
        res.json(rows);
        db.close();
    });
});

// Get supplier by ID
router.get('/:id', auditMiddleware('suppliers', 'read'), async (req, res) => {
    const db = await getDatabase();
    const { id } = req.params;
    
    const query = `
        SELECT s.*, 
               COUNT(ms.material_id) as material_count,
               AVG(ms.cost) as avg_price
        FROM suppliers s
        LEFT JOIN material_suppliers ms ON s.id = ms.supplier_id
        WHERE s.id = ?
        GROUP BY s.id
    `;
    
    db.get(query, [id], (err, row) => {
        if (err) {
            logger.error('Error fetching supplier:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to fetch supplier' });
        }
        if (!row) {
            db.close();
            return res.status(404).json({ error: 'Supplier not found' });
        }
        res.json(row);
        db.close();
    });
});

// Create new supplier
router.post('/', authenticateToken, checkPermission('suppliers', 'create'), validateBody({
  name: { required: true, type: 'string', minLength: 1 },
  email: { required: false, type: 'string' },
  phone: { required: false, type: 'string' }
}), async (req, res) => {
    const {
        name, contact_person, email, phone, address,
        payment_terms, lead_time_days, rating, notes
    } = req.body;
    
    if (!name) {
        return res.status(400).json({ error: 'Supplier name is required' });
    }
    
    const db = await getDatabase();
    const query = `
        INSERT INTO suppliers (
            name, contact_person, email, phone, address,
            payment_terms, lead_time_days, rating, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    db.run(query, [
        name, contact_person, email, phone, address,
        payment_terms, lead_time_days, rating, notes
    ], function(err) {
        if (err) {
            logger.error('Error creating supplier:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to create supplier' });
        }
        
        const response = {
            id: this.lastID,
            message: 'Supplier created successfully'
        };
        db.close();
        res.status(201).json(response);
    });
});

// Update supplier
router.put('/:id', authenticateToken, checkPermission('suppliers', 'update'), validateBody({
  name: { required: true, type: 'string', minLength: 1 }
}), auditMiddleware('suppliers', 'update'), async (req, res) => {
    const { id } = req.params;
    const {
        name, contact_person, email, phone, address,
        payment_terms, lead_time_days, rating, notes, is_active
    } = req.body;
    const db = await getDatabase();
    
    const query = `
        UPDATE suppliers SET
            name = ?, contact_person = ?, email = ?, phone = ?, address = ?,
            payment_terms = ?, lead_time_days = ?, rating = ?, notes = ?,
            is_active = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;
    
    db.run(query, [
        name, contact_person, email, phone, address,
        payment_terms, lead_time_days, rating, notes, is_active, id
    ], function(err) {
        if (err) {
            logger.error('Error updating supplier:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to update supplier' });
        }
        
        if (this.changes === 0) {
            db.close();
            return res.status(404).json({ error: 'Supplier not found' });
        }
        
        db.close();
        res.json({ message: 'Supplier updated successfully' });
    });
});

// Delete supplier
router.delete('/:id', authenticateToken, checkPermission('suppliers', 'delete'), auditMiddleware('suppliers', 'delete'), async (req, res) => {
    const { id } = req.params;
    const db = await getDatabase();
    
    // Check if supplier has associated materials
    db.get('SELECT COUNT(*) as count FROM material_suppliers WHERE supplier_id = ?', [id], (err, row) => {
        if (err) {
            logger.error('Error checking supplier dependencies:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to check supplier dependencies' });
        }
        
        if (row.count > 0) {
            db.close();
            return res.status(400).json({ 
                error: 'Cannot delete supplier with associated materials. Remove material associations first.' 
            });
        }
        
        db.run('DELETE FROM suppliers WHERE id = ?', [id], function(err) {
            if (err) {
                logger.error('Error deleting supplier:', err);
                db.close();
                return res.status(500).json({ error: 'Failed to delete supplier' });
            }
            
            if (this.changes === 0) {
                db.close();
                return res.status(404).json({ error: 'Supplier not found' });
            }
            
            db.close();
            res.json({ message: 'Supplier deleted successfully' });
        });
    });
});

// Get supplier materials
router.get('/:id/materials', auditMiddleware('suppliers', 'read'), async (req, res) => {
    const { id } = req.params;
    const db = await getDatabase();
    
    const query = `
        SELECT m.*, ms.price, ms.is_preferred, ms.lead_time_days as supplier_lead_time,
               ms.minimum_order_quantity, ms.notes as supplier_notes
        FROM materials m
        JOIN material_suppliers ms ON m.id = ms.material_id
        WHERE ms.supplier_id = ?
        ORDER BY m.name
    `;
    
    db.all(query, [id], (err, rows) => {
        if (err) {
            logger.error('Error fetching supplier materials:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to fetch supplier materials' });
        }
        db.close();
        res.json(rows);
    });
});

// Add material to supplier
router.post('/:id/materials', authenticateToken, checkPermission('suppliers', 'update'), auditMiddleware('material_suppliers', 'create'), async (req, res) => {
    const { id: supplier_id } = req.params;
    const { material_id, price, is_preferred, lead_time_days, minimum_order_quantity, notes } = req.body;
    const db = await getDatabase();
    
    if (!material_id || !price) {
        db.close();
        return res.status(400).json({ error: 'Material ID and price are required' });
    }
    
    const query = `
        INSERT INTO material_suppliers (
            material_id, supplier_id, price, is_preferred,
            lead_time_days, minimum_order_quantity, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    
    db.run(query, [
        material_id, supplier_id, price, is_preferred || 0,
        lead_time_days, minimum_order_quantity, notes
    ], function(err) {
        if (err) {
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                db.close();
                return res.status(400).json({ error: 'Material already associated with this supplier' });
            }
            logger.error('Error adding material to supplier:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to add material to supplier' });
        }
        
        db.close();
        res.status(201).json({
            id: this.lastID,
            message: 'Material added to supplier successfully'
        });
    });
});

// Update supplier material
router.put('/:id/materials/:materialId', authenticateToken, checkPermission('suppliers', 'update'), auditMiddleware('material_suppliers', 'update'), async (req, res) => {
    const { id: supplier_id, materialId: material_id } = req.params;
    const { price, is_preferred, lead_time_days, minimum_order_quantity, notes } = req.body;
    const db = await getDatabase();
    
    const query = `
        UPDATE material_suppliers SET
            price = ?, is_preferred = ?, lead_time_days = ?,
            minimum_order_quantity = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE supplier_id = ? AND material_id = ?
    `;
    
    db.run(query, [
        price, is_preferred, lead_time_days, minimum_order_quantity, notes,
        supplier_id, material_id
    ], function(err) {
        if (err) {
            logger.error('Error updating supplier material:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to update supplier material' });
        }
        
        if (this.changes === 0) {
            db.close();
            return res.status(404).json({ error: 'Supplier material association not found' });
        }
        
        db.close();
        res.json({ message: 'Supplier material updated successfully' });
    });
});

// Remove material from supplier
router.delete('/:id/materials/:materialId', authenticateToken, checkPermission('suppliers', 'update'), auditMiddleware('material_suppliers', 'delete'), async (req, res) => {
    const { id: supplier_id, materialId: material_id } = req.params;
    const db = await getDatabase();
    
    db.run('DELETE FROM material_suppliers WHERE supplier_id = ? AND material_id = ?', 
           [supplier_id, material_id], function(err) {
        if (err) {
            logger.error('Error removing material from supplier:', err);
            db.close();
            return res.status(500).json({ error: 'Failed to remove material from supplier' });
        }
        
        if (this.changes === 0) {
            db.close();
            return res.status(404).json({ error: 'Supplier material association not found' });
        }
        
        db.close();
        res.json({ message: 'Material removed from supplier successfully' });
    });
});

module.exports = router;

