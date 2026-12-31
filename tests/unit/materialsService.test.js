/**
 * Materials Service Unit Tests
 * Tests for the materials service layer
 */

const materialsService = require('../../services/materialsService');
const { getDatabase } = require('../../database/init');

// Mock the database
jest.mock('../../database/init', () => ({
    getDatabase: jest.fn()
}));

describe('MaterialsService', () => {
    let mockDb;
    let service;

    beforeEach(() => {
        // Create mock database
        mockDb = {
            get: jest.fn(),
            all: jest.fn(),
            run: jest.fn(),
            prepare: jest.fn(),
            close: jest.fn(),
            serialize: jest.fn((callback) => callback()),
            exec: jest.fn()
        };

        // Mock prepared statement
        const mockStmt = {
            run: jest.fn(),
            finalize: jest.fn()
        };
        mockDb.prepare.mockReturnValue(mockStmt);

        // Setup service
        getDatabase.mockResolvedValue(mockDb);
        service = materialsService;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('getMaterials', () => {
        it('should return materials with pagination', async () => {
            const mockCount = { total: 25 };
            const mockMaterials = [
                { id: 1, name: 'Material 1', current_cost: 10.50 },
                { id: 2, name: 'Material 2', current_cost: 15.75 }
            ];

            mockDb.get.mockImplementation((query, params, callback) => {
                callback(null, mockCount);
            });

            mockDb.all.mockImplementation((query, params, callback) => {
                callback(null, mockMaterials);
            });

            const result = await service.getMaterials({
                page: 1,
                pageSize: 10
            });

            expect(result).toEqual({
                data: mockMaterials,
                pagination: {
                    current: 1,
                    pageSize: 10,
                    total: 25,
                    showSizeChanger: true,
                    showQuickJumper: true,
                    showTotal: expect.any(Function)
                }
            });
        });

        it('should apply search filter', async () => {
            const mockCount = { total: 5 };
            const mockMaterials = [
                { id: 1, name: 'Steel Plate', current_cost: 25.00 }
            ];

            mockDb.get.mockImplementation((query, params, callback) => {
                expect(params).toContain('%steel%');
                callback(null, mockCount);
            });

            mockDb.all.mockImplementation((query, params, callback) => {
                callback(null, mockMaterials);
            });

            await service.getMaterials({
                page: 1,
                pageSize: 10,
                search: 'steel'
            });

            expect(mockDb.get).toHaveBeenCalled();
            expect(mockDb.all).toHaveBeenCalled();
        });

        it('should apply cost range filter', async () => {
            const mockCount = { total: 3 };
            const mockMaterials = [
                { id: 1, name: 'Material 1', current_cost: 15.00 },
                { id: 2, name: 'Material 2', current_cost: 25.00 }
            ];

            mockDb.get.mockImplementation((query, params, callback) => {
                expect(params).toContain(10); // minCost
                expect(params).toContain(30); // maxCost
                callback(null, mockCount);
            });

            mockDb.all.mockImplementation((query, params, callback) => {
                callback(null, mockMaterials);
            });

            await service.getMaterials({
                page: 1,
                pageSize: 10,
                minCost: 10,
                maxCost: 30
            });
        });

        it('should handle database errors', async () => {
            mockDb.get.mockImplementation((query, params, callback) => {
                callback(new Error('Database error'), null);
            });

            await expect(service.getMaterials({})).rejects.toThrow('Database error');
        });
    });

    describe('getMaterialById', () => {
        it('should return material by ID', async () => {
            const mockMaterial = {
                id: 1,
                name: 'Steel Plate',
                current_cost: 25.00,
                price_history_count: 5
            };

            mockDb.get.mockImplementation((query, params, callback) => {
                expect(params).toContain(1);
                callback(null, mockMaterial);
            });

            const result = await service.getMaterialById(1);
            expect(result).toEqual(mockMaterial);
        });

        it('should return null if material not found', async () => {
            mockDb.get.mockImplementation((query, params, callback) => {
                callback(null, null);
            });

            const result = await service.getMaterialById(999);
            expect(result).toBeNull();
        });
    });

    describe('createMaterial', () => {
        it('should create new material', async () => {
            const materialData = {
                name: 'New Material',
                description: 'Test description',
                unit: 'pcs',
                current_cost: 15.00,
                category_id: 1,
                subcategory_id: 1
            };

            // Mock duplicate check
            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('LOWER(name)')) {
                    callback(null, null); // No duplicate
                } else {
                    callback(null, { lastID: 123 });
                }
            });

            // Mock insert
            mockDb.run.mockImplementation((query, params, callback) => {
                callback.call({ lastID: 123 }, null);
            });

            const result = await service.createMaterial(materialData);
            expect(result.id).toBe(123);
        });

        it('should throw error for duplicate name', async () => {
            const materialData = {
                name: 'Existing Material',
                unit: 'pcs',
                current_cost: 15.00
            };

            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('LOWER(name)')) {
                    callback(null, { id: 1 }); // Duplicate found
                }
            });

            await expect(service.createMaterial(materialData))
                .rejects.toThrow('Material with this name already exists');
        });

        it('should validate input data', async () => {
            const invalidData = {
                name: '', // Invalid: empty name
                unit: 'pcs'
            };

            await expect(service.createMaterial(invalidData))
                .rejects.toThrow('Validation failed');
        });
    });

    describe('updateMaterial', () => {
        it('should update existing material', async () => {
            const materialData = {
                name: 'Updated Material',
                description: 'Updated description',
                unit: 'pcs',
                current_cost: 20.00,
                category_id: 1
            };

            // Mock existing material check
            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('WHERE m.id =')) {
                    callback(null, { id: 1, current_cost: 15.00 });
                } else if (query.includes('LOWER(name)') && query.includes('id !=')) {
                    callback(null, null); // No duplicate
                }
            });

            // Mock update
            mockDb.run.mockImplementation((query, params, callback) => {
                callback(null);
            });

            const result = await service.updateMaterial(1, materialData);
            expect(result).toBeDefined();
        });

        it('should add price history when cost changes', async () => {
            const materialData = {
                name: 'Updated Material',
                unit: 'pcs',
                current_cost: 25.00 // Different from existing
            };

            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('WHERE m.id =')) {
                    callback(null, { id: 1, current_cost: 15.00 });
                } else if (query.includes('id !=')) {
                    callback(null, null);
                }
            });

            mockDb.run.mockImplementation((query, params, callback) => {
                callback(null);
            });

            await service.updateMaterial(1, materialData);
            
            // Verify price history insert was called
            expect(mockDb.run).toHaveBeenCalledWith(
                expect.stringContaining('INSERT INTO price_history'),
                expect.arrayContaining([1, 25.00]),
                expect.any(Function)
            );
        });

        it('should throw error if material not found', async () => {
            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('WHERE m.id =')) {
                    callback(null, null); // Not found
                }
            });

            await expect(service.updateMaterial(999, {}))
                .rejects.toThrow('Material not found');
        });
    });

    describe('deleteMaterial', () => {
        it('should delete material when not used in BOMs', async () => {
            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('WHERE m.id =')) {
                    callback(null, { id: 1, name: 'Test Material' });
                } else if (query.includes('bom_items')) {
                    callback(null, { count: 0 }); // Not used in BOMs
                }
            });

            mockDb.run.mockImplementation((query, params, callback) => {
                callback(null);
            });

            const result = await service.deleteMaterial(1);
            expect(result.message).toBe('Material deleted successfully');
        });

        it('should prevent deletion if material is used in BOMs', async () => {
            mockDb.get.mockImplementation((query, params, callback) => {
                if (query.includes('WHERE m.id =')) {
                    callback(null, { id: 1, name: 'Test Material' });
                } else if (query.includes('bom_items')) {
                    callback(null, { count: 3 }); // Used in 3 BOMs
                }
            });

            await expect(service.deleteMaterial(1))
                .rejects.toThrow('Cannot delete material: it is used in 3 BOM(s)');
        });
    });

    describe('getPriceHistory', () => {
        it('should return price history for material', async () => {
            const mockHistory = [
                { id: 1, cost: 10.00, effective_date: '2024-01-01' },
                { id: 2, cost: 12.00, effective_date: '2024-02-01' }
            ];

            mockDb.all.mockImplementation((query, params, callback) => {
                expect(params).toContain(1);
                callback(null, mockHistory);
            });

            const result = await service.getPriceHistory(1);
            expect(result).toEqual(mockHistory);
        });
    });

    describe('searchMaterials', () => {
        it('should search materials by term', async () => {
            const mockResults = [
                { id: 1, name: 'Steel Plate' },
                { id: 2, name: 'Steel Rod' }
            ];

            mockDb.all.mockImplementation((query, params, callback) => {
                expect(params).toContain('%steel%');
                callback(null, mockResults);
            });

            const result = await service.searchMaterials('steel');
            expect(result).toEqual(mockResults);
        });
    });

    describe('getMaterialStats', () => {
        it('should return material statistics', async () => {
            const mockStats = {
                total_materials: 150,
                total_categories: 12,
                avg_cost: 25.50,
                min_cost: 1.00,
                max_cost: 500.00
            };

            mockDb.get.mockImplementation((query, params, callback) => {
                callback(null, mockStats);
            });

            const result = await service.getMaterialStats();
            expect(result).toEqual(mockStats);
        });
    });
});