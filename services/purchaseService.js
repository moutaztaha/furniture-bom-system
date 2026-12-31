/**
 * Purchase Service Layer
 * Handles business logic for purchase requests, orders, receipts, and supplier management
 */

const { getDatabase } = require('../database/init');
const { ValidationError, NotFoundError, DatabaseError } = require('../utils/errors');

class PurchaseService {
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
     * Generate unique purchase order number
     */
    generatePONumber() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        const ms = String(now.getMilliseconds()).padStart(3, '0');
        const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        return `PO-${y}${m}${d}-${hh}${mm}${ss}${ms}-${rand}`;
    }

    /**
     * Generate unique purchase request number
     */
    generatePRNumber() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        const ms = String(now.getMilliseconds()).padStart(3, '0');
        const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        return `PR-${y}${m}${d}-${hh}${mm}${ss}${ms}-${rand}`;
    }

    /**
     * Generate unique receipt number
     */
    generateReceiptNumber() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        const ms = String(now.getMilliseconds()).padStart(3, '0');
        const rand = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        return `RCPT-${y}${m}${d}-${hh}${mm}${ss}${ms}-${rand}`;
    }

    /**
     * Validate purchase order payload
     */
    validatePOPayload(body) {
        const errors = [];
        const { supplier_id, items } = body || {};
        
        if (!supplier_id || !Number.isInteger(Number(supplier_id)) || Number(supplier_id) <= 0) {
            errors.push({ field: 'supplier_id', message: 'supplier_id must be a positive integer' });
        }
        
        if (!Array.isArray(items) || items.length === 0) {
            errors.push({ field: 'items', message: 'items must be a non-empty array' });
        } else {
            items.forEach((item, idx) => {
                if (!item || typeof item !== 'object') {
                    errors.push({ field: `items[${idx}]`, message: 'item must be an object' });
                    return;
                }
                if (!item.material_id || !Number.isInteger(Number(item.material_id)) || Number(item.material_id) <= 0) {
                    errors.push({ field: `items[${idx}].material_id`, message: 'material_id must be a positive integer' });
                }
                const qty = Number(item.ordered_qty);
                if (!Number.isFinite(qty) || qty <= 0) {
                    errors.push({ field: `items[${idx}].ordered_qty`, message: 'ordered_qty must be a positive number' });
                }
                const price = Number(item.price ?? 0);
                if (!Number.isFinite(price) || price < 0) {
                    errors.push({ field: `items[${idx}].price`, message: 'price must be a non-negative number' });
                }
            });
        }
        
        return { valid: errors.length === 0, errors };
    }

    /**
     * Validate purchase request payload
     */
    validatePRPayload(body) {
        const errors = [];
        const { requester_id, department, notes, items } = body || {};
        
        if (requester_id != null && (!Number.isInteger(Number(requester_id)) || Number(requester_id) <= 0)) {
            errors.push({ field: 'requester_id', message: 'requester_id must be a positive integer when provided' });
        }
        
        if (department != null && typeof department !== 'string') {
            errors.push({ field: 'department', message: 'department must be a string when provided' });
        }
        
        if (notes != null && typeof notes !== 'string') {
            errors.push({ field: 'notes', message: 'notes must be a string when provided' });
        }
        
        if (!Array.isArray(items) || items.length === 0) {
            errors.push({ field: 'items', message: 'items must be a non-empty array' });
        } else {
            items.forEach((item, idx) => {
                if (!item || typeof item !== 'object') {
                    errors.push({ field: `items[${idx}]`, message: 'item must be an object' });
                    return;
                }
                if (item.material_id == null || !Number.isInteger(Number(item.material_id)) || Number(item.material_id) <= 0) {
                    errors.push({ field: `items[${idx}].material_id`, message: 'material_id must be a positive integer' });
                }
                const rq = Number(item.requested_qty);
                if (!Number.isFinite(rq) || rq <= 0) {
                    errors.push({ field: `items[${idx}].requested_qty`, message: 'requested_qty must be a positive number' });
                }
                if (item.target_date != null) {
                    const ts = Date.parse(item.target_date);
                    if (Number.isNaN(ts)) {
                        errors.push({ field: `items[${idx}].target_date`, message: 'target_date must be a valid ISO date when provided' });
                    }
                }
                if (item.supplier_id != null && (!Number.isInteger(Number(item.supplier_id)) || Number(item.supplier_id) <= 0)) {
                    errors.push({ field: `items[${idx}].supplier_id`, message: 'supplier_id must be a positive integer when provided' });
                }
            });
        }
        
        return { valid: errors.length === 0, errors };
    }

    /**
     * Record inventory movement for purchase transactions
     */
    async recordMovement(materialId, type, qty, referenceId, referenceType, notes = '') {
        return new Promise((resolve, reject) => {
            this.db.serialize(() => {
                this.db.run('BEGIN TRANSACTION');
                this.db.run(
                    `INSERT INTO inventory_movements (material_id, movement_type, quantity, reference_id, reference_type, notes)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [materialId, type, Math.abs(Number(qty)), referenceId, referenceType, notes],
                    function(err) {
                        if (err) {
                            this.db.run('ROLLBACK');
                            return reject(err);
                        }
                        const stockChange = type === 'IN' ? Math.abs(Number(qty)) : -Math.abs(Number(qty));
                        this.db.run(
                            `UPDATE inventory SET current_stock = current_stock + ?, updated_at = CURRENT_TIMESTAMP WHERE material_id = ?`,
                            [stockChange, materialId],
                            function(err2) {
                                if (err2) {
                                    this.db.run('ROLLBACK');
                                    return reject(err2);
                                }
                                this.db.run('COMMIT');
                                resolve(this.lastID);
                            }
                        );
                    }.bind(this)
                );
            });
        });
    }

    // ===== Purchase Requests =====

    /**
     * Get all purchase requests
     */
    async getPurchaseRequests(options = {}) {
        this.db = await getDatabase();
        
        try {
            const { limit = 100, offset = 0, status } = options;
            
            let sql = `
                SELECT pr.*, 
                       COALESCE(SUM(pri.requested_qty), 0) as total_requested,
                       COALESCE(SUM(pri.approved_qty), 0) as total_approved
                FROM purchase_requests pr
                LEFT JOIN purchase_request_items pri ON pr.id = pri.purchase_request_id
                WHERE 1=1
            `;
            const params = [];
            
            if (status) {
                sql += ` AND pr.status = ?`;
                params.push(status);
            }
            
            sql += ` GROUP BY pr.id ORDER BY pr.created_at DESC LIMIT ? OFFSET ?`;
            params.push(limit, offset);
            
            return await this.executeQuery(sql, params);
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Get purchase request by ID
     */
    async getPurchaseRequestById(id) {
        this.db = await getDatabase();
        
        try {
            const pr = await this.executeGet('SELECT * FROM purchase_requests WHERE id = ?', [id]);
            
            if (!pr) {
                throw new NotFoundError('Purchase request not found');
            }
            
            const itemsSql = `
                SELECT pri.*, m.name as material_name 
                FROM purchase_request_items pri 
                LEFT JOIN materials m ON pri.material_id = m.id 
                WHERE purchase_request_id = ? 
                ORDER BY pri.id ASC
            `;
            
            const items = await this.executeQuery(itemsSql, [id]);
            
            return { ...pr, items };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Create purchase request
     */
    async createPurchaseRequest(requestData) {
        this.db = await getDatabase();
        
        try {
            const { requester_id, department, notes, items = [] } = requestData;
            
            // Validate payload
            const validation = this.validatePRPayload(requestData);
            if (!validation.valid) {
                throw new ValidationError('Invalid purchase request payload', validation.errors);
            }
            
            // Extract material and supplier IDs for validation
            const materialIds = [...new Set(items.map(it => Number(it.material_id)).filter(id => Number.isInteger(id)))];
            const supplierIds = [...new Set(items.map(it => Number(it.supplier_id)).filter(id => Number.isInteger(id)))];
            
            // Validate materials exist
            if (materialIds.length > 0) {
                const placeholders = materialIds.map(() => '?').join(',');
                const existingMaterials = await this.executeQuery(
                    `SELECT id FROM materials WHERE id IN (${placeholders})`,
                    materialIds
                );
                const found = new Set(existingMaterials.map(r => Number(r.id)));
                const missing = materialIds.filter(id => !found.has(id));
                if (missing.length > 0) {
                    throw new ValidationError('Unknown materials referenced', { missing_material_ids: missing });
                }
            }
            
            // Validate suppliers exist
            if (supplierIds.length > 0) {
                const placeholders = supplierIds.map(() => '?').join(',');
                const existingSuppliers = await this.executeQuery(
                    `SELECT id FROM suppliers WHERE id IN (${placeholders})`,
                    supplierIds
                );
                const found = new Set(existingSuppliers.map(r => Number(r.id)));
                const missing = supplierIds.filter(id => !found.has(id));
                if (missing.length > 0) {
                    throw new ValidationError('Unknown suppliers referenced', { missing_supplier_ids: missing });
                }
            }
            
            const prNo = this.generatePRNumber();
            
            // Start transaction
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                // Create purchase request
                const insertPR = await this.executeRun(
                    `INSERT INTO purchase_requests (pr_no, requester_id, department, status, notes)
                     VALUES (?, ?, ?, 'DRAFT', ?)`,
                    [prNo, requester_id || null, department || '', notes || '']
                );
                
                const prId = insertPR.lastID;
                
                // Insert items
                for (const item of items) {
                    const rq = Number(item.requested_qty);
                    if (item.material_id == null || !Number.isFinite(rq) || rq <= 0) {
                        throw new ValidationError('Invalid item: material_id and positive requested_qty are required');
                    }
                    
                    await this.executeRun(
                        `INSERT INTO purchase_request_items (purchase_request_id, material_id, requested_qty, unit, target_date, supplier_id, remarks)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            prId,
                            Number(item.material_id),
                            Math.abs(rq),
                            item.unit || null,
                            item.target_date || null,
                            item.supplier_id != null ? Number(item.supplier_id) : null,
                            item.remarks || ''
                        ]
                    );
                }
                
                await this.executeRun('COMMIT');
                
                return { id: prId, pr_no: prNo };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Submit purchase request
     */
    async submitPurchaseRequest(id) {
        this.db = await getDatabase();
        
        try {
            const pr = await this.executeGet('SELECT status FROM purchase_requests WHERE id = ?', [id]);
            
            if (!pr) {
                throw new NotFoundError('Purchase request not found');
            }
            
            const status = String(pr.status || '').toUpperCase();
            if (status !== 'DRAFT') {
                throw new ValidationError(`Only DRAFT PR can be submitted (current: ${status})`);
            }
            
            const result = await this.executeRun(
                `UPDATE purchase_requests SET status = 'SUBMITTED', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [id]
            );
            
            if (result.changes === 0) {
                throw new NotFoundError('Purchase request not found');
            }
            
            return { message: 'PR submitted', id };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Approve purchase request
     */
    async approvePurchaseRequest(id, approvals = [], approved_by = null) {
        this.db = await getDatabase();
        
        try {
            if (!Array.isArray(approvals) || approvals.length === 0) {
                throw new ValidationError('Approvals array is required');
            }
            
            if (approved_by != null && (!Number.isInteger(Number(approved_by)) || Number(approved_by) <= 0)) {
                throw new ValidationError('approved_by must be a positive integer when provided');
            }
            
            // Verify PR exists and is SUBMITTED
            const pr = await this.executeGet('SELECT status FROM purchase_requests WHERE id = ?', [id]);
            if (!pr) {
                throw new NotFoundError('Purchase request not found');
            }
            
            const prStatus = String(pr.status || '').toUpperCase();
            if (prStatus !== 'SUBMITTED') {
                throw new ValidationError(`Only SUBMITTED PR can be approved (current: ${prStatus})`);
            }
            
            // Load PR items to validate approval quantities and ownership
            const items = await this.executeQuery(
                'SELECT id, requested_qty FROM purchase_request_items WHERE purchase_request_id = ?',
                [id]
            );
            
            const itemMap = new Map(items.map(r => [r.id, Number(r.requested_qty || 0)]));
            
            for (const approval of approvals) {
                const rq = itemMap.get(approval.item_id);
                const qty = Number(approval.approved_qty);
                
                if (!itemMap.has(approval.item_id)) {
                    throw new ValidationError(`Item ${approval.item_id} does not belong to PR ${id}`);
                }
                
                if (!Number.isFinite(qty) || qty < 0) {
                    throw new ValidationError(`Invalid approved_qty for item ${approval.item_id}`);
                }
                
                if (qty > rq) {
                    throw new ValidationError(`Approved quantity exceeds requested for item ${approval.item_id}`);
                }
            }
            
            // Start transaction
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                // Update approval quantities
                for (const approval of approvals) {
                    const qty = Math.max(0, Number(approval.approved_qty || 0));
                    const status = qty > 0 ? 'APPROVED' : 'PENDING';
                    
                    await this.executeRun(
                        `UPDATE purchase_request_items SET approved_qty = ?, item_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND purchase_request_id = ?`,
                        [qty, status, approval.item_id, id]
                    );
                }
                
                // Determine overall PR status
                const totals = await this.executeGet(
                    'SELECT SUM(requested_qty) as rq, SUM(approved_qty) as aq FROM purchase_request_items WHERE purchase_request_id = ?',
                    [id]
                );
                
                const status = (Number(totals.aq || 0) >= Number(totals.rq || 0)) ? 'APPROVED' : 'PARTLY_APPROVED';
                
                await this.executeRun(
                    `UPDATE purchase_requests SET status = ?, approved_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [status, approved_by || null, id]
                );
                
                await this.executeRun('COMMIT');
                
                return { message: 'PR approved', id, status };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Update purchase request
     */
    async updatePurchaseRequest(id, updateData, isAdmin = false) {
        this.db = await getDatabase();
        
        try {
            const { department, notes, requester_id, items } = updateData || {};
            
            // Get current PR
            const pr = await this.executeGet('SELECT * FROM purchase_requests WHERE id = ?', [id]);
            if (!pr) {
                throw new NotFoundError('Purchase request not found');
            }
            
            // Enforce status and role-based edit guards
            const status = String(pr.status || '').toUpperCase();
            
            if (status === 'APPROVED') {
                if (!isAdmin) {
                    throw new ValidationError('Only admin can edit APPROVED purchase requests');
                }
            }
            
            if (!(status === 'DRAFT' || status === 'SUBMITTED' || status === 'PARTLY_APPROVED' || status === 'APPROVED')) {
                throw new ValidationError(`Editing not allowed for status ${status}`);
            }
            
            // If replacing items, validate material and supplier references
            const replaceItems = Array.isArray(items);
            const materialIds = replaceItems ? [...new Set(items.map(it => Number(it.material_id)).filter(Number.isFinite))] : [];
            const supplierIds = replaceItems ? [...new Set(items.map(it => Number(it.supplier_id)).filter(Number.isFinite))] : [];
            
            // Start transaction
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                // Update header fields
                await this.executeRun(
                    `UPDATE purchase_requests SET department = COALESCE(?, department), notes = COALESCE(?, notes), requester_id = COALESCE(?, requester_id), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [department ?? null, notes ?? null, requester_id ?? null, id]
                );
                
                if (!replaceItems) {
                    await this.executeRun('COMMIT');
                    return { message: 'PR updated', id };
                }
                
                // Replace items: delete all then insert new
                await this.executeRun('DELETE FROM purchase_request_items WHERE purchase_request_id = ?', [id]);
                
                if (items.length === 0) {
                    await this.executeRun('COMMIT');
                    return { message: 'PR updated', id };
                }
                
                // Validate materials and suppliers
                if (materialIds.length > 0) {
                    const placeholders = materialIds.map(() => '?').join(',');
                    const existingMaterials = await this.executeQuery(
                        `SELECT id FROM materials WHERE id IN (${placeholders})`,
                        materialIds
                    );
                    const found = new Set(existingMaterials.map(r => Number(r.id)));
                    const missing = materialIds.filter(id => !found.has(id));
                    if (missing.length > 0) {
                        throw new ValidationError('Unknown materials referenced', { missing_material_ids: missing });
                    }
                }
                
                if (supplierIds.length > 0) {
                    const placeholders = supplierIds.map(() => '?').join(',');
                    const existingSuppliers = await this.executeQuery(
                        `SELECT id FROM suppliers WHERE id IN (${placeholders})`,
                        supplierIds
                    );
                    const found = new Set(existingSuppliers.map(r => Number(r.id)));
                    const missing = supplierIds.filter(id => !found.has(id));
                    if (missing.length > 0) {
                        throw new ValidationError('Unknown suppliers referenced', { missing_supplier_ids: missing });
                    }
                }
                
                // Insert new items
                for (const item of items) {
                    const rq = Number(item.requested_qty);
                    if (item.material_id == null || !Number.isFinite(rq) || rq <= 0) {
                        throw new ValidationError('Invalid item: material_id and positive requested_qty are required');
                    }
                    
                    await this.executeRun(
                        `INSERT INTO purchase_request_items (purchase_request_id, material_id, requested_qty, unit, target_date, supplier_id, remarks)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            id,
                            Number(item.material_id),
                            Math.abs(rq),
                            item.unit || null,
                            item.target_date || null,
                            item.supplier_id != null ? Number(item.supplier_id) : null,
                            item.remarks || ''
                        ]
                    );
                }
                
                await this.executeRun('COMMIT');
                
                return { message: 'PR updated', id };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Delete purchase request
     */
    async deletePurchaseRequest(id) {
        this.db = await getDatabase();
        
        try {
            // Verify PR exists
            const pr = await this.executeGet('SELECT status FROM purchase_requests WHERE id = ?', [id]);
            if (!pr) {
                throw new NotFoundError('Purchase request not found');
            }
            
            // Allow deletion for all statuses
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                await this.executeRun('DELETE FROM purchase_request_items WHERE purchase_request_id = ?', [id]);
                await this.executeRun('DELETE FROM purchase_requests WHERE id = ?', [id]);
                await this.executeRun('COMMIT');
                
                return { message: 'Purchase request deleted successfully' };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    // ===== Purchase Orders =====

    /**
     * Get all purchase orders
     */
    async getPurchaseOrders(options = {}) {
        this.db = await getDatabase();
        
        try {
            const { limit = 100, offset = 0, status, supplier_id } = options;
            
            let sql = `
                SELECT po.*, s.name as supplier_name 
                FROM purchase_orders po 
                LEFT JOIN suppliers s ON po.supplier_id = s.id 
                WHERE 1=1
            `;
            const params = [];
            
            if (status) {
                sql += ` AND po.status = ?`;
                params.push(status);
            }
            
            if (supplier_id) {
                sql += ` AND po.supplier_id = ?`;
                params.push(supplier_id);
            }
            
            sql += ` ORDER BY po.created_at DESC LIMIT ? OFFSET ?`;
            params.push(limit, offset);
            
            return await this.executeQuery(sql, params);
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Get purchase order by ID
     */
    async getPurchaseOrderById(id) {
        this.db = await getDatabase();
        
        try {
            const po = await this.executeGet(`
                SELECT po.*, s.name as supplier_name 
                FROM purchase_orders po 
                LEFT JOIN suppliers s ON po.supplier_id = s.id 
                WHERE po.id = ?
            `, [id]);
            
            if (!po) {
                throw new NotFoundError('Purchase order not found');
            }
            
            const items = await this.executeQuery(`
                SELECT poi.*, m.name as material_name 
                FROM purchase_order_items poi 
                LEFT JOIN materials m ON poi.material_id = m.id 
                WHERE poi.purchase_order_id = ? 
                ORDER BY poi.id ASC
            `, [id]);
            
            return { ...po, items };
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Create purchase order
     */
    async createPurchaseOrder(orderData) {
        this.db = await getDatabase();
        
        try {
            const { supplier_id, pr_id = null, notes = '', items = [] } = orderData;
            
            // Validate payload
            const validation = this.validatePOPayload(orderData);
            if (!validation.valid) {
                throw new ValidationError('Invalid purchase order payload', validation.errors);
            }
            
            const poNo = this.generatePONumber();
            
            // Start transaction
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                // Create purchase order
                const insertPO = await this.executeRun(
                    `INSERT INTO purchase_orders (po_number, supplier_id, status, pr_id, notes)
                     VALUES (?, ?, 'DRAFT', ?, ?)`,
                    [poNo, supplier_id, pr_id, notes]
                );
                
                const poId = insertPO.lastID;
                
                // Insert items
                for (const item of items) {
                    if (!item.material_id || !Number.isFinite(Number(item.ordered_qty)) || Number(item.ordered_qty) <= 0) {
                        throw new ValidationError('Invalid PO items');
                    }
                    
                    const qty = Number(item.ordered_qty);
                    const unitPrice = Number(item.price || 0);
                    const total = qty * unitPrice;
                    
                    await this.executeRun(
                        `INSERT INTO purchase_order_items (
                           purchase_order_id,
                           material_id,
                           ordered_qty,
                           unit,
                           price,
                           currency,
                           remarks,
                           quantity_needed,
                           unit_cost,
                           total_cost
                         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            poId,
                            item.material_id,
                            qty,
                            item.unit || '',
                            unitPrice,
                            item.currency || 'EGP',
                            item.remarks || '',
                            qty,
                            unitPrice,
                            total
                        ]
                    );
                }
                
                await this.executeRun('COMMIT');
                
                // Return created PO with supplier info
                return await this.executeGet(`
                    SELECT po.*, s.name as supplier_name 
                    FROM purchase_orders po 
                    LEFT JOIN suppliers s ON po.supplier_id = s.id 
                    WHERE po.id = ?
                `, [poId]);
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Update purchase order
     */
    async updatePurchaseOrder(id, updateData, isAdmin = false) {
        this.db = await getDatabase();
        
        try {
            const { supplier_id, notes, items } = updateData;
            
            // Get current PO
            const po = await this.executeGet('SELECT * FROM purchase_orders WHERE id = ?', [id]);
            if (!po) {
                throw new NotFoundError('Purchase order not found');
            }
            
            // Enforce status and role-based edit guards
            const status = String(po.status || '').toUpperCase();
            
            if (status === 'POSTED') {
                throw new ValidationError('Editing is blocked for POSTED purchase orders');
            }
            
            if ((status === 'APPROVED' || status === 'ISSUED') && !isAdmin) {
                throw new ValidationError('Only admin can edit APPROVED or ISSUED purchase orders');
            }
            
            if (!(status === 'DRAFT' || status === 'APPROVED' || status === 'ISSUED')) {
                throw new ValidationError(`Editing not allowed for status ${status}`);
            }
            
            // Start transaction
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                // Update header
                await this.executeRun(
                    `UPDATE purchase_orders SET supplier_id = COALESCE(?, supplier_id), notes = COALESCE(?, notes), updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [supplier_id || null, notes ?? null, id]
                );
                
                const replaceItems = Array.isArray(items);
                if (!replaceItems) {
                    await this.executeRun('COMMIT');
                    return await this.getPurchaseOrderById(id);
                }
                
                // Validate items structure
                const v = this.validatePOItems(items);
                if (!v.valid) {
                    throw new ValidationError('Invalid PO items', v.errors);
                }
                
                // Referential integrity check for materials
                const materialIds = [...new Set(items.map(it => Number(it.material_id)).filter(n => Number.isInteger(n)))];
                if (materialIds.length > 0) {
                    const placeholders = materialIds.map(() => '?').join(',');
                    const existingMaterials = await this.executeQuery(
                        `SELECT id FROM materials WHERE id IN (${placeholders})`,
                        materialIds
                    );
                    const found = new Set(existingMaterials.map(r => Number(r.id)));
                    const missing = materialIds.filter(id => !found.has(id));
                    if (missing.length > 0) {
                        throw new ValidationError('Unknown materials referenced', { missing_material_ids: missing });
                    }
                }
                
                // Replace items atomically
                await this.executeRun('DELETE FROM purchase_order_items WHERE purchase_order_id = ?', [id]);
                
                if (items.length === 0) {
                    await this.executeRun('COMMIT');
                    return await this.getPurchaseOrderById(id);
                }
                
                // Insert new items
                for (const item of items) {
                    const qty = Number(item.ordered_qty);
                    const price = Number(item.price ?? 0);
                    
                    await this.executeRun(
                        `INSERT INTO purchase_order_items (
                           purchase_order_id,
                           material_id,
                           ordered_qty,
                           unit,
                           price,
                           currency,
                           remarks
                         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            id,
                            Number(item.material_id),
                            qty,
                            item.unit || '',
                            price,
                            item.currency || 'EGP',
                            item.remarks || ''
                        ]
                    );
                }
                
                await this.executeRun('COMMIT');
                
                return await this.getPurchaseOrderById(id);
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Delete purchase order
     */
    async deletePurchaseOrder(id) {
        this.db = await getDatabase();
        
        try {
            // Verify PO exists
            const po = await this.executeGet('SELECT status FROM purchase_orders WHERE id = ?', [id]);
            if (!po) {
                throw new NotFoundError('Purchase order not found');
            }
            
            // Allow deletion for all statuses
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                await this.executeRun('DELETE FROM purchase_order_items WHERE purchase_order_id = ?', [id]);
                await this.executeRun('DELETE FROM purchase_orders WHERE id = ?', [id]);
                await this.executeRun('COMMIT');
                
                return { message: 'Purchase order deleted successfully' };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }

    /**
     * Generate purchase orders from approved purchase request
     */
    async generatePurchaseOrdersFromPR(prId, supplier_id = null) {
        this.db = await getDatabase();
        
        try {
            // Load approved items for the PR
            const items = await this.executeQuery(`
                SELECT pri.*, m.name as material_name 
                FROM purchase_request_items pri 
                LEFT JOIN materials m ON pri.material_id = m.id 
                WHERE pri.purchase_request_id = ? AND COALESCE(pri.approved_qty, 0) > 0
            `, [prId]);
            
            if (!items || items.length === 0) {
                throw new ValidationError('No approved items to generate POs');
            }
            
            // Decide grouping
            let groups = new Map();
            if (supplier_id) {
                groups.set(Number(supplier_id), items);
            } else {
                for (const item of items) {
                    const sid = Number(item.supplier_id);
                    if (!sid || Number.isNaN(sid)) {
                        throw new ValidationError(`Item ${item.id} has no supplier; provide supplier_id or set supplier per item`);
                    }
                    if (!groups.has(sid)) groups.set(sid, []);
                    groups.get(sid).push(item);
                }
            }
            
            // Create POs
            await this.executeRun('BEGIN TRANSACTION');
            
            try {
                const createdPOs = [];
                
                for (const [supplierId, supplierItems] of groups) {
                    // Create PO for this supplier
                    const poNo = this.generatePONumber();
                    const poInsert = await this.executeRun(
                        `INSERT INTO purchase_orders (po_number, supplier_id, status, pr_id, notes)
                         VALUES (?, ?, 'DRAFT', ?, 'Generated from PR')`,
                        [poNo, supplierId, prId]
                    );
                    
                    const poId = poInsert.lastID;
                    
                    // Insert items
                    for (const item of supplierItems) {
                        await this.executeRun(
                            `INSERT INTO purchase_order_items (
                               purchase_order_id,
                               material_id,
                               ordered_qty,
                               unit,
                               price,
                               currency,
                               remarks,
                               quantity_needed,
                               unit_cost,
                               total_cost
                             ) VALUES (?, ?, ?, ?, 0, 'EGP', ?, ?, 0, 0)`,
                            [
                                poId,
                                item.material_id,
                                item.approved_qty,
                                item.unit || '',
                                `Generated from PR item ${item.id}`,
                                item.approved_qty
                            ]
                        );
                    }
                    
                    createdPOs.push({ id: poId, po_number: poNo, supplier_id: supplierId });
                }
                
                await this.executeRun('COMMIT');
                
                return { 
                    message: 'Purchase orders generated successfully',
                    purchase_orders: createdPOs,
                    pr_id: prId
                };
                
            } catch (error) {
                await this.executeRun('ROLLBACK');
                throw error;
            }
        } finally {
            if (this.db) this.db.close();
        }
    }
}

module.exports = { PurchaseService };