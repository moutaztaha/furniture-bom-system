/**
 * BOMs Service Layer
 * Handles all business logic for BOM (Bill of Materials) management
 * Provides clean separation between routes and database operations
 */

const { getDatabase } = require('../database/init');
const { validateBom } = require('../utils/validation');

class BOMsService {
    constructor() {
        this.db = null;
    }

    async initialize() {
        this.db = await getDatabase();
        return this;
    }

    async close() {
        if (this.db) {
            this.db.close();
            this.db = null;
        }
    }

    /**
     * Get all BOMs with pagination, filtering, and sorting
     */
    async getBOMs(options = {}) {
        const {
            page = 1,
            pageSize = 10,
            search = '',
            sortField = 'name',
            sortOrder = 'ascend',
            categoryId,
            status
        } = options;

        const offset = (page - 1) * pageSize;
        
        // Build WHERE clause
        let whereConditions = [];
        let params = [];
        
        if (search) {
            whereConditions.push('(LOWER(bm.name) LIKE ? OR LOWER(bm.description) LIKE ?)');
            const searchTerm = `%${search.toLowerCase()}%`;
            params.push(searchTerm, searchTerm);
        }
        
        if (categoryId) {
            whereConditions.push('bm.category_id = ?');
            params.push(categoryId);
        }
        
        if (status) {
            whereConditions.push('bm.status = ?');
            params.push(status);
        }
        
        const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
        
        // Build ORDER BY clause
        const validSortFields = ['name', 'description', 'total_cost', 'created_at', 'updated_at'];
        const finalSortField = validSortFields.includes(sortField) ? sortField : 'name';
        const finalSortOrder = sortOrder === 'descend' ? 'DESC' : 'ASC';
        
        // Count total records
        const countQuery = `
            SELECT COUNT(*) as total
            FROM bom_models bm
            ${whereClause}
        `;
        
        const countResult = await this.executeQuery(countQuery, params);
        const total = countResult.total;
        
        // Get paginated data
        const dataQuery = `
            SELECT 
                bm.*,
                c.name as category_name,
                m.name as material_name,
                COUNT(bi.id) as item_count
            FROM bom_models bm
            LEFT JOIN categories c ON bm.category_id = c.id
            LEFT JOIN materials m ON bm.material_id = m.id
            LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
            ${whereClause}
            GROUP BY bm.id
            ORDER BY bm.${finalSortField} ${finalSortOrder}
            LIMIT ? OFFSET ?
        `;
        
        const dataParams = [...params, pageSize, offset];
        const rows = await this.executeQuery(dataQuery, dataParams, true);
        
        return {
            data: rows,
            pagination: {
                current: page,
                pageSize: pageSize,
                total: total,
                showSizeChanger: true,
                showQuickJumper: true,
                showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} BOMs`
            }
        };
    }

    /**
     * Get a specific BOM by ID with all items
     */
    async getBOMById(id) {
        // Get BOM details
        const bomQuery = `
            SELECT 
                bm.*,
                c.name as category_name,
                m.name as material_name
            FROM bom_models bm
            LEFT JOIN categories c ON bm.category_id = c.id
            LEFT JOIN materials m ON bm.material_id = m.id
            WHERE bm.id = ?
        `;
        
        const bom = await this.executeQuery(bomQuery, [id]);
        if (!bom) {
            return null;
        }
        
        // Get BOM items
        const itemsQuery = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.unit,
                m.current_cost,
                c.name as category_name
            FROM bom_items bi
            LEFT JOIN materials m ON bi.material_id = m.id
            LEFT JOIN categories c ON m.category_id = c.id
            WHERE bi.bom_model_id = ?
            ORDER BY bi.id ASC
        `;
        
        const items = await this.executeQuery(itemsQuery, [id], true);
        
        // Calculate total cost
        const totalCost = items.reduce((sum, item) => {
            return sum + (item.quantity * (item.current_cost || 0));
        }, 0);
        
        return {
            ...bom,
            items: items,
            total_cost: totalCost,
            item_count: items.length
        };
    }

    /**
     * Create a new BOM
     */
    async createBOM(bomData) {
        // Validate input
        const validationErrors = validateBom(bomData);
        if (validationErrors.length > 0) {
            throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
        }

        const {
            name,
            description,
            category_id,
            material_id,
            revision,
            notes,
            items
        } = bomData;

        // Check for duplicate name
        const existingBOM = await this.executeQuery(
            'SELECT id FROM bom_models WHERE LOWER(name) = LOWER(?)',
            [name]
        );
        
        if (existingBOM) {
            throw new Error('BOM with this name already exists');
        }

        // Insert BOM
        const insertQuery = `
            INSERT INTO bom_models (
                name, description, category_id, material_id, revision, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `;
        
        const insertParams = [name, description, category_id, material_id, revision, notes];
        const result = await this.executeQuery(insertQuery, insertParams);
        const bomId = result.lastID;
        
        // Insert BOM items if provided
        if (items && items.length > 0) {
            await this.createBOMItems(bomId, items);
        }
        
        return await this.getBOMById(bomId);
    }

    /**
     * Update an existing BOM
     */
    async updateBOM(id, bomData) {
        // Validate input
        const validationErrors = validateBom(bomData);
        if (validationErrors.length > 0) {
            throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
        }

        const existingBOM = await this.getBOMById(id);
        if (!existingBOM) {
            throw new Error('BOM not found');
        }

        const {
            name,
            description,
            category_id,
            material_id,
            revision,
            notes,
            items
        } = bomData;

        // Check for duplicate name (excluding current BOM)
        const duplicateCheck = await this.executeQuery(
            'SELECT id FROM bom_models WHERE LOWER(name) = LOWER(?) AND id != ?',
            [name, id]
        );
        
        if (duplicateCheck) {
            throw new Error('Another BOM with this name already exists');
        }

        // Update BOM
        const updateQuery = `
            UPDATE bom_models SET
                name = ?, description = ?, category_id = ?, material_id = ?, 
                revision = ?, notes = ?, updated_at = datetime('now')
            WHERE id = ?
        `;
        
        const updateParams = [name, description, category_id, material_id, revision, notes, id];
        await this.executeQuery(updateQuery, updateParams);
        
        // Update BOM items if provided
        if (items && items.length > 0) {
            // Delete existing items and create new ones
            await this.executeQuery('DELETE FROM bom_items WHERE bom_model_id = ?', [id]);
            await this.createBOMItems(id, items);
        }
        
        return await this.getBOMById(id);
    }

    /**
     * Delete a BOM
     */
    async deleteBOM(id) {
        const bom = await this.getBOMById(id);
        if (!bom) {
            throw new Error('BOM not found');
        }

        // Check if BOM is used in any orders
        const orderUsage = await this.executeQuery(
            'SELECT COUNT(*) as count FROM order_items WHERE bom_model_id = ?',
            [id]
        );
        
        if (orderUsage.count > 0) {
            throw new Error(`Cannot delete BOM: it is used in ${orderUsage.count} order(s)`);
        }

        // Delete BOM items first
        await this.executeQuery('DELETE FROM bom_items WHERE bom_model_id = ?', [id]);
        
        // Delete BOM
        await this.executeQuery('DELETE FROM bom_models WHERE id = ?', [id]);
        
        return { message: 'BOM deleted successfully' };
    }

    /**
     * Get BOM items for a specific BOM
     */
    async getBOMItems(bomId) {
        const query = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.unit,
                m.current_cost,
                c.name as category_name
            FROM bom_items bi
            LEFT JOIN materials m ON bi.material_id = m.id
            LEFT JOIN categories c ON m.category_id = c.id
            WHERE bi.bom_model_id = ?
            ORDER BY bi.id ASC
        `;
        
        return await this.executeQuery(query, [bomId], true);
    }

    /**
     * Add item to BOM
     */
    async addBOMItem(bomId, itemData) {
        const { material_id, quantity, unit, notes } = itemData;
        
        // Validate material exists
        const material = await this.executeQuery(
            'SELECT id FROM materials WHERE id = ?',
            [material_id]
        );
        
        if (!material) {
            throw new Error('Material not found');
        }

        // Check if item already exists
        const existingItem = await this.executeQuery(
            'SELECT id FROM bom_items WHERE bom_model_id = ? AND material_id = ?',
            [bomId, material_id]
        );
        
        if (existingItem) {
            throw new Error('This material is already in the BOM');
        }

        const insertQuery = `
            INSERT INTO bom_items (bom_model_id, material_id, quantity, unit, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `;
        
        const result = await this.executeQuery(insertQuery, [bomId, material_id, quantity, unit, notes]);
        
        return await this.getBOMItemById(result.lastID);
    }

    /**
     * Update BOM item
     */
    async updateBOMItem(itemId, itemData) {
        const { quantity, unit, notes } = itemData;
        
        const existingItem = await this.getBOMItemById(itemId);
        if (!existingItem) {
            throw new Error('BOM item not found');
        }

        const updateQuery = `
            UPDATE bom_items SET
                quantity = ?, unit = ?, notes = ?, updated_at = datetime('now')
            WHERE id = ?
        `;
        
        await this.executeQuery(updateQuery, [quantity, unit, notes, itemId]);
        
        return await this.getBOMItemById(itemId);
    }

    /**
     * Delete BOM item
     */
    async deleteBOMItem(itemId) {
        const item = await this.getBOMItemById(itemId);
        if (!item) {
            throw new Error('BOM item not found');
        }

        await this.executeQuery('DELETE FROM bom_items WHERE id = ?', [itemId]);
        
        return { message: 'BOM item deleted successfully' };
    }

    /**
     * Get BOM item by ID
     * @private
     */
    async getBOMItemById(itemId) {
        const query = `
            SELECT 
                bi.*,
                m.name as material_name,
                m.unit,
                m.current_cost,
                c.name as category_name
            FROM bom_items bi
            LEFT JOIN materials m ON bi.material_id = m.id
            LEFT JOIN categories c ON m.category_id = c.id
            WHERE bi.id = ?
        `;
        
        return await this.executeQuery(query, [itemId]);
    }

    /**
     * Create multiple BOM items
     * @private
     */
    async createBOMItems(bomId, items) {
        return new Promise((resolve, reject) => {
            this.db.serialize(() => {
                this.db.run('BEGIN');
                
                const stmt = this.db.prepare(`
                    INSERT INTO bom_items (bom_model_id, material_id, quantity, unit, notes, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
                `);
                
                let pending = items.length;
                let failed = false;
                
                items.forEach(item => {
                    stmt.run([bomId, item.material_id, item.quantity, item.unit || 'pcs', item.notes || ''], (err) => {
                        if (err) {
                            failed = true;
                            this.db.run('ROLLBACK');
                            reject(err);
                        } else if (--pending === 0) {
                            stmt.finalize((fe) => {
                                if (fe || failed) {
                                    this.db.run('ROLLBACK');
                                    reject(fe || new Error('Failed to insert items'));
                                } else {
                                    this.db.run('COMMIT');
                                    resolve();
                                }
                            });
                        }
                    });
                });
            });
        });
    }

    /**
     * Get BOMs by category
     */
    async getBOMsByCategory(categoryId) {
        const query = `
            SELECT 
                bm.*,
                c.name as category_name,
                COUNT(bi.id) as item_count
            FROM bom_models bm
            LEFT JOIN categories c ON bm.category_id = c.id
            LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
            WHERE bm.category_id = ?
            GROUP BY bm.id
            ORDER BY bm.name ASC
        `;
        
        return await this.executeQuery(query, [categoryId], true);
    }

    /**
     * Search BOMs by name or description
     */
    async searchBOMs(searchTerm) {
        const query = `
            SELECT 
                bm.*,
                c.name as category_name,
                COUNT(bi.id) as item_count
            FROM bom_models bm
            LEFT JOIN categories c ON bm.category_id = c.id
            LEFT JOIN bom_items bi ON bm.id = bi.bom_model_id
            WHERE LOWER(bm.name) LIKE LOWER(?) OR LOWER(bm.description) LIKE LOWER(?)
            GROUP BY bm.id
            ORDER BY bm.name ASC
            LIMIT 50
        `;
        
        const searchParam = `%${searchTerm}%`;
        return await this.executeQuery(query, [searchParam, searchParam], true);
    }

    /**
     * Get BOM statistics
     */
    async getBOMStats() {
        const query = `
            SELECT 
                COUNT(*) as total_boms,
                COUNT(DISTINCT category_id) as total_categories,
                AVG(item_count) as avg_items_per_bom
            FROM bom_models bm
            LEFT JOIN (
                SELECT bom_model_id, COUNT(*) as item_count
                FROM bom_items
                GROUP BY bom_model_id
            ) bi ON bm.id = bi.bom_model_id
        `;
        
        return await this.executeQuery(query);
    }

    /**
     * Execute a database query and return results
     * @private
     */
    async executeQuery(query, params = [], multiple = false) {
        return new Promise((resolve, reject) => {
            if (multiple) {
                this.db.all(query, params, (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                });
            } else {
                this.db.get(query, params, (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                });
            }
        });
    }
}

// Export singleton instance
module.exports = new BOMsService();