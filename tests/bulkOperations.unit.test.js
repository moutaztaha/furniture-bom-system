/**
 * Bulk Operations Service Unit Tests
 * Uses in-memory test database - does NOT affect real database
 */

const {
    createTestDatabase,
    getTestDatabase,
    closeTestDatabase
} = require('./testDatabase');

// Mock the database module BEFORE requiring the service
jest.mock('../database/init', () => ({
    getDatabase: async () => require('./testDatabase').getTestDatabase()
}));

const bulkOperationsService = require('../services/bulkOperationsService');

describe('Bulk Operations Service', () => {
    let testMaterialIds = [];

    beforeAll(async () => {
        await createTestDatabase();
    });

    afterAll(async () => {
        await closeTestDatabase();
    });

    beforeEach(async () => {
        const db = getTestDatabase();
        testMaterialIds = [];

        // Create test materials
        for (let i = 0; i < 5; i++) {
            const id = await new Promise((resolve, reject) => {
                db.run(
                    `INSERT INTO materials (name, sku, quantity, cost_per_unit, unit) 
           VALUES (?, ?, ?, ?, ?)`,
                    [`BulkTestMaterial_${i}`, `BULK-${i}`, 100, 10.00, 'pcs'],
                    function (err) {
                        if (err) reject(err);
                        else resolve(this.lastID);
                    }
                );
            });
            testMaterialIds.push(id);
        }
    });

    afterEach(async () => {
        const db = getTestDatabase();
        if (testMaterialIds.length > 0) {
            const placeholders = testMaterialIds.map(() => '?').join(',');
            await new Promise((resolve) => {
                db.run(`DELETE FROM materials WHERE id IN (${placeholders})`, testMaterialIds, resolve);
            });
        }
    });

    describe('updateMaterials', () => {
        test('should update multiple materials at once', async () => {
            const result = await bulkOperationsService.updateMaterials(
                testMaterialIds.slice(0, 3),
                { cost_per_unit: 15.00 }
            );

            expect(result.updated).toBe(3);
            expect(result.ids).toHaveLength(3);
        });

        test('should update category for multiple items', async () => {
            const result = await bulkOperationsService.updateMaterials(
                testMaterialIds,
                { category_id: 1 }
            );

            expect(result.updated).toBe(5);
        });

        test('should return error for empty updates object', async () => {
            const result = await bulkOperationsService.updateMaterials(
                testMaterialIds,
                {}
            );

            expect(result.error).toBe('No valid fields to update');
        });

        test('should handle mixed valid/invalid fields', async () => {
            const result = await bulkOperationsService.updateMaterials(
                testMaterialIds.slice(0, 2),
                { cost_per_unit: 20.00, invalid_field: 'test' }
            );

            // Should update with valid field only
            expect(result.updated).toBe(2);
        });
    });

    describe('deleteMaterials', () => {
        test('should delete multiple materials', async () => {
            const idsToDelete = testMaterialIds.slice(0, 2);
            const result = await bulkOperationsService.deleteMaterials(idsToDelete);

            expect(result.deleted).toBe(2);

            // Remove from list so afterEach doesn't try to delete again
            testMaterialIds = testMaterialIds.slice(2);
        });

        test('should handle non-existent IDs gracefully', async () => {
            const result = await bulkOperationsService.deleteMaterials([999999, 999998]);
            expect(result.deleted).toBe(0);
        });

        test('should return correct IDs', async () => {
            const idsToDelete = [testMaterialIds[0]];
            const result = await bulkOperationsService.deleteMaterials(idsToDelete);

            expect(result.ids).toEqual(idsToDelete);
            testMaterialIds = testMaterialIds.slice(1);
        });
    });

    describe('adjustInventory', () => {
        test('should adjust quantities for multiple items', async () => {
            const adjustments = [
                { material_id: testMaterialIds[0], quantity: 50 },
                { material_id: testMaterialIds[1], quantity: -25 },
                { material_id: testMaterialIds[2], quantity: 100 }
            ];

            const result = await bulkOperationsService.adjustInventory(adjustments);

            expect(result.total).toBe(3);
            expect(result.successful).toBe(3);
            expect(result.failed).toBe(0);
        });

        test('should report details for each adjustment', async () => {
            const adjustments = [
                { material_id: testMaterialIds[0], quantity: 10 }
            ];

            const result = await bulkOperationsService.adjustInventory(adjustments);

            expect(result.details).toHaveLength(1);
            expect(result.details[0].success).toBe(true);
        });
    });

    describe('assignCategory', () => {
        test('should assign category to materials', async () => {
            const result = await bulkOperationsService.assignCategory(
                'materials',
                testMaterialIds.slice(0, 3),
                2
            );

            expect(result.updated).toBe(3);
            expect(result.categoryId).toBe(2);
        });

        test('should reject invalid entity types', async () => {
            const result = await bulkOperationsService.assignCategory(
                'invalid_entity',
                [1, 2, 3],
                1
            );

            expect(result.error).toBe('Invalid entity type');
        });
    });

    describe('getItemsForExport', () => {
        test('should retrieve materials for export', async () => {
            const result = await bulkOperationsService.getItemsForExport(
                'materials',
                testMaterialIds.slice(0, 2)
            );

            expect(result).toHaveLength(2);
            expect(result[0].name).toContain('BulkTestMaterial');
        });

        test('should reject invalid entity types', async () => {
            const result = await bulkOperationsService.getItemsForExport(
                'invalid_type',
                [1, 2]
            );

            expect(result.error).toBeDefined();
        });

        test('should return empty array for non-existent IDs', async () => {
            const result = await bulkOperationsService.getItemsForExport(
                'materials',
                [999999]
            );

            expect(result).toHaveLength(0);
        });
    });
});
