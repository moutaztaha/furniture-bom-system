/**
 * Bulk Operations Service
 * Provides bulk actions for inventory, materials, orders, and BOMs
 */

const { getDatabase } = require('../database/init');

const bulkOperationsService = {
    /**
     * Bulk update materials
     */
    updateMaterials: async (ids, updates) => {
        const db = await getDatabase();
        const setClauses = [];
        const params = [];

        if (updates.category_id !== undefined) {
            setClauses.push('category_id = ?');
            params.push(updates.category_id);
        }
        if (updates.cost_per_unit !== undefined) {
            setClauses.push('cost_per_unit = ?');
            params.push(updates.cost_per_unit);
        }
        if (updates.reorder_point !== undefined) {
            setClauses.push('reorder_point = ?');
            params.push(updates.reorder_point);
        }
        if (updates.supplier_id !== undefined) {
            setClauses.push('supplier_id = ?');
            params.push(updates.supplier_id);
        }
        if (updates.unit !== undefined) {
            setClauses.push('unit = ?');
            params.push(updates.unit);
        }

        if (setClauses.length === 0) {
            return { updated: 0, error: 'No valid fields to update' };
        }

        setClauses.push("updated_at = datetime('now')");
        const placeholders = ids.map(() => '?').join(',');

        return new Promise((resolve, reject) => {
            db.run(
                `UPDATE materials SET ${setClauses.join(', ')} WHERE id IN (${placeholders})`,
                [...params, ...ids],
                function (err) {
                    if (err) reject(err);
                    else resolve({ updated: this.changes, ids });
                }
            );
        });
    },

    /**
     * Bulk delete materials
     */
    deleteMaterials: async (ids) => {
        const db = await getDatabase();
        const placeholders = ids.map(() => '?').join(',');

        return new Promise((resolve, reject) => {
            db.run(
                `DELETE FROM materials WHERE id IN (${placeholders})`,
                ids,
                function (err) {
                    if (err) reject(err);
                    else resolve({ deleted: this.changes, ids });
                }
            );
        });
    },

    /**
     * Bulk adjust inventory quantities
     */
    adjustInventory: async (adjustments) => {
        const db = await getDatabase();
        const results = [];

        for (const adj of adjustments) {
            await new Promise((resolve, reject) => {
                db.run(
                    `UPDATE materials SET quantity = quantity + ?, updated_at = datetime('now') WHERE id = ?`,
                    [adj.quantity, adj.material_id],
                    function (err) {
                        if (err) {
                            results.push({ material_id: adj.material_id, success: false, error: err.message });
                        } else {
                            results.push({ material_id: adj.material_id, success: true, changes: this.changes });
                        }
                        resolve();
                    }
                );
            });
        }

        return {
            total: adjustments.length,
            successful: results.filter(r => r.success).length,
            failed: results.filter(r => !r.success).length,
            details: results
        };
    },

    /**
     * Bulk update order status
     */
    updateOrderStatus: async (ids, newStatus) => {
        const db = await getDatabase();
        const placeholders = ids.map(() => '?').join(',');

        return new Promise((resolve, reject) => {
            db.run(
                `UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id IN (${placeholders})`,
                [newStatus, ...ids],
                function (err) {
                    if (err) reject(err);
                    else resolve({ updated: this.changes, newStatus, ids });
                }
            );
        });
    },

    /**
     * Bulk assign category
     */
    assignCategory: async (entityType, ids, categoryId) => {
        const db = await getDatabase();
        const tables = {
            materials: 'materials',
            boms: 'boms'
        };

        const table = tables[entityType];
        if (!table) return { error: 'Invalid entity type' };

        const placeholders = ids.map(() => '?').join(',');

        return new Promise((resolve, reject) => {
            db.run(
                `UPDATE ${table} SET category_id = ?, updated_at = datetime('now') WHERE id IN (${placeholders})`,
                [categoryId, ...ids],
                function (err) {
                    if (err) reject(err);
                    else resolve({ updated: this.changes, categoryId, ids });
                }
            );
        });
    },

    /**
     * Bulk export items
     */
    getItemsForExport: async (entityType, ids) => {
        const db = await getDatabase();
        const tables = {
            materials: 'SELECT * FROM materials',
            boms: 'SELECT * FROM boms',
            orders: 'SELECT * FROM orders'
        };

        const baseQuery = tables[entityType];
        if (!baseQuery) return { error: 'Invalid entity type' };

        const placeholders = ids.map(() => '?').join(',');

        return new Promise((resolve, reject) => {
            db.all(`${baseQuery} WHERE id IN (${placeholders})`, ids, (err, rows) => {
                if (err) reject(err);
                else resolve(rows || []);
            });
        });
    }
};

module.exports = bulkOperationsService;
