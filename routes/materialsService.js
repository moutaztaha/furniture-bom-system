/**
 * Materials API Routes - Refactored with Service Layer
 * Handles all material-related operations using service layer pattern
 */

const express = require('express');
const multer = require('multer');
const xlsx = require('xlsx');
const ExcelJS = require('exceljs');
const path = require('path');
const materialsService = require('../services/materialsService');

// Import middleware
const { materialsCache, invalidateCacheMiddleware } = require('../middleware/cache');
const { authenticateToken, checkPermission } = require('./auth');
const { validateBody } = require('../middleware/validation');
const { autoAuditMiddleware, ENTITY_TYPES } = require('../middleware/auditMiddleware');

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
            req.fileValidationError = 'Only spreadsheet files (.xlsx, .xls, .csv) are allowed';
            cb(null, false);
        }
    }
});

/**
 * GET /api/materials
 * Retrieve all materials with pagination, filtering, and sorting
 */
router.get('/', materialsCache, async (req, res, next) => {
    try {
        const options = {
            page: parseInt(req.query.page) || 1,
            pageSize: parseInt(req.query.pageSize) || 10,
            search: req.query.search || '',
            sortField: req.query.sortField || 'name',
            sortOrder: req.query.sortOrder || 'ascend',
            categoryId: req.query.categoryId,
            subcategoryId: req.query.subcategoryId,
            minCost: parseFloat(req.query.minCost),
            maxCost: parseFloat(req.query.maxCost)
        };

        const result = await materialsService.getMaterials(options);
        res.json(result);
    } catch (error) {
        console.error('Error fetching materials:', error);
        res.status(500).json({ 
            error: 'Failed to fetch materials',
            message: error.message 
        });
    }
});

/**
 * GET /api/materials/:id
 * Retrieve a specific material by ID
 */
router.get('/:id', async (req, res, next) => {
    // If the id is not purely numeric, this is likely a named route like '/search'
    if (!/^\d+$/.test(req.params.id)) {
        return next();
    }

    try {
        const material = await materialsService.getMaterialById(req.params.id);
        if (!material) {
            return res.status(404).json({ error: 'Material not found' });
        }
        res.json(material);
    } catch (error) {
        console.error('Error fetching material:', error);
        res.status(500).json({ 
            error: 'Failed to fetch material',
            message: error.message 
        });
    }
});

/**
 * POST /api/materials
 * Create a new material
 */
router.post('/', 
    authenticateToken, 
    checkPermission('manage_materials'), 
    validateBody('material'),
    invalidateCacheMiddleware('materials'),
    async (req, res) => {
        try {
            const newMaterial = await materialsService.createMaterial(req.body);
            res.status(201).json(newMaterial);
        } catch (error) {
            console.error('Error creating material:', error);
            res.status(400).json({ 
                error: 'Failed to create material',
                message: error.message 
            });
        }
    }
);

/**
 * PUT /api/materials/:id
 * Update an existing material
 */
router.put('/:id', 
    authenticateToken, 
    checkPermission('manage_materials'), 
    validateBody('material'),
    invalidateCacheMiddleware('materials'),
    async (req, res) => {
        try {
            const updatedMaterial = await materialsService.updateMaterial(req.params.id, req.body);
            res.json(updatedMaterial);
        } catch (error) {
            console.error('Error updating material:', error);
            if (error.message.includes('not found')) {
                res.status(404).json({ 
                    error: 'Material not found',
                    message: error.message 
                });
            } else {
                res.status(400).json({ 
                    error: 'Failed to update material',
                    message: error.message 
                });
            }
        }
    }
);

/**
 * DELETE /api/materials/:id
 * Delete a material
 */
router.delete('/:id', 
    authenticateToken, 
    checkPermission('manage_materials'), 
    invalidateCacheMiddleware('materials'),
    async (req, res) => {
        try {
            const result = await materialsService.deleteMaterial(req.params.id);
            res.json(result);
        } catch (error) {
            console.error('Error deleting material:', error);
            if (error.message.includes('not found')) {
                res.status(404).json({ 
                    error: 'Material not found',
                    message: error.message 
                });
            } else {
                res.status(400).json({ 
                    error: 'Failed to delete material',
                    message: error.message 
                });
            }
        }
    }
);

/**
 * GET /api/materials/:id/price-history
 * Get price history for a material
 */
router.get('/:id/price-history', async (req, res) => {
    try {
        const priceHistory = await materialsService.getPriceHistory(req.params.id);
        res.json(priceHistory);
    } catch (error) {
        console.error('Error fetching price history:', error);
        res.status(500).json({ 
            error: 'Failed to fetch price history',
            message: error.message 
        });
    }
});

/**
 * GET /api/materials/search
 * Search materials by name or description
 */
router.get('/search', async (req, res) => {
    try {
        const searchTerm = req.query.q || req.query.query || '';
        if (!searchTerm.trim()) {
            return res.status(400).json({ error: 'Search query is required' });
        }
        
        const results = await materialsService.searchMaterials(searchTerm);
        res.json(results);
    } catch (error) {
        console.error('Error searching materials:', error);
        res.status(500).json({ 
            error: 'Failed to search materials',
            message: error.message 
        });
    }
});

/**
 * GET /api/materials/category/:categoryId
 * Get materials by category
 */
router.get('/category/:categoryId', async (req, res) => {
    try {
        const materials = await materialsService.getMaterialsByCategory(req.params.categoryId);
        res.json(materials);
    } catch (error) {
        console.error('Error fetching materials by category:', error);
        res.status(500).json({ 
            error: 'Failed to fetch materials by category',
            message: error.message 
        });
    }
});

/**
 * GET /api/materials/stats
 * Get material statistics
 */
router.get('/stats', async (req, res) => {
    try {
        const stats = await materialsService.getMaterialStats();
        res.json(stats);
    } catch (error) {
        console.error('Error fetching material stats:', error);
        res.status(500).json({ 
            error: 'Failed to fetch material statistics',
            message: error.message 
        });
    }
});

/**
 * POST /api/materials/import-excel
 * Import materials from Excel file
 */
router.post('/import-excel', 
    authenticateToken, 
    checkPermission('manage_materials'), 
    upload.single('file'),
    invalidateCacheMiddleware('materials'),
    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({ 
                    error: 'No file uploaded',
                    message: req.fileValidationError || 'Please upload a valid Excel file'
                });
            }

            const workbook = xlsx.readFile(req.file.path);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const data = xlsx.utils.sheet_to_json(worksheet);

            if (!data || data.length === 0) {
                return res.status(400).json({ error: 'Excel file is empty or invalid' });
            }

            const imported = [];
            const errors = [];

            for (let i = 0; i < data.length; i++) {
                try {
                    const row = data[i];
                    const materialData = {
                        name: row.Name || row.name,
                        description: row.Description || row.description,
                        unit: row.Unit || row.unit,
                        current_cost: parseFloat(row.Cost || row.cost || 0),
                        category_id: row.CategoryID || row.category_id,
                        subcategory_id: row.SubcategoryID || row.subcategory_id,
                        supplier: row.Supplier || row.supplier,
                        part_number: row.PartNumber || row.part_number,
                        manufacturer: row.Manufacturer || row.manufacturer,
                        notes: row.Notes || row.notes
                    };

                    // Validate required fields
                    if (!materialData.name || !materialData.unit) {
                        errors.push({ row: i + 1, error: 'Name and Unit are required' });
                        continue;
                    }

                    const newMaterial = await materialsService.createMaterial(materialData);
                    imported.push(newMaterial);
                } catch (error) {
                    errors.push({ row: i + 1, error: error.message });
                }
            }

            res.json({
                imported: imported.length,
                errors: errors,
                total: data.length
            });
        } catch (error) {
            console.error('Error importing materials:', error);
            res.status(500).json({ 
                error: 'Failed to import materials',
                message: error.message 
            });
        }
    }
);

/**
 * GET /api/materials/export-excel
 * Export materials to Excel file
 */
router.get('/export-excel', async (req, res) => {
    try {
        const materials = await materialsService.getMaterials({
            page: 1,
            pageSize: 10000 // Export all materials
        });

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Materials');

        // Define columns
        worksheet.columns = [
            { header: 'Name', key: 'name', width: 30 },
            { header: 'Description', key: 'description', width: 40 },
            { header: 'Unit', key: 'unit', width: 15 },
            { header: 'Current Cost', key: 'current_cost', width: 15 },
            { header: 'Category', key: 'category_name', width: 20 },
            { header: 'Subcategory', key: 'subcategory_name', width: 20 },
            { header: 'Supplier', key: 'supplier', width: 25 },
            { header: 'Part Number', key: 'part_number', width: 20 },
            { header: 'Manufacturer', key: 'manufacturer', width: 25 },
            { header: 'Notes', key: 'notes', width: 40 }
        ];

        // Add rows
        materials.data.forEach(material => {
            worksheet.addRow({
                name: material.name,
                description: material.description,
                unit: material.unit,
                current_cost: material.current_cost,
                category_name: material.category_name || '',
                subcategory_name: material.subcategory_name || '',
                supplier: material.supplier || '',
                part_number: material.part_number || '',
                manufacturer: material.manufacturer || '',
                notes: material.notes || ''
            });
        });

        // Set response headers
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=materials_export.xlsx');

        // Write workbook to response
        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        console.error('Error exporting materials:', error);
        res.status(500).json({ 
            error: 'Failed to export materials',
            message: error.message 
        });
    }
});

module.exports = router;
