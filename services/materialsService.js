/**
 * Materials Service Layer
 * Handles all business logic for materials management
 * Provides clean separation between routes and database operations
 */

const { getDatabase } = require('../database/init');
const { UNIT_CATEGORIES, getUnitsForCategory, convertUnits } = require('../utils/unitConversion');
const { validateMaterial } = require('../utils/validation');

class MaterialsService {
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
     * Get all materials with pagination, filtering, and sorting
     */
    async getMaterials(options = {}) {
        const {
            page = 1,
            pageSize = 10,
            search = '',
            sortField = 'name',
            sortOrder = 'ascend',
            categoryId,
            subcategoryId,
            minCost,
            maxCost
        } = options;

        const offset = (page - 1) * pageSize;
        
        // Build WHERE clause
        let whereConditions = [];
        let params = [];
        
        if (search) {
            whereConditions.push('(LOWER(m.name) LIKE ? OR LOWER(m.description) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(sc.name) LIKE ?)');
            const searchTerm = `%${search.toLowerCase()}%`;
            params.push(searchTerm, searchTerm, searchTerm, searchTerm);
        }
        
        if (categoryId) {
            whereConditions.push('m.category_id = ?');
            params.push(categoryId);
        }
        
        if (subcategoryId) {
            whereConditions.push('m.subcategory_id = ?');
            params.push(subcategoryId);
        }
        
        if (!isNaN(minCost)) {
            whereConditions.push('m.current_cost >= ?');
            params.push(minCost);
        }
        
        if (!isNaN(maxCost)) {
            whereConditions.push('m.current_cost <= ?');
            params.push(maxCost);
        }
        
        const whereClause = whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
        
        // Build ORDER BY clause
        const validSortFields = ['name', 'current_cost', 'category_name', 'subcategory_name', 'created_at', 'updated_at'];
        const finalSortField = validSortFields.includes(sortField) ? sortField : 'name';
        const finalSortOrder = sortOrder === 'descend' ? 'DESC' : 'ASC';
        
        const fieldMapping = {
            'name': 'm.name',
            'current_cost': 'm.current_cost',
            'category_name': 'c.name',
            'subcategory_name': 'sc.name',
            'created_at': 'm.created_at',
            'updated_at': 'm.updated_at'
        };
        
        const dbSortField = fieldMapping[finalSortField] || 'm.name';
        
        // Count total records
        const countQuery = `
            SELECT COUNT(*) as total
            FROM materials m
            LEFT JOIN categories c ON m.category_id = c.id
            LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
            ${whereClause}
        `;
        
        const countResult = await this.executeQuery(countQuery, params);
        const total = countResult.total;
        
        // Get paginated data
        const dataQuery = `
            SELECT 
                m.*,
                c.name as category_name,
                sc.name as subcategory_name
            FROM materials m
            LEFT JOIN categories c ON m.category_id = c.id
            LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
            ${whereClause}
            ORDER BY ${dbSortField} ${finalSortOrder}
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
                showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} materials`
            }
        };
    }

    /**
     * Get a specific material by ID with price history count
     */
    async getMaterialById(id) {
        const query = `
            SELECT 
                m.*,
                COUNT(ph.id) as price_history_count,
                c.name as category_name,
                sc.name as subcategory_name
            FROM materials m
            LEFT JOIN price_history ph ON m.id = ph.material_id
            LEFT JOIN categories c ON m.category_id = c.id
            LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
            WHERE m.id = ?
            GROUP BY m.id
        `;
        
        const result = await this.executeQuery(query, [id]);
        return result;
    }

    /**
     * Create a new material
     */
    async createMaterial(materialData) {
        // Validate input
        const validationErrors = validateMaterial(materialData);
        if (validationErrors.length > 0) {
            throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
        }

        const {
            name,
            description,
            unit,
            current_cost,
            category_id,
            subcategory_id,
            supplier,
            part_number,
            manufacturer,
            notes,
            image_path
        } = materialData;

        // Check for duplicate name
        const existingMaterial = await this.executeQuery(
            'SELECT id FROM materials WHERE LOWER(name) = LOWER(?)',
            [name]
        );
        
        if (existingMaterial) {
            throw new Error('Material with this name already exists');
        }

        // Insert material
        const insertQuery = `
            INSERT INTO materials (
                name, description, unit, current_cost, category_id, subcategory_id, 
                supplier, part_number, manufacturer, notes, image_path, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `;
        
        const insertParams = [
            name, description, unit, current_cost, category_id, subcategory_id,
            supplier, part_number, manufacturer, notes, image_path
        ];
        
        const result = await this.executeQuery(insertQuery, insertParams);
        const materialId = result.lastID;
        
        // Add initial price history entry
        await this.executeQuery(
            'INSERT INTO price_history (material_id, cost, effective_date) VALUES (?, ?, datetime("now"))',
            [materialId, current_cost]
        );
        
        return await this.getMaterialById(materialId);
    }

    /**
     * Update an existing material
     */
    async updateMaterial(id, materialData) {
        // Validate input
        const validationErrors = validateMaterial(materialData);
        if (validationErrors.length > 0) {
            throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
        }

        const existingMaterial = await this.getMaterialById(id);
        if (!existingMaterial) {
            throw new Error('Material not found');
        }

        const {
            name,
            description,
            unit,
            current_cost,
            category_id,
            subcategory_id,
            supplier,
            part_number,
            manufacturer,
            notes,
            image_path
        } = materialData;

        // Check for duplicate name (excluding current material)
        const duplicateCheck = await this.executeQuery(
            'SELECT id FROM materials WHERE LOWER(name) = LOWER(?) AND id != ?',
            [name, id]
        );
        
        if (duplicateCheck) {
            throw new Error('Another material with this name already exists');
        }

        // Update material
        const updateQuery = `
            UPDATE materials SET
                name = ?, description = ?, unit = ?, current_cost = ?, 
                category_id = ?, subcategory_id = ?, supplier = ?, part_number = ?, 
                manufacturer = ?, notes = ?, image_path = ?, updated_at = datetime('now')
            WHERE id = ?
        `;
        
        const updateParams = [
            name, description, unit, current_cost, category_id, subcategory_id,
            supplier, part_number, manufacturer, notes, image_path, id
        ];
        
        await this.executeQuery(updateQuery, updateParams);
        
        // Add price history entry if cost changed
        if (current_cost !== existingMaterial.current_cost) {
            await this.executeQuery(
                'INSERT INTO price_history (material_id, cost, effective_date) VALUES (?, ?, datetime("now"))',
                [id, current_cost]
            );
        }
        
        return await this.getMaterialById(id);
    }

    /**
     * Delete a material
     */
    async deleteMaterial(id) {
        const material = await this.getMaterialById(id);
        if (!material) {
            throw new Error('Material not found');
        }

        // Check if material is used in any BOMs
        const bomUsage = await this.executeQuery(
            'SELECT COUNT(*) as count FROM bom_items WHERE material_id = ?',
            [id]
        );
        
        if (bomUsage.count > 0) {
            throw new Error(`Cannot delete material: it is used in ${bomUsage.count} BOM(s)`);
        }

        // Delete material and related data
        await this.executeQuery('DELETE FROM price_history WHERE material_id = ?', [id]);
        await this.executeQuery('DELETE FROM materials WHERE id = ?', [id]);
        
        return { message: 'Material deleted successfully' };
    }

    /**
     * Get price history for a material
     */
    async getPriceHistory(materialId) {
        const query = `
            SELECT * FROM price_history 
            WHERE material_id = ? 
            ORDER BY effective_date DESC
        `;
        
        return await this.executeQuery(query, [materialId], true);
    }

    /**
     * Get materials by category
     */
    async getMaterialsByCategory(categoryId) {
        const query = `
            SELECT m.*, c.name as category_name, sc.name as subcategory_name
            FROM materials m
            LEFT JOIN categories c ON m.category_id = c.id
            LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
            WHERE m.category_id = ?
            ORDER BY m.name ASC
        `;
        
        return await this.executeQuery(query, [categoryId], true);
    }

    /**
     * Search materials by name or description
     */
    async searchMaterials(searchTerm) {
        const query = `
            SELECT m.*, c.name as category_name, sc.name as subcategory_name
            FROM materials m
            LEFT JOIN categories c ON m.category_id = c.id
            LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
            WHERE LOWER(m.name) LIKE LOWER(?) OR LOWER(m.description) LIKE LOWER(?)
            ORDER BY m.name ASC
            LIMIT 50
        `;
        
        const searchParam = `%${searchTerm}%`;
        return await this.executeQuery(query, [searchParam, searchParam], true);
    }

    /**
     * Get material statistics
     */
    async getMaterialStats() {
        const query = `
            SELECT 
                COUNT(*) as total_materials,
                COUNT(DISTINCT category_id) as total_categories,
                AVG(current_cost) as avg_cost,
                MIN(current_cost) as min_cost,
                MAX(current_cost) as max_cost
            FROM materials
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
module.exports = new MaterialsService();