/**
 * Materials API Routes
 * Handles all material-related operations including CRUD and price history
 */

const express = require('express');
const multer = require('multer');
const xlsx = require('xlsx');
const ExcelJS = require('exceljs');
const path = require('path');
const { getDatabase } = require('../database/init');
const {
    UNIT_CATEGORIES,
    getUnitsForCategory,
    getCategoryForUnit,
    convertUnits,
    calculatePurchaseQuantity,
    formatUnitName
} = require('../utils/unitConversion');

// Import audit middleware and logging
const { autoAuditMiddleware, auditLog, ENTITY_TYPES } = require('../middleware/auditMiddleware');
const { materialsCache, invalidateCacheMiddleware } = require('../middleware/cache');
const authenticateToken = (req, res, next) => next();
const checkPermission = () => (req, res, next) => next();
const { validateBody } = require('../middleware/validation');

const router = express.Router();

// Apply automatic audit logging for all material operations
router.use(autoAuditMiddleware(ENTITY_TYPES.MATERIAL));

// Configure multer for file uploads
const upload = multer({
    dest: 'uploads/',
    fileFilter: (req, file, cb) => {
        const allowedExts = ['.xlsx', '.xls', '.csv'];
        const fileExt = path.extname(file.originalname || '').toLowerCase();
        if (allowedExts.includes(fileExt)) {
            cb(null, true);
        } else {
            // Avoid throwing to prevent 500; return 400 in route
            req.fileValidationError = 'Only spreadsheet files (.xlsx, .xls, .csv) are allowed';
            cb(null, false);
        }
    }
});

/**
 * GET /api/materials
 * Retrieve all materials with pagination, filtering, and sorting
 */
router.get('/', materialsCache, async (req, res) => {
    console.log('Materials GET request received');
    const db = await getDatabase();

    // Extract query parameters
    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 10;
    const search = req.query.search || '';
    const sortField = req.query.sortField || 'name';
    const sortOrder = req.query.sortOrder || 'ascend';
    const categoryId = req.query.categoryId;
    const subcategoryId = req.query.subcategoryId;
    const minCost = parseFloat(req.query.minCost);
    const maxCost = parseFloat(req.query.maxCost);

    // Calculate offset
    const offset = (page - 1) * pageSize;

    // Build WHERE clause
    let whereConditions = [];
    let params = [];

    console.log('Building query conditions...');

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

    // Map frontend field names to database field names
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

    console.log('Executing count query...');
    db.get(countQuery, params, (err, countResult) => {
        if (err) {
            console.error('Error counting materials:', err);
            res.status(500).json({ error: 'Failed to count materials' });
            db.close();
            return;
        }

        console.log('Count query completed, total:', countResult.total);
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

        console.log('Executing data query...');
        db.all(dataQuery, dataParams, (err, rows) => {
            if (err) {
                console.error('Error fetching materials:', err);
                res.status(500).json({ error: 'Failed to fetch materials' });
            } else {
                console.log('Data query completed, rows:', rows.length);
                res.json({
                    data: rows,
                    pagination: {
                        current: page,
                        pageSize: pageSize,
                        total: total,
                        showSizeChanger: true,
                        showQuickJumper: true,
                        showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} materials`
                    }
                });
            }
            db.close();
        });
    });
});

/**
 * GET /api/materials/:id
 * Retrieve a specific material by ID
 */
router.get('/:id', async (req, res, next) => {
    const db = await getDatabase();
    const materialId = req.params.id;

    // If the id is not purely numeric, this is likely a named route like '/search'
    // Defer to the next matching route to avoid unintended capture by '/:id'
    if (!/^\d+$/.test(materialId)) {
        return next();
    }

    const query = `
        SELECT 
            m.*,
            COUNT(ph.id) as price_history_count,
            MAX(ph.effective_date) as last_price_update
        FROM materials m
        LEFT JOIN material_price_history ph ON m.id = ph.material_id
        WHERE m.id = ?
        GROUP BY m.id
    `;

    db.get(query, [materialId], (err, row) => {
        if (err) {
            console.error('Error fetching material:', err);
            res.status(500).json({ error: 'Failed to fetch material' });
        } else if (!row) {
            res.status(404).json({ error: 'Material not found' });
        } else {
            res.json(row);
        }
        db.close();
    });
});

/**
 * POST /api/materials
 * Create a new material
 */
router.post('/', authenticateToken, checkPermission('materials', 'create'), validateBody({
    name: { required: true, type: 'string', minLength: 1 },
    consumption_unit: { required: false, type: 'string' },
    category_id: { required: false, type: 'number', min: 1 }
}), invalidateCacheMiddleware(['materials', 'analytics']), async (req, res) => {
    const {
        name,
        brand,
        current_cost,
        description,
        image_path,
        category_id,
        subcategory_id,
        purchase_unit,
        consumption_unit,
        stock_unit,
        issue_unit,
        bom_unit,
        purchase_pack_size,
        purchase_to_stock,
        issue_to_stock,
        bom_to_stock,
        unit_category,
        custom_conversions,
        material_category
    } = req.body;

    if (!name || current_cost === undefined) {
        return res.status(400).json({ error: 'Name and cost are required' });
    }

    // Set defaults for unit conversion fields
    const finalStockUnit = stock_unit || consumption_unit || 'pcs';
    const finalConsumptionUnit = consumption_unit || finalStockUnit;
    const finalBomUnit = bom_unit || finalStockUnit;
    const finalPurchaseUnit = purchase_unit || finalStockUnit;
    const finalIssueUnit = issue_unit || finalStockUnit;
    const finalPurchasePackSize = purchase_pack_size || 1;
    const finalPurchaseToStock = purchase_to_stock || 1;
    const finalIssueToStock = issue_to_stock || 1;
    const finalBomToStock = bom_to_stock || 1;
    const finalUnitCategory = unit_category || 'COUNT';
    const finalCustomConversions = custom_conversions || '{}';
    const finalMaterialCategory = material_category || 'PRODUCTION';

    const db = await getDatabase();

    db.serialize(() => {
        // Insert material
        const insertMaterial = `
            INSERT INTO materials (
                name, brand, current_cost, description, image_path,
                category_id, subcategory_id, purchase_unit, consumption_unit,
                stock_unit, issue_unit, bom_unit, purchase_pack_size,
                purchase_to_stock, issue_to_stock, bom_to_stock,
                unit_category, custom_conversions, material_category, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        `;

        db.run(insertMaterial, [
            name, brand, current_cost, description, image_path,
            category_id, subcategory_id, finalPurchaseUnit, finalConsumptionUnit,
            finalStockUnit, finalIssueUnit,
            finalBomUnit, finalPurchasePackSize,
            finalPurchaseToStock, finalIssueToStock, finalBomToStock,
            finalUnitCategory, finalCustomConversions, finalMaterialCategory
        ], function (err) {
            if (err) {
                console.error('Error creating material:', err);
                if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.code === '23505') {
                    res.status(409).json({ error: 'Material with this name already exists' });
                } else {
                    res.status(500).json({ error: 'Failed to create material' });
                }
                db.close();
                return;
            }

            const materialId = this.lastID;

            // Insert initial price history
            const insertPriceHistory = `
                INSERT INTO material_price_history (material_id, price, effective_date, notes)
                VALUES (?, ?, CURRENT_TIMESTAMP, 'Initial price')
            `;

            db.run(insertPriceHistory, [materialId, current_cost], (err) => {
                if (err) {
                    console.error('Error creating price history:', err);
                }

                // Return the created material with category info
                const query = `
                    SELECT 
                        m.*,
                        c.name as category_name,
                        sc.name as subcategory_name
                    FROM materials m
                    LEFT JOIN categories c ON m.category_id = c.id
                    LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
                    WHERE m.id = ?
                `;

                db.get(query, [materialId], (err, row) => {
                    if (err) {
                        console.error('Error fetching created material:', err);
                        res.status(500).json({ error: 'Material created but failed to fetch' });
                    } else {
                        res.status(201).json(row);
                    }
                    db.close();
                });
            });
        });
    });
});

/**
 * PUT /api/materials/:id
 * Update an existing material
 */
router.put('/:id', authenticateToken, checkPermission('materials', 'update'), validateBody({
    name: { required: true, type: 'string', minLength: 1 }
}), invalidateCacheMiddleware(['materials', 'analytics']), async (req, res) => {
    const materialId = req.params.id;
    const {
        name,
        brand,
        current_cost,
        description,
        image_path,
        category_id,
        subcategory_id,
        purchase_unit,
        consumption_unit,
        stock_unit,
        issue_unit,
        bom_unit,
        purchase_pack_size,
        purchase_to_stock,
        issue_to_stock,
        bom_to_stock,
        unit_category,
        custom_conversions,
        material_category
    } = req.body;

    if (!name || current_cost === undefined) {
        return res.status(400).json({ error: 'Name and cost are required' });
    }

    const db = await getDatabase();

    db.serialize(() => {
        // Get current material to check if cost changed
        db.get('SELECT * FROM materials WHERE id = ?', [materialId], (err, currentMaterial) => {
            if (err) {
                console.error('Error fetching current material:', err);
                res.status(500).json({ error: 'Failed to fetch current material' });
                db.close();
                return;
            }

            if (!currentMaterial) {
                res.status(404).json({ error: 'Material not found' });
                db.close();
                return;
            }

            // Set defaults for unit conversion fields
            const finalStockUnit = stock_unit || currentMaterial.stock_unit || consumption_unit || 'pcs';
            const finalConsumptionUnit = consumption_unit || finalStockUnit;
            const finalBomUnit = bom_unit || currentMaterial.bom_unit || finalStockUnit;
            const finalPurchaseUnit = purchase_unit || currentMaterial.purchase_unit || finalStockUnit;
            const finalIssueUnit = issue_unit || currentMaterial.issue_unit || finalStockUnit;
            const finalPurchasePackSize = purchase_pack_size || currentMaterial.purchase_pack_size || 1;
            const finalPurchaseToStock = purchase_to_stock ?? currentMaterial.purchase_to_stock ?? 1;
            const finalIssueToStock = issue_to_stock ?? currentMaterial.issue_to_stock ?? 1;
            const finalBomToStock = bom_to_stock ?? currentMaterial.bom_to_stock ?? 1;
            const finalUnitCategory = unit_category || currentMaterial.unit_category || 'COUNT';
            const finalCustomConversions = custom_conversions || currentMaterial.custom_conversions || '{}';
            const finalMaterialCategory = material_category || currentMaterial.material_category || 'PRODUCTION';

            // Update material
            const updateMaterial = `
                UPDATE materials 
                SET name = ?, brand = ?, current_cost = ?, description = ?, image_path = ?,
                    category_id = ?, subcategory_id = ?, purchase_unit = ?, consumption_unit = ?,
                    stock_unit = ?, issue_unit = ?,
                    bom_unit = ?, purchase_pack_size = ?,
                    purchase_to_stock = ?, issue_to_stock = ?, bom_to_stock = ?,
                    unit_category = ?, custom_conversions = ?, material_category = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `;

            db.run(updateMaterial, [
                name, brand, current_cost, description, image_path,
                category_id, subcategory_id, finalPurchaseUnit, finalConsumptionUnit,
                finalStockUnit, finalIssueUnit,
                finalBomUnit, finalPurchasePackSize,
                finalPurchaseToStock, finalIssueToStock, finalBomToStock,
                finalUnitCategory, finalCustomConversions, finalMaterialCategory, materialId
            ], function (err) {
                if (err) {
                    console.error('Error updating material:', err);
                    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.code === '23505') {
                        res.status(409).json({ error: 'Material with this name already exists' });
                    } else {
                        res.status(500).json({ error: 'Failed to update material' });
                    }
                    db.close();
                    return;
                }

                // If cost changed, add to price history
                if (parseFloat(current_cost) !== parseFloat(currentMaterial.current_cost)) {
                    const insertPriceHistory = `
                        INSERT INTO material_price_history (material_id, price, effective_date, notes)
                        VALUES (?, ?, CURRENT_TIMESTAMP, 'Price updated')
                    `;

                    db.run(insertPriceHistory, [materialId, current_cost], (err) => {
                        if (err) {
                            console.error('Error updating price history:', err);
                        }
                    });
                }

                // Return updated material with category info
                const query = `
                    SELECT 
                        m.*,
                        c.name as category_name,
                        sc.name as subcategory_name
                    FROM materials m
                    LEFT JOIN categories c ON m.category_id = c.id
                    LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
                    WHERE m.id = ?
                `;

                db.get(query, [materialId], (err, row) => {
                    if (err) {
                        console.error('Error fetching updated material:', err);
                        res.status(500).json({ error: 'Material updated but failed to fetch' });
                    } else {
                        res.json(row);
                    }
                    db.close();
                });
            });
        });
    });
});

/**
 * DELETE /api/materials/:id
 * Delete a material (if not used in any BOM)
 */
router.delete('/:id', authenticateToken, checkPermission('materials', 'delete'), invalidateCacheMiddleware(['materials', 'analytics']), async (req, res) => {
    const materialId = req.params.id;
    const db = await getDatabase();
    const fs = require('fs');
    const path = require('path');
    const uploadsDir = path.join(__dirname, '..', 'uploads');

    // Check if material is used in any BOM
    const checkUsage = `
        SELECT COUNT(*) as usage_count
        FROM bom_items bi
        INNER JOIN bom_models bm ON bi.bom_model_id = bm.id
        WHERE bi.material_id = ?
    `;

    db.get(checkUsage, [materialId], (err, result) => {
        if (err) {
            console.error('Error checking material usage:', err);
            res.status(500).json({ error: 'Failed to check material usage' });
            db.close();
            return;
        }

        if (result.usage_count > 0) {
            res.status(409).json({
                error: 'Cannot delete material that is used in BOMs',
                usage_count: result.usage_count
            });
            db.close();
            return;
        }

        // Fetch image path before deletion so we can clean up the file
        db.get('SELECT image_path FROM materials WHERE id = ?', [materialId], (imgErr, imgRow) => {
            if (imgErr) {
                console.error('Error fetching material image:', imgErr);
            }

            // Delete material (price history will be deleted by CASCADE)
            db.run('DELETE FROM materials WHERE id = ?', [materialId], function (err) {
                if (err) {
                    console.error('Error deleting material:', err);
                    res.status(500).json({ error: 'Failed to delete material' });
                    db.close();
                    return;
                } else if (this.changes === 0) {
                    res.status(404).json({ error: 'Material not found' });
                    db.close();
                    return;
                }

                // Attempt to delete image file if no other materials or entities reference it
                const rel = (imgRow?.image_path || '').trim();
                if (rel && rel.startsWith('/uploads/')) {
                    db.get('SELECT COUNT(*) as cnt FROM materials WHERE image_path = ?', [rel], (countErr, countRow) => {
                        if (countErr) {
                            console.error('Error counting image references:', countErr);
                            res.json({ message: 'Material deleted successfully' });
                            db.close();
                            return;
                        }

                        const materialsCnt = countRow?.cnt || 0;

                        const checkOtherRefs = (cb) => {
                            // Check BOM models and product bundles for any references to the same path
                            db.get('SELECT COUNT(*) as cnt FROM bom_models WHERE image_url = ? OR technical_drawing_url = ?', [rel, rel], (err1, row1) => {
                                if (err1) { console.error('Error counting BOM image references:', err1); return cb(0); }
                                const bomCnt = row1?.cnt || 0;
                                db.get('SELECT COUNT(*) as cnt FROM product_bundles WHERE image_url = ?', [rel], (err2, row2) => {
                                    if (err2) { console.error('Error counting bundle image references:', err2); return cb(bomCnt); }
                                    const bundleCnt = row2?.cnt || 0;
                                    cb(bomCnt + bundleCnt);
                                });
                            });
                        };

                        checkOtherRefs((otherCnt) => {
                            if (materialsCnt === 0 && otherCnt === 0) {
                                const filename = path.basename(rel);
                                const full = path.join(uploadsDir, filename);
                                try { if (fs.existsSync(full)) fs.unlinkSync(full); } catch (e) {
                                    console.warn('Failed to delete image file for material', materialId, e.message);
                                }
                            }
                            res.json({ message: 'Material deleted successfully' });
                            db.close();
                        });
                    });
                } else {
                    res.json({ message: 'Material deleted successfully' });
                    db.close();
                }
            });
        });
    });
});

// Delete ALL materials (explicit confirmation required)
router.delete('/', authenticateToken, checkPermission('materials', 'delete'), invalidateCacheMiddleware(['materials', 'analytics']), async (req, res) => {
    const db = await getDatabase();
    const fs = require('fs');
    const path = require('path');
    const uploadsDir = path.join(__dirname, '..', 'uploads');

    // Promisified helpers
    const run = (sql, params = []) => new Promise((resolve, reject) => db.run(sql, params, (err) => err ? reject(err) : resolve()));
    const all = (sql, params = []) => new Promise((resolve, reject) => db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows)));

    let inTxn = false;
    try {
        const confirmAll = String(req.query.all || req.body?.all || '').toLowerCase() === 'true';
        if (!confirmAll) {
            return res.status(400).json({ error: "Set 'all=true' to confirm deleting all materials" });
        }

        // Start transaction
        await run('BEGIN');
        inTxn = true;

        // Collect distinct image paths prior to deletion (consistent snapshot)
        const rows = await all("SELECT DISTINCT image_path FROM materials WHERE image_path IS NOT NULL AND TRIM(image_path) <> ''");
        const imagePaths = (rows || []).map(r => (r.image_path || '').trim()).filter(p => p && p.startsWith('/uploads/'));

        // Delete dependent records first, then materials
        await run('DELETE FROM material_price_history');
        await run('DELETE FROM materials');

        // Commit the deletion
        await run('COMMIT');
        inTxn = false;

        // Remove corresponding image files (deduped) after DB commit
        const uniqueFiles = Array.from(new Set(imagePaths.map(p => path.basename(p))));
        let deletedImages = 0;
        const failedImages = [];

        // Helper to check other references for a given relative path
        const checkOtherRefs = (relPath) => new Promise((resolve) => {
            db.get('SELECT COUNT(*) as cnt FROM bom_models WHERE image_url = ? OR technical_drawing_url = ?', [relPath, relPath], (err1, row1) => {
                if (err1) { console.error('Error counting BOM image references:', err1); return resolve(0); }
                const bomCnt = row1?.cnt || 0;
                db.get('SELECT COUNT(*) as cnt FROM product_bundles WHERE image_url = ?', [relPath], (err2, row2) => {
                    if (err2) { console.error('Error counting bundle image references:', err2); return resolve(bomCnt); }
                    const bundleCnt = row2?.cnt || 0;
                    resolve(bomCnt + bundleCnt);
                });
            });
        });

        for (const filename of uniqueFiles) {
            const relPath = `/uploads/${filename}`;
            const full = path.join(uploadsDir, filename);
            try {
                const otherCnt = await checkOtherRefs(relPath);
                if (otherCnt === 0 && fs.existsSync(full)) {
                    fs.unlinkSync(full);
                    deletedImages += 1;
                }
            } catch (e) {
                failedImages.push(filename);
            }
        }

        res.json({ message: 'All materials deleted', deleted_image_files: deletedImages, failed_images: failedImages.length ? failedImages : null });
    } catch (error) {
        // Attempt rollback if we were in a transaction
        if (inTxn) {
            try { await run('ROLLBACK'); } catch (e) { /* ignore */ }
        }

        console.error('Error deleting all materials:', error);
        // PostgreSQL foreign key violation (code 23503)
        if (error && (error.code === '23503' || /foreign key/i.test(error.message || ''))) {
            return res.status(409).json({
                error: 'Foreign key constraint prevented deletion of materials',
                detail: error.detail || error.message
            });
        }
        // PostgreSQL lock timeout / deadlock (55P03 / 40P01)
        if (error && (error.code === '55P03' || error.code === '40P01' || /deadlock|lock/i.test(error.message || ''))) {
            return res.status(503).json({ error: 'Database is busy. Please retry in a moment.' });
        }
        // PostgreSQL unique/check constraint (23505/23514)
        if (error && (error.code === '23505' || error.code === '23514')) {
            return res.status(409).json({ error: 'Database constraint prevented deletion of materials.' });
        }
        res.status(500).json({ error: 'Failed to delete all materials' });
    } finally {
        db.close();
    }
});

/**
 * GET /api/materials/:id/price-history
 * Get price history for a specific material
 */
router.get('/:id/price-history', async (req, res) => {
    const materialId = req.params.id;
    const db = await getDatabase();

    const query = `
        SELECT 
            ph.*,
            m.name as material_name,
            m.consumption_unit as unit
        FROM material_price_history ph
        JOIN materials m ON ph.material_id = m.id
        WHERE ph.material_id = ?
        ORDER BY ph.effective_date DESC
    `;

    db.all(query, [materialId], (err, rows) => {
        if (err) {
            console.error('Error fetching price history:', err);
            res.status(500).json({ error: 'Failed to fetch price history' });
        } else {
            res.json(rows);
        }
        db.close();
    });
});

/**
 * GET /api/materials/:id/price-at-date
 * Get material price at a specific date
 */
router.get('/:id/price-at-date', async (req, res) => {
    const materialId = req.params.id;
    const { date } = req.query;

    if (!date) {
        return res.status(400).json({ error: 'Date parameter is required' });
    }

    const db = await getDatabase();

    const query = `
        SELECT 
            ph.price,
            ph.effective_date,
            m.name as material_name,
            m.consumption_unit as unit
        FROM material_price_history ph
        JOIN materials m ON ph.material_id = m.id
        WHERE ph.material_id = ? AND ph.effective_date <= ?
        ORDER BY ph.effective_date DESC
        LIMIT 1
    `;

    db.get(query, [materialId, date], (err, row) => {
        if (err) {
            console.error('Error fetching historical price:', err);
            res.status(500).json({ error: 'Failed to fetch historical price' });
        } else if (!row) {
            res.status(404).json({ error: 'No price found for the specified date' });
        } else {
            res.json(row);
        }
        db.close();
    });
});

/**
 * POST /api/materials/import-excel
 * Import materials from Excel file
 */
router.post('/import-excel', authenticateToken, checkPermission('materials', 'create'), invalidateCacheMiddleware(['materials', 'analytics']), upload.single('file'), async (req, res) => {
    if (req.fileValidationError) {
        return res.status(400).json({ error: req.fileValidationError });
    }
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    try {
        // Read Excel file
        const workbook = xlsx.readFile(req.file.path);
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const data = xlsx.utils.sheet_to_json(worksheet);

        if (data.length === 0) {
            return res.status(400).json({ error: 'Spreadsheet file is empty' });
        }

        const db = await getDatabase();
        let imported = 0;
        let updated = 0;
        let errors = [];

        // First, get all categories and subcategories for lookup
        const getCategoriesQuery = 'SELECT id, name FROM categories';
        const getSubcategoriesQuery = 'SELECT id, name, category_id FROM subcategories';

        const categories = await new Promise((resolve, reject) => {
            db.all(getCategoriesQuery, [], (err, rows) => {
                if (err) {
                    console.error('Error fetching categories:', err);
                    return reject(new Error('Failed to fetch categories'));
                }
                resolve(rows || []);
            });
        });
        const subcategories = await new Promise((resolve, reject) => {
            db.all(getSubcategoriesQuery, [], (err, rows) => {
                if (err) {
                    console.error('Error fetching subcategories:', err);
                    return reject(new Error('Failed to fetch subcategories'));
                }
                resolve(rows || []);
            });
        });

        // Create lookup maps
        const categoryMap = new Map();
        categories.forEach(cat => categoryMap.set(cat.name.toLowerCase(), cat.id));

        const subcategoryMap = new Map();
        subcategories.forEach(sub => subcategoryMap.set(sub.name.toLowerCase(), sub.id));

        // Auto-create flag
        const autoCreate = String(req.body.autoCreate || req.query.autoCreate || '').toLowerCase() === 'true';

        // Pre-scan for missing categories/subcategories if autoCreate enabled
        const newCategoryMap = new Map(); // lowerName -> originalName
        const newSubcategoryMap = new Map(); // lowerName -> { originalName, categoryLower }

        if (autoCreate) {
            data.forEach((row) => {
                const categoryName = row.category || row.Category || '';
                const subcategoryName = row.sub_category || row['Sub Category'] || row.subcategory || '';

                if (categoryName) {
                    const lower = categoryName.toLowerCase();
                    if (!categoryMap.has(lower) && !newCategoryMap.has(lower)) {
                        newCategoryMap.set(lower, categoryName);
                    }
                }

                if (subcategoryName) {
                    const lowerSub = subcategoryName.toLowerCase();
                    const lowerCat = (categoryName || '').toLowerCase();
                    if (!subcategoryMap.has(lowerSub) && !newSubcategoryMap.has(lowerSub)) {
                        newSubcategoryMap.set(lowerSub, { originalName: subcategoryName, categoryLower: lowerCat });
                    }
                }
            });
        }

        // Auto-create categories using db.run()
        for (const [lower, originalName] of newCategoryMap) {
            try {
                await new Promise((resolve) => {
                    db.run('INSERT INTO categories (name) VALUES (?)', [originalName], function (err) {
                        if (err) {
                            errors.push(`Category '${originalName}' create failed: ${err.message}`);
                        } else {
                            categoryMap.set(lower, this.lastID);
                        }
                        resolve();
                    });
                });
            } catch (_) { }
        }

        // Auto-create subcategories using db.run()
        for (const [lowerSub, { originalName, categoryLower }] of newSubcategoryMap) {
            const catId = categoryLower ? categoryMap.get(categoryLower) : null;
            if (!catId) {
                errors.push(`Subcategory '${originalName}' skipped: missing/unknown category`);
                continue;
            }
            try {
                await new Promise((resolve) => {
                    db.run('INSERT INTO subcategories (name, category_id) VALUES (?, ?)', [originalName, catId], function (err) {
                        if (err) {
                            errors.push(`Subcategory '${originalName}' create failed: ${err.message}`);
                        } else {
                            subcategoryMap.set(lowerSub, this.lastID);
                        }
                        resolve();
                    });
                });
            } catch (_) { }
        }

        const insertSQL = `INSERT INTO materials (name, brand, current_cost, description, category_id, subcategory_id, purchase_unit, consumption_unit, stock_unit, issue_unit, bom_unit, purchase_to_stock, issue_to_stock, bom_to_stock, purchase_pack_size, unit_category, custom_conversions, material_category, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT (name) DO UPDATE SET brand = EXCLUDED.brand, current_cost = EXCLUDED.current_cost, description = EXCLUDED.description, category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id, purchase_unit = EXCLUDED.purchase_unit, consumption_unit = EXCLUDED.consumption_unit, stock_unit = EXCLUDED.stock_unit, issue_unit = EXCLUDED.issue_unit, bom_unit = EXCLUDED.bom_unit, purchase_to_stock = EXCLUDED.purchase_to_stock, issue_to_stock = EXCLUDED.issue_to_stock, bom_to_stock = EXCLUDED.bom_to_stock, purchase_pack_size = EXCLUDED.purchase_pack_size, unit_category = EXCLUDED.unit_category, custom_conversions = EXCLUDED.custom_conversions, material_category = EXCLUDED.material_category, updated_at = EXCLUDED.updated_at`;
        const priceHistorySQL = `INSERT INTO material_price_history (material_id, price, effective_date, notes) VALUES (?, ?, CURRENT_TIMESTAMP, 'Imported from Excel')`;

        for (let index = 0; index < data.length; index++) {
            try {
                const row = data[index];
                const name = row.name || row.Name || row.material_name;
                const brand = row.brand || row.Brand || '';
                const cost = parseFloat(
                    row.cost
                    || row.Cost
                    || row.price
                    || row.Price
                    || row.current_cost
                    || row['Current Cost']
                    || row['Current Cost (per purchase unit)']
                    || 0
                );
                const description = row.description || row.Description || '';
                const categoryName = row.category || row.Category || '';
                const subcategoryName = row.sub_category || row['Sub Category'] || row.subcategory || row.Subcategory || '';
                const purchaseUnit = row.purchase_unit || row['Purchase Unit'] || 'pcs';
                const consumptionUnit = row.consumption_unit || row['Consumption Unit'] || 'pcs';
                const stockUnit = row.stock_unit || row['Stock Unit'] || consumptionUnit;
                const issueUnit = row.issue_unit || row['Issue Unit'] || stockUnit;
                const bomUnit = row.bom_unit || row['BOM Unit'] || stockUnit;
                const purchaseToStock = parseFloat(row.purchase_to_stock || row['Purchase to Stock'] || 1) || 1;
                const issueToStock = parseFloat(row.issue_to_stock || row['Issue to Stock'] || 1) || 1;
                const bomToStock = parseFloat(row.bom_to_stock || row['BOM to Stock'] || 1) || 1;
                let purchasePackSize = parseFloat(row.purchase_pack_size || row['Purchase Pack Size'] || row.pack_size || 0);
                if (isNaN(purchasePackSize) || purchasePackSize <= 0) purchasePackSize = 1;
                const unitCategoryRaw = row.unit_category || row['Unit Category'] || 'COUNT';
                const unitCategory = typeof unitCategoryRaw === 'string' ? unitCategoryRaw.toUpperCase() : 'COUNT';
                const customConversionsRaw = row.custom_conversions || row['Custom Conversions (JSON)'] || '{}';
                let customConversions = '{}';
                try {
                    // Validate JSON; store as string if valid
                    const parsed = typeof customConversionsRaw === 'string' ? JSON.parse(customConversionsRaw || '{}') : (customConversionsRaw || {});
                    customConversions = JSON.stringify(parsed);
                } catch (_) {
                    // Keep as '{}'; record an error for visibility
                    errors.push(`Row ${index + 1}: Invalid Custom Conversions JSON`);
                }
                const materialCategoryRaw = row.material_category || row['Material Type'] || row.material_type || 'PRODUCTION';
                const VALID_MATERIAL_CATEGORIES = ['PRODUCTION', 'CONSUMABLE_TOOL', 'MAINTENANCE', 'LUBRICANT', 'CLEANING'];
                const materialCategory = VALID_MATERIAL_CATEGORIES.includes(String(materialCategoryRaw).toUpperCase()) ? String(materialCategoryRaw).toUpperCase() : 'PRODUCTION';

                if (!name) { errors.push(`Row ${index + 1}: Missing material name`); continue; }
                if (isNaN(cost) || cost < 0) { errors.push(`Row ${index + 1}: Invalid cost value`); continue; }

                // Look up category and subcategory IDs
                let categoryId = null;
                let subcategoryId = null;

                if (categoryName) {
                    categoryId = categoryMap.get(categoryName.toLowerCase());
                    if (!categoryId) {
                        errors.push(`Row ${index + 1}: Category '${categoryName}' ${autoCreate ? 'was not created successfully' : 'not found'}`);
                        continue;
                    }
                }

                if (subcategoryName) {
                    subcategoryId = subcategoryMap.get(subcategoryName.toLowerCase());
                    if (!subcategoryId) {
                        errors.push(`Row ${index + 1}: Subcategory '${subcategoryName}' ${autoCreate ? 'was not created successfully' : 'not found'}`);
                        continue;
                    }
                }

                await new Promise((resolve) => {
                    db.run(insertSQL, [name, brand, cost, description, categoryId, subcategoryId, purchaseUnit, consumptionUnit, stockUnit, issueUnit, bomUnit, purchaseToStock, issueToStock, bomToStock, purchasePackSize, unitCategory, customConversions, materialCategory], function (err) {
                        if (err) {
                            errors.push(`Row ${index + 1}: ${err.message}`);
                        } else {
                            if (this.changes > 0) {
                                imported++;
                                // Add to price history
                                db.run(priceHistorySQL, [this.lastID, cost], (phErr) => {
                                    if (phErr) {
                                        errors.push(`Row ${index + 1}: Price history insert failed - ${phErr.message}`);
                                    }
                                    resolve();
                                });
                                return;
                            } else {
                                updated++;
                            }
                        }
                        resolve();
                    });
                });
            } catch (error) {
                errors.push(`Row ${index + 1}: ${error.message}`);
            }
        }

        // Clean up uploaded file
        const fs = require('fs');
        fs.unlink(req.file.path, (err) => {
            if (err) console.error('Error deleting uploaded file:', err);
        });

        // Log import operation to audit system
        auditLog.import(req, res, ENTITY_TYPES.MATERIAL, 'excel', imported + updated);

        res.json({
            message: 'Import completed',
            imported,
            updated,
            errors: errors.length > 0 ? errors : null,
            total_processed: data.length,
            auto_created: autoCreate ? {
                categories: newCategoryMap.size,
                subcategories: newSubcategoryMap.size
            } : null
        });

        db.close();

    } catch (error) {
        console.error('Error processing Excel file:', error);
        // If the error came from fetching categories/subcategories, it's already logged
        if (error.message === 'Failed to fetch categories' || error.message === 'Failed to fetch subcategories') {
            return res.status(500).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to process Excel file' });
    }
});

/**
 * POST /api/materials/reset-import-excel-with-images
 * Reset materials and import from Excel with embedded images
 * - Accepts .xlsx/.xls/.csv but uses ExcelJS when possible to read images
 * - Auto-creates categories/subcategories when autoCreate=true
 * - Resets materials table (and cascades) when reset=true
 */
router.post('/reset-import-excel-with-images', authenticateToken, checkPermission('materials', 'delete'), invalidateCacheMiddleware(['materials', 'analytics']), upload.single('file'), async (req, res) => {
    if (req.fileValidationError) {
        return res.status(400).json({ error: req.fileValidationError });
    }
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }

    const fs = require('fs');
    const fsp = require('fs').promises;
    const crypto = require('crypto');
    const uploadsDir = path.join(__dirname, '..', 'uploads');
    try { if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_) { }

    const autoCreate = String(req.body.autoCreate || req.query.autoCreate || '').toLowerCase() === 'true';
    const doReset = String(req.body.reset || req.query.reset || 'true').toLowerCase() !== 'false';

    const db = await getDatabase();
    try {
        // Pre-fetch category/subcategory maps
        const categories = await new Promise((resolve, reject) => {
            db.all('SELECT id, name FROM categories', [], (err, rows) => err ? reject(err) : resolve(rows || []));
        });
        const subcategories = await new Promise((resolve, reject) => {
            db.all('SELECT id, name, category_id FROM subcategories', [], (err, rows) => err ? reject(err) : resolve(rows || []));
        });
        const categoryMap = new Map();
        categories.forEach(cat => categoryMap.set(cat.name.toLowerCase(), cat.id));
        const subcategoryMap = new Map();
        subcategories.forEach(sub => subcategoryMap.set(sub.name.toLowerCase(), sub.id));

        // Read workbook using ExcelJS to capture images when possible
        const workbook = new ExcelJS.Workbook();
        let worksheet;
        try {
            await workbook.xlsx.readFile(req.file.path);
            worksheet = workbook.worksheets[0];
        } catch (e) {
            // Fallback to xlsx reader if ExcelJS fails
            const wb = xlsx.readFile(req.file.path);
            const sheetName = wb.SheetNames[0];
            const ws = wb.Sheets[sheetName];
            // Convert to JSON; images not supported in fallback
            const data = xlsx.utils.sheet_to_json(ws);

            // If fallback path used, perform reset + import without images
            if (doReset) {
                await new Promise((resolve, reject) => db.run('DELETE FROM materials', [], (err) => err ? reject(err) : resolve()));
            }

            let imported = 0;
            let updated = 0;
            const errors = [];

            // Auto-create categories/subcategories based on existing import logic
            const newCategoryMap = new Map();
            const newSubcategoryMap = new Map();
            if (autoCreate) {
                data.forEach((row) => {
                    const categoryName = row.category || row.Category || '';
                    const subcategoryName = row.sub_category || row['Sub Category'] || row.subcategory || '';
                    if (categoryName) {
                        const lower = categoryName.toLowerCase();
                        if (!categoryMap.has(lower) && !newCategoryMap.has(lower)) newCategoryMap.set(lower, categoryName);
                    }
                    if (subcategoryName) {
                        const lowerSub = subcategoryName.toLowerCase();
                        const lowerCat = (categoryName || '').toLowerCase();
                        if (!subcategoryMap.has(lowerSub) && !newSubcategoryMap.has(lowerSub)) newSubcategoryMap.set(lowerSub, { originalName: subcategoryName, categoryLower: lowerCat });
                    }
                });
            }

            // Auto-create categories using PostgreSQL-compatible db.run()
            for (const [lower, orig] of newCategoryMap) {
                try {
                    await new Promise((resolve, reject) => {
                        db.run('INSERT INTO categories (name) VALUES (?)', [orig], function (err) {
                            if (err) { errors.push(`Category '${orig}' create failed: ${err.message}`); resolve(); }
                            else { categoryMap.set(lower, this.lastID); resolve(); }
                        });
                    });
                } catch (e) { errors.push(`Category '${orig}' create failed: ${e.message}`); }
            }

            // Auto-create subcategories
            for (const [, { originalName, categoryLower }] of newSubcategoryMap) {
                const catId = categoryMap.get(categoryLower);
                if (!catId) { errors.push(`Subcategory '${originalName}' skipped: missing/unknown category`); continue; }
                try {
                    await new Promise((resolve, reject) => {
                        db.run('INSERT INTO subcategories (name, category_id) VALUES (?, ?)', [originalName, catId], function (err) {
                            if (err) { errors.push(`Subcategory '${originalName}' create failed: ${err.message}`); resolve(); }
                            else { subcategoryMap.set(originalName.toLowerCase(), this.lastID); resolve(); }
                        });
                    });
                } catch (e) { errors.push(`Subcategory '${originalName}' create failed: ${e.message}`); }
            }

            const insertSQL = `INSERT INTO materials (name, brand, current_cost, description, category_id, subcategory_id, purchase_unit, consumption_unit, stock_unit, issue_unit, bom_unit, purchase_to_stock, issue_to_stock, bom_to_stock, purchase_pack_size, unit_category, material_category, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT (name) DO UPDATE SET brand = EXCLUDED.brand, current_cost = EXCLUDED.current_cost, description = EXCLUDED.description, category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id, purchase_unit = EXCLUDED.purchase_unit, consumption_unit = EXCLUDED.consumption_unit, stock_unit = EXCLUDED.stock_unit, issue_unit = EXCLUDED.issue_unit, bom_unit = EXCLUDED.bom_unit, purchase_to_stock = EXCLUDED.purchase_to_stock, issue_to_stock = EXCLUDED.issue_to_stock, bom_to_stock = EXCLUDED.bom_to_stock, purchase_pack_size = EXCLUDED.purchase_pack_size, unit_category = EXCLUDED.unit_category, material_category = EXCLUDED.material_category, updated_at = EXCLUDED.updated_at`;
            const priceHistorySQL = `INSERT INTO material_price_history (material_id, price, effective_date, notes) VALUES (?, ?, CURRENT_TIMESTAMP, 'Imported (reset fallback)')`;

            for (let idx = 0; idx < data.length; idx++) {
                const row = data[idx];
                const name = row.name || row.Name || row.material_name;
                const brand = row.brand || row.Brand || '';
                const cost = parseFloat(
                    row.cost
                    || row.Cost
                    || row.price
                    || row.Price
                    || row.current_cost
                    || row['Current Cost']
                    || row['Current Cost (per purchase unit)']
                    || 0
                );
                const description = row.description || row.Description || '';
                const categoryName = row.category || row.Category || '';
                const subcategoryName = row.sub_category || row['Sub Category'] || row.subcategory || row.Subcategory || '';
                const purchaseUnit = row.purchase_unit || row['Purchase Unit'] || 'pcs';
                const consumptionUnit = row.consumption_unit || row['Consumption Unit'] || 'pcs';
                const stockUnit = row.stock_unit || row['Stock Unit'] || consumptionUnit;
                const issueUnit = row.issue_unit || row['Issue Unit'] || stockUnit;
                const bomUnit = row.bom_unit || row['BOM Unit'] || stockUnit;
                const purchaseToStock = parseFloat(row.purchase_to_stock || row['Purchase to Stock'] || 1) || 1;
                const issueToStock = parseFloat(row.issue_to_stock || row['Issue to Stock'] || 1) || 1;
                const bomToStock = parseFloat(row.bom_to_stock || row['BOM to Stock'] || 1) || 1;
                let purchasePackSize = parseFloat(row.purchase_pack_size || row['Purchase Pack Size'] || row.pack_size || 0);
                if (isNaN(purchasePackSize) || purchasePackSize <= 0) purchasePackSize = 1;
                const unitCategoryRaw = row.unit_category || row['Unit Category'] || 'COUNT';
                const unitCategory = typeof unitCategoryRaw === 'string' ? unitCategoryRaw.toUpperCase() : 'COUNT';

                if (!name) { errors.push(`Row ${idx + 1}: Missing material name`); continue; }
                if (isNaN(cost) || cost < 0) { errors.push(`Row ${idx + 1}: Invalid cost value`); continue; }

                let categoryId = null; let subcategoryId = null;
                if (categoryName) {
                    categoryId = categoryMap.get(categoryName.toLowerCase());
                    if (!categoryId) { errors.push(`Row ${idx + 1}: Category '${categoryName}' not found`); continue; }
                }
                if (subcategoryName) {
                    subcategoryId = subcategoryMap.get(subcategoryName.toLowerCase());
                    if (!subcategoryId) { errors.push(`Row ${idx + 1}: Subcategory '${subcategoryName}' not found`); continue; }
                }

                const materialCategoryRaw = row.material_category || row['Material Type'] || row.material_type || 'PRODUCTION';
                const VALID_CATS_FB = ['PRODUCTION', 'CONSUMABLE_TOOL', 'MAINTENANCE', 'LUBRICANT', 'CLEANING'];
                const materialCategory = VALID_CATS_FB.includes(String(materialCategoryRaw).toUpperCase()) ? String(materialCategoryRaw).toUpperCase() : 'PRODUCTION';

                try {
                    await new Promise((resolve, reject) => {
                        db.run(insertSQL, [name, brand, cost, description, categoryId, subcategoryId, purchaseUnit, consumptionUnit, stockUnit, issueUnit, bomUnit, purchaseToStock, issueToStock, bomToStock, purchasePackSize, unitCategory, materialCategory], function (err) {
                            if (err) { errors.push(`Row ${idx + 1}: ${err.message}`); return resolve(); }
                            imported++;
                            const matId = this.lastID;
                            db.run(priceHistorySQL, [matId, cost], function (phErr) {
                                if (phErr) { errors.push(`Row ${idx + 1}: Price history insert failed - ${phErr.message}`); }
                                resolve();
                            });
                        });
                    });
                } catch (e) { errors.push(`Row ${idx + 1}: ${e.message}`); }
            }

            // Cleanup uploaded file
            try { fs.unlinkSync(req.file.path); } catch (_) { }

            return res.json({ message: 'Reset & Import completed (fallback)', imported, updated, errors: errors.length ? errors : null });
        }

        // ExcelJS path with images
        const headerRow = worksheet.getRow(1);
        const headerIndexByName = {};
        headerRow.eachCell((cell, colNumber) => {
            const key = String(cell.value || '').trim().toLowerCase();
            if (key) headerIndexByName[key] = colNumber;
        });
        const imageColIndex = headerIndexByName['image'] || headerIndexByName['image path'] || 18;
        const customConvColIndex = headerIndexByName['custom_conversions']
            || headerIndexByName['custom conversions']
            || headerIndexByName['custom conversions (json)']
            || 17;

        // Build map: rowNumber -> { buffer, ext }
        const rowImageMap = new Map();
        const wsImages = worksheet.getImages ? worksheet.getImages() : [];
        const media = workbook.media || workbook.model?.media || [];

        const getImageMeta = (imageId) => {
            try { if (typeof workbook.getImage === 'function') { const img = workbook.getImage(imageId); if (img) return img; } } catch (_) { }
            // Try by index or id
            return media.find(m => m?.id === imageId) || media[imageId] || media[imageId - 1] || null;
        };

        wsImages.forEach((img) => {
            const meta = getImageMeta(img.imageId);
            const buffer = meta?.buffer;
            const extension = (meta?.extension || 'png').toLowerCase();
            const tl = img.range?.tl || img.tl || { row: 0, col: 0 };
            const rowNumber = Math.round((tl.row || 0) + 1);
            const colNumber = Math.round((tl.col || 0) + 1);
            if (colNumber === imageColIndex && buffer) {
                rowImageMap.set(rowNumber, { buffer, ext: extension });
            }
        });

        // Optional reset
        if (doReset) {
            await new Promise((resolve, reject) => db.run('DELETE FROM materials', [], (err) => err ? reject(err) : resolve()));
        }

        // SQL templates for PostgreSQL-compatible db.run()
        const insertSQL = `INSERT INTO materials (name, brand, current_cost, description, category_id, subcategory_id, purchase_unit, consumption_unit, stock_unit, issue_unit, bom_unit, purchase_to_stock, issue_to_stock, bom_to_stock, purchase_pack_size, unit_category, image_path, custom_conversions, material_category, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT (name) DO UPDATE SET brand = EXCLUDED.brand, current_cost = EXCLUDED.current_cost, description = EXCLUDED.description, category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id, purchase_unit = EXCLUDED.purchase_unit, consumption_unit = EXCLUDED.consumption_unit, stock_unit = EXCLUDED.stock_unit, issue_unit = EXCLUDED.issue_unit, bom_unit = EXCLUDED.bom_unit, purchase_to_stock = EXCLUDED.purchase_to_stock, issue_to_stock = EXCLUDED.issue_to_stock, bom_to_stock = EXCLUDED.bom_to_stock, purchase_pack_size = EXCLUDED.purchase_pack_size, unit_category = EXCLUDED.unit_category, image_path = EXCLUDED.image_path, custom_conversions = EXCLUDED.custom_conversions, material_category = EXCLUDED.material_category, updated_at = EXCLUDED.updated_at`;
        const priceHistorySQL = `INSERT INTO material_price_history (material_id, price, effective_date, notes) VALUES (?, ?, CURRENT_TIMESTAMP, 'Imported (reset with images)')`;

        // Auto-create missing categories/subcategories
        const newCategoryMap = new Map();
        const newSubcategoryMap = new Map();
        if (autoCreate) {
            for (let r = 2; r <= worksheet.rowCount; r++) {
                const cName = String(worksheet.getRow(r).getCell(headerIndexByName['category'] || 3).value || '').trim();
                const sName = String(worksheet.getRow(r).getCell(headerIndexByName['subcategory'] || headerIndexByName['sub category'] || 4).value || '').trim();
                if (cName) {
                    const lower = cName.toLowerCase();
                    if (!categoryMap.has(lower) && !newCategoryMap.has(lower)) newCategoryMap.set(lower, cName);
                }
                if (sName) {
                    const lowerSub = sName.toLowerCase();
                    const lowerCat = (cName || '').toLowerCase();
                    if (!subcategoryMap.has(lowerSub) && !newSubcategoryMap.has(lowerSub)) newSubcategoryMap.set(lowerSub, { originalName: sName, categoryLower: lowerCat });
                }
            }

            // Auto-create categories using db.run()
            for (const [lower, orig] of newCategoryMap) {
                try {
                    await new Promise((resolve) => {
                        db.run('INSERT INTO categories (name) VALUES (?)', [orig], function (err) {
                            if (!err) { categoryMap.set(lower, this.lastID); }
                            resolve();
                        });
                    });
                } catch (_) { }
            }

            // Auto-create subcategories using db.run()
            for (const [, { originalName, categoryLower }] of newSubcategoryMap) {
                const catId = categoryMap.get(categoryLower);
                if (!catId) continue;
                try {
                    await new Promise((resolve) => {
                        db.run('INSERT INTO subcategories (name, category_id) VALUES (?, ?)', [originalName, catId], function (err) {
                            if (!err) { subcategoryMap.set(originalName.toLowerCase(), this.lastID); }
                            resolve();
                        });
                    });
                } catch (_) { }
            }
        }

        let imported = 0;
        const errors = [];

        // Iterate rows
        for (let r = 2; r <= worksheet.rowCount; r++) {
            try {
                const row = worksheet.getRow(r);
                const name = String(row.getCell(headerIndexByName['name'] || 2).value || '').trim();
                // Never access column 0; if no 'brand' header, default to empty string
                const brand = headerIndexByName['brand']
                    ? String(row.getCell(headerIndexByName['brand']).value || '').trim()
                    : '';
                const categoryName = String(row.getCell(headerIndexByName['category'] || 3).value || '').trim();
                const subcategoryName = String(row.getCell(headerIndexByName['subcategory'] || headerIndexByName['sub category'] || 4).value || '').trim();
                const costRaw = row.getCell(headerIndexByName['current cost (per purchase unit)'] || headerIndexByName['current cost'] || 5).value;
                const cost = typeof costRaw === 'object' && costRaw?.result ? Number(costRaw.result) : Number(costRaw || 0);
                const purchaseUnit = String(row.getCell(headerIndexByName['purchase unit'] || 8).value || 'pcs').trim();
                const consumptionUnit = String(row.getCell(headerIndexByName['consumption unit'] || headerIndexByName['stock unit'] || 7).value || 'pcs').trim();
                const stockUnit = String(row.getCell(headerIndexByName['stock unit'] || 7).value || consumptionUnit).trim();
                const issueUnit = String(row.getCell(headerIndexByName['issue unit'] || 9).value || stockUnit).trim();
                const bomUnit = String(row.getCell(headerIndexByName['bom unit'] || 10).value || stockUnit).trim();
                const purchaseToStockRaw = row.getCell(headerIndexByName['purchase to stock'] || 11).value;
                const purchaseToStock = purchaseToStockRaw != null ? Number(purchaseToStockRaw) || 1 : 1;
                const issueToStockRaw = row.getCell(headerIndexByName['issue to stock'] || 12).value;
                const issueToStock = issueToStockRaw != null ? Number(issueToStockRaw) || 1 : 1;
                const bomToStockRaw = row.getCell(headerIndexByName['bom to stock'] || 13).value;
                const bomToStock = bomToStockRaw != null ? Number(bomToStockRaw) || 1 : 1;
                const description = String(row.getCell(headerIndexByName['description'] || 16).value || '').trim();
                const packSizeRaw = row.getCell(headerIndexByName['purchase pack size'] || 14).value;
                let purchasePackSize = packSizeRaw != null ? Number(packSizeRaw) : NaN;
                if (isNaN(purchasePackSize) || purchasePackSize <= 0) purchasePackSize = 1;
                const unitCategoryCell = row.getCell(headerIndexByName['unit category'] || 15).value;
                const unitCategory = String(unitCategoryCell || 'COUNT').toUpperCase();

                if (!name) { errors.push(`Row ${r}: Missing material name`); continue; }
                if (isNaN(cost) || cost < 0) { errors.push(`Row ${r}: Invalid cost value`); continue; }
                if (isNaN(purchasePackSize) || purchasePackSize <= 0) { errors.push(`Row ${r}: Invalid Purchase Pack Size`); continue; }

                // Resolve category/subcategory ids
                let categoryId = null, subcategoryId = null;
                if (categoryName) {
                    categoryId = categoryMap.get(categoryName.toLowerCase());
                    if (!categoryId) { errors.push(`Row ${r}: Category '${categoryName}' not found`); continue; }
                }
                if (subcategoryName) {
                    subcategoryId = subcategoryMap.get(subcategoryName.toLowerCase());
                    if (!subcategoryId) { errors.push(`Row ${r}: Subcategory '${subcategoryName}' not found`); continue; }
                }

                // Determine image_path from embedded image or cell value
                let image_path = null;
                const embedded = rowImageMap.get(r);
                if (embedded?.buffer) {
                    // Hash buffer to dedupe and canonicalize filename
                    const hash = crypto.createHash('sha256').update(embedded.buffer).digest('hex');
                    const ext = embedded.ext === '.jpeg' ? '.jpg' : (embedded.ext || 'png');
                    const dotExt = ext.startsWith('.') ? ext : `.${ext}`;
                    const candidate = path.join(uploadsDir, `${hash}${dotExt}`);
                    try {
                        if (!fs.existsSync(candidate)) {
                            await fsp.writeFile(candidate, embedded.buffer);
                        }
                        image_path = `/uploads/${path.basename(candidate)}`;
                    } catch (e) {
                        errors.push(`Row ${r}: Failed to save image - ${e.message}`);
                    }
                } else {
                    const imgCellVal = row.getCell(imageColIndex).value;
                    const asText = typeof imgCellVal === 'string' ? imgCellVal.trim() : '';
                    if (asText && asText.startsWith('/uploads/')) image_path = asText;
                }

                // Parse custom conversions JSON if present
                let customConversions = '{}';
                if (customConvColIndex) {
                    try {
                        const ccCellVal = row.getCell(customConvColIndex).value;
                        const ccText = typeof ccCellVal === 'string' ? ccCellVal.trim() : (typeof ccCellVal === 'object' && ccCellVal?.text ? String(ccCellVal.text).trim() : '');
                        const parsed = ccText ? JSON.parse(ccText) : {};
                        customConversions = JSON.stringify(parsed);
                    } catch (_) {
                        errors.push(`Row ${r}: Invalid Custom Conversions JSON`);
                        customConversions = '{}';
                    }
                }

                // Parse material category
                const matCatColIndex = headerIndexByName['material type'] || headerIndexByName['material_category'] || headerIndexByName['material category'] || null;
                let materialCategory = 'PRODUCTION';
                if (matCatColIndex) {
                    const matCatRaw = String(row.getCell(matCatColIndex).value || 'PRODUCTION').trim().toUpperCase();
                    const VALID_MAT_CATS = ['PRODUCTION', 'CONSUMABLE_TOOL', 'MAINTENANCE', 'LUBRICANT', 'CLEANING'];
                    materialCategory = VALID_MAT_CATS.includes(matCatRaw) ? matCatRaw : 'PRODUCTION';
                }

                await new Promise((resolve) => {
                    db.run(insertSQL, [name, brand, cost, description, categoryId, subcategoryId, purchaseUnit, consumptionUnit, stockUnit, issueUnit, bomUnit, purchaseToStock, issueToStock, bomToStock, purchasePackSize, unitCategory, image_path, customConversions, materialCategory], function (err) {
                        if (err) { errors.push(`Row ${r}: ${err.message}`); return resolve(); }
                        const matId = this.lastID;
                        imported++;
                        db.run(priceHistorySQL, [matId, cost], () => resolve());
                    });
                });
            } catch (e) {
                errors.push(`Row ${r}: ${e.message}`);
            }
        }

        // Cleanup uploaded file
        try { fs.unlinkSync(req.file.path); } catch (_) { }

        // Log import operation to audit system
        auditLog.import(req, res, ENTITY_TYPES.MATERIAL, 'excel_with_images', imported);

        res.json({ message: 'Reset & Import completed', imported, errors: errors.length ? errors : null });
    } catch (error) {
        console.error('Error processing Excel (images) file:', error);
        try { fs.unlinkSync(req.file.path); } catch (_) { }
        res.status(500).json({ error: 'Failed to process Excel file with images' });
    } finally {
        db.close();
    }
});

/**
 * GET /api/materials/units/categories
 * Get all available unit categories and their units
 */
router.get('/units/categories', async (req, res) => {
    try {
        res.json(UNIT_CATEGORIES);
    } catch (error) {
        console.error('Error fetching unit categories:', error);
        res.status(500).json({ error: 'Failed to fetch unit categories' });
    }
});

/**
 * GET /api/materials/units/category/:category
 * Get units for a specific category
 */
router.get('/units/category/:category', async (req, res) => {
    try {
        const category = req.params.category.toUpperCase();
        const units = getUnitsForCategory(category);
        res.json(units);
    } catch (error) {
        console.error('Error fetching units for category:', error);
        res.status(400).json({ error: error.message });
    }
});

/**
 * POST /api/materials/convert
 * Convert between units
 */
router.post('/convert', async (req, res) => {
    try {
        const { value, fromUnit, toUnit, customConversions } = req.body;

        if (!value || !fromUnit || !toUnit) {
            return res.status(400).json({ error: 'Value, fromUnit, and toUnit are required' });
        }

        const convertedValue = convertUnits(value, fromUnit, toUnit, customConversions || {});

        res.json({
            originalValue: value,
            originalUnit: fromUnit,
            convertedValue: Math.round(convertedValue * 1000) / 1000, // Round to 3 decimals
            convertedUnit: toUnit,
            originalUnitName: formatUnitName(fromUnit, customConversions || {}),
            convertedUnitName: formatUnitName(toUnit, customConversions || {})
        });
    } catch (error) {
        console.error('Error converting units:', error);
        res.status(400).json({ error: error.message });
    }
});

/**
 * POST /api/materials/calculate-purchase
 * Calculate purchase quantity needed based on BOM requirements
 */
router.post('/calculate-purchase', async (req, res) => {
    try {
        const { bomQuantity, bomUnit, purchaseUnit, purchasePackSize, customConversions } = req.body;

        if (!bomQuantity || !bomUnit || !purchaseUnit || !purchasePackSize) {
            return res.status(400).json({
                error: 'bomQuantity, bomUnit, purchaseUnit, and purchasePackSize are required'
            });
        }

        const calculation = calculatePurchaseQuantity(
            bomQuantity,
            bomUnit,
            purchaseUnit,
            purchasePackSize,
            customConversions || {}
        );

        res.json(calculation);
    } catch (error) {
        console.error('Error calculating purchase quantity:', error);
        res.status(400).json({ error: error.message });
    }
});

/**
 * GET /api/materials/:id/purchase-calculation
 * Get purchase calculation for a specific material and BOM quantity
 */
router.get('/:id/purchase-calculation', async (req, res) => {
    const materialId = req.params.id;
    const bomQuantity = parseFloat(req.query.bomQuantity);

    if (!bomQuantity || bomQuantity <= 0) {
        return res.status(400).json({ error: 'Valid bomQuantity query parameter is required' });
    }

    const db = await getDatabase();

    db.get('SELECT * FROM materials WHERE id = ?', [materialId], (err, material) => {
        if (err) {
            console.error('Error fetching material:', err);
            res.status(500).json({ error: 'Failed to fetch material' });
            db.close();
            return;
        }

        if (!material) {
            res.status(404).json({ error: 'Material not found' });
            db.close();
            return;
        }

        try {
            const customConversions = JSON.parse(material.custom_conversions || '{}');

            const calculation = calculatePurchaseQuantity(
                bomQuantity,
                material.bom_unit,
                material.purchase_unit,
                material.purchase_pack_size,
                customConversions
            );

            res.json({
                material: {
                    id: material.id,
                    name: material.name,
                    current_cost: material.current_cost,
                    unit: material.unit,
                    bom_unit: material.bom_unit,
                    purchase_unit: material.purchase_unit,
                    purchase_pack_size: material.purchase_pack_size
                },
                calculation
            });
        } catch (error) {
            console.error('Error calculating purchase quantity:', error);
            res.status(400).json({ error: error.message });
        }

        db.close();
    });
});

/**
 * GET /api/materials/search
 * Lightweight typeahead search for materials
 */
router.get('/search', async (req, res) => {
    const db = await getDatabase();
    const q = (req.query.q || '').trim().toLowerCase();
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);

    if (!q) {
        return res.json([]);
    }

    const query = `
    SELECT m.id, m.name, m.description, m.consumption_unit, m.current_cost,
           c.name as category_name, sc.name as subcategory_name
    FROM materials m
    LEFT JOIN categories c ON m.category_id = c.id
    LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
    WHERE LOWER(m.name) LIKE ? OR LOWER(m.description) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(sc.name) LIKE ?
    ORDER BY m.name ASC
    LIMIT ?
  `;
    const term = `%${q}%`;
    db.all(query, [term, term, term, term, limit], (err, rows) => {
        if (err) {
            console.error('Error searching materials:', err);
            res.status(500).json({ error: 'Failed to search materials' });
        } else {
            res.json(rows || []);
        }
        db.close();
    });
});

module.exports = router;

// Usage report: enumerate BOM references for a material
router.get('/:id/usage', async (req, res) => {
    const materialId = req.params.id;
    const db = await getDatabase();

    const bomUsageQuery = `
    SELECT
      bm.id AS bom_id,
      bm.name AS bom_name,
      bi.id AS bom_item_id,
      bi.quantity,
      bm.updated_at
    FROM bom_items bi
    INNER JOIN bom_models bm ON bi.bom_model_id = bm.id
    WHERE bi.material_id = ?
    ORDER BY bm.name ASC
  `;

    db.all(bomUsageQuery, [materialId], (err, rows) => {
        if (err) {
            console.error('Error fetching material usage:', err);
            res.status(500).json({ error: 'Failed to fetch material usage' });
        } else {
            const usage = rows || [];
            res.json({
                material_id: Number(materialId),
                usage_count: usage.length,
                boms: usage
            });
        }
        db.close();
    });
});

