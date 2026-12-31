/**
 * Categories API Routes
 * Handles category and subcategory management operations
 */

const express = require('express');
const { getDatabase } = require('../database/init');

const router = express.Router();

/**
 * GET /api/categories
 * Retrieve all categories with their subcategories
 */
router.get('/', async (req, res) => {
    try {
        const db = await getDatabase();

        // First get all categories
        db.all('SELECT id, name, description, created_at, updated_at FROM categories ORDER BY name ASC', [], (err, categories) => {
            if (err) {
                console.error('Error fetching categories:', err.message);
                db.close();
                return res.json([]);
            }

            if (!categories || categories.length === 0) {
                db.close();
                return res.json([]);
            }

            // Then get all subcategories
            db.all('SELECT id, name, description, category_id, created_at, updated_at FROM subcategories ORDER BY name ASC', [], (err, subcategories) => {
                db.close();
                if (err) {
                    console.error('Error fetching subcategories:', err.message);
                    // Return categories without subcategories
                    return res.json(categories.map(c => ({ ...c, subcategories: [] })));
                }

                // Group subcategories by category_id
                const subsByCategory = {};
                (subcategories || []).forEach(sub => {
                    if (!subsByCategory[sub.category_id]) {
                        subsByCategory[sub.category_id] = [];
                    }
                    subsByCategory[sub.category_id].push(sub);
                });

                // Merge subcategories into categories
                const result = categories.map(cat => ({
                    ...cat,
                    subcategories: subsByCategory[cat.id] || []
                }));

                res.json(result);
            });
        });
    } catch (error) {
        console.error('Categories error:', error.message);
        res.json([]);
    }
});

/**
 * GET /api/categories/:id
 * Retrieve a specific category with its subcategories
 */
router.get('/:id', async (req, res) => {
    const db = await getDatabase();
    const categoryId = req.params.id;

    const query = `
        SELECT 
            c.id,
            c.name,
            c.description,
            c.created_at,
            c.updated_at,
            json_group_array(
                CASE 
                    WHEN s.id IS NOT NULL THEN 
                        json_object(
                            'id', s.id,
                            'name', s.name,
                            'description', s.description,
                            'created_at', s.created_at,
                            'updated_at', s.updated_at
                        )
                    ELSE NULL
                END
            ) as subcategories
        FROM categories c
        LEFT JOIN subcategories s ON c.id = s.category_id
        WHERE c.id = ?
        GROUP BY c.id, c.name, c.description, c.created_at, c.updated_at
    `;

    db.get(query, [categoryId], (err, row) => {
        if (err) {
            console.error('Error fetching category:', err);
            res.status(500).json({ error: 'Failed to fetch category' });
        } else if (!row) {
            res.status(404).json({ error: 'Category not found' });
        } else {
            // Parse subcategories JSON and filter out null values
            const category = {
                ...row,
                subcategories: JSON.parse(row.subcategories).filter(sub => sub !== null)
            };
            res.json(category);
        }
        db.close();
    });
});

/**
 * POST /api/categories
 * Create a new category
 */
router.post('/', async (req, res) => {
    const db = await getDatabase();
    const { name, description } = req.body;

    if (!name || name.trim() === '') {
        return res.status(400).json({ error: 'Category name is required' });
    }

    const query = `
        INSERT INTO categories (name, description, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
    `;

    db.run(query, [name.trim(), description || null], function (err) {
        if (err) {
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                res.status(409).json({ error: 'Category name already exists' });
            } else {
                console.error('Error creating category:', err);
                res.status(500).json({ error: 'Failed to create category' });
            }
        } else {
            res.status(201).json({
                id: this.lastID,
                name: name.trim(),
                description: description || null,
                message: 'Category created successfully'
            });
        }
        db.close();
    });
});

/**
 * PUT /api/categories/:id
 * Update an existing category
 */
router.put('/:id', async (req, res) => {
    const db = await getDatabase();
    const categoryId = req.params.id;
    const { name, description } = req.body;

    if (!name || name.trim() === '') {
        return res.status(400).json({ error: 'Category name is required' });
    }

    const query = `
        UPDATE categories 
        SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `;

    db.run(query, [name.trim(), description || null, categoryId], function (err) {
        if (err) {
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                res.status(409).json({ error: 'Category name already exists' });
            } else {
                console.error('Error updating category:', err);
                res.status(500).json({ error: 'Failed to update category' });
            }
        } else if (this.changes === 0) {
            res.status(404).json({ error: 'Category not found' });
        } else {
            res.json({
                id: categoryId,
                name: name.trim(),
                description: description || null,
                message: 'Category updated successfully'
            });
        }
        db.close();
    });
});

/**
 * DELETE /api/categories/:id
 * Delete a category and all its subcategories
 */
router.delete('/:id', async (req, res) => {
    const db = await getDatabase();
    const categoryId = req.params.id;

    // Check if category has materials
    const checkQuery = `
        SELECT COUNT(*) as material_count
        FROM materials
        WHERE category_id = ?
    `;

    db.get(checkQuery, [categoryId], (err, row) => {
        if (err) {
            console.error('Error checking category usage:', err);
            res.status(500).json({ error: 'Failed to check category usage' });
            db.close();
            return;
        }

        if (row.material_count > 0) {
            res.status(409).json({
                error: 'Cannot delete category that is used by materials',
                materialCount: row.material_count
            });
            db.close();
            return;
        }

        // Delete category (subcategories will be deleted by CASCADE)
        const deleteQuery = `DELETE FROM categories WHERE id = ?`;

        db.run(deleteQuery, [categoryId], function (err) {
            if (err) {
                console.error('Error deleting category:', err);
                res.status(500).json({ error: 'Failed to delete category' });
            } else if (this.changes === 0) {
                res.status(404).json({ error: 'Category not found' });
            } else {
                res.json({ message: 'Category deleted successfully' });
            }
            db.close();
        });
    });
});

/**
 * POST /api/categories/:id/subcategories
 * Create a new subcategory under a category
 */
router.post('/:id/subcategories', async (req, res) => {
    const db = await getDatabase();
    const categoryId = req.params.id;
    const { name, description } = req.body;

    if (!name || name.trim() === '') {
        return res.status(400).json({ error: 'Subcategory name is required' });
    }

    // First check if category exists
    const checkQuery = `SELECT id FROM categories WHERE id = ?`;

    db.get(checkQuery, [categoryId], (err, row) => {
        if (err) {
            console.error('Error checking category:', err);
            res.status(500).json({ error: 'Failed to check category' });
            db.close();
            return;
        }

        if (!row) {
            res.status(404).json({ error: 'Category not found' });
            db.close();
            return;
        }

        // Create subcategory
        const insertQuery = `
            INSERT INTO subcategories (name, category_id, description, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        `;

        db.run(insertQuery, [name.trim(), categoryId, description || null], function (err) {
            if (err) {
                if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                    res.status(409).json({ error: 'Subcategory name already exists in this category' });
                } else {
                    console.error('Error creating subcategory:', err);
                    res.status(500).json({ error: 'Failed to create subcategory' });
                }
            } else {
                res.status(201).json({
                    id: this.lastID,
                    name: name.trim(),
                    category_id: categoryId,
                    description: description || null,
                    message: 'Subcategory created successfully'
                });
            }
            db.close();
        });
    });
});

/**
 * PUT /api/categories/:categoryId/subcategories/:subcategoryId
 * Update an existing subcategory
 */
router.put('/:categoryId/subcategories/:subcategoryId', async (req, res) => {
    const db = await getDatabase();
    const { categoryId, subcategoryId } = req.params;
    const { name, description } = req.body;

    if (!name || name.trim() === '') {
        return res.status(400).json({ error: 'Subcategory name is required' });
    }

    const query = `
        UPDATE subcategories 
        SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND category_id = ?
    `;

    db.run(query, [name.trim(), description || null, subcategoryId, categoryId], function (err) {
        if (err) {
            if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                res.status(409).json({ error: 'Subcategory name already exists in this category' });
            } else {
                console.error('Error updating subcategory:', err);
                res.status(500).json({ error: 'Failed to update subcategory' });
            }
        } else if (this.changes === 0) {
            res.status(404).json({ error: 'Subcategory not found' });
        } else {
            res.json({
                id: subcategoryId,
                name: name.trim(),
                category_id: categoryId,
                description: description || null,
                message: 'Subcategory updated successfully'
            });
        }
        db.close();
    });
});

/**
 * DELETE /api/categories/:categoryId/subcategories/:subcategoryId
 * Delete a subcategory
 */
router.delete('/:categoryId/subcategories/:subcategoryId', async (req, res) => {
    const db = await getDatabase();
    const { categoryId, subcategoryId } = req.params;

    // Check if subcategory has materials
    const checkQuery = `
        SELECT COUNT(*) as material_count
        FROM materials
        WHERE subcategory_id = ?
    `;

    db.get(checkQuery, [subcategoryId], (err, row) => {
        if (err) {
            console.error('Error checking subcategory usage:', err);
            res.status(500).json({ error: 'Failed to check subcategory usage' });
            db.close();
            return;
        }

        if (row.material_count > 0) {
            res.status(409).json({
                error: 'Cannot delete subcategory that is used by materials',
                materialCount: row.material_count
            });
            db.close();
            return;
        }

        // Delete subcategory
        const deleteQuery = `DELETE FROM subcategories WHERE id = ? AND category_id = ?`;

        db.run(deleteQuery, [subcategoryId, categoryId], function (err) {
            if (err) {
                console.error('Error deleting subcategory:', err);
                res.status(500).json({ error: 'Failed to delete subcategory' });
            } else if (this.changes === 0) {
                res.status(404).json({ error: 'Subcategory not found' });
            } else {
                res.json({ message: 'Subcategory deleted successfully' });
            }
            db.close();
        });
    });
});

module.exports = router;

