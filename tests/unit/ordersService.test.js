/**
 * Unit Tests for Orders Service
 */

const { OrdersService } = require('../../services/ordersService');
const { getDatabase } = require('../../database/init');
const { ValidationError, NotFoundError, DatabaseError } = require('../../utils/errors');

// Mock the database module
jest.mock('../../database/init');
jest.mock('../../utils/unitConversion', () => ({
    calculatePurchaseQuantity: jest.fn((qty, fromUnit, toUnit, packSize, conversions) => ({
        purchaseQuantityNeeded: qty,
        packagesNeeded: Math.ceil(qty / packSize)
    })),
    convertUnits: jest.fn((value, fromUnit, toUnit, conversions) => {
        if (fromUnit === toUnit) return value;
        return value * 1000; // Mock conversion
    })
}));

describe('OrdersService', () => {
    let service;
    let mockDb;
    let mockGetDatabase;

    beforeEach(() => {
        service = new OrdersService();
        
        // Create mock database
        mockDb = {
            all: jest.fn(),
            get: jest.fn(),
            run: jest.fn(),
            close: jest.fn(),
            serialize: jest.fn((callback) => callback())
        };
        
        mockGetDatabase = jest.fn().mockResolvedValue(mockDb);
        getDatabase.mockImplementation(mockGetDatabase);
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('generateOrderNumber', () => {
        it('should generate unique order number in correct format', () => {
            const orderNumber = service.generateOrderNumber();
            
            expect(orderNumber).toMatch(/^ORD-\d{8}-\d{9}$/);
            expect(orderNumber).toContain('ORD-');
        });

        it('should generate different order numbers on subsequent calls', () => {
            const orderNumber1 = service.generateOrderNumber();
            const orderNumber2 = service.generateOrderNumber();
            
            expect(orderNumber1).not.toBe(orderNumber2);
        });
    });

    describe('getOrders', () => {
        it('should return orders with calculated totals', async () => {
            const mockOrders = [
                { id: 1, customer_name: 'Customer 1', order_date: '2024-01-01' },
                { id: 2, customer_name: 'Customer 2', order_date: '2024-01-02' }
            ];
            
            const mockItems = [
                { order_id: 1, item_type: 'bom', bom_model_id: 1, quantity: 2, total_cost: 100 },
                { order_id: 2, item_type: 'material', total_cost: 50 }
            ];

            mockDb.all.mockImplementation((sql, params, callback) => {
                if (sql.includes('FROM orders')) {
                    callback(null, mockOrders);
                } else if (sql.includes('FROM order_items')) {
                    callback(null, mockItems.filter(item => item.order_id === params[0]));
                }
            });

            const result = await service.getOrders();

            expect(result).toHaveLength(2);
            expect(result[0]).toHaveProperty('items_count');
            expect(result[0]).toHaveProperty('total_cost');
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should apply filters when provided', async () => {
            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, []);
            });

            await service.getOrders({ 
                status: 'pending', 
                customer_name: 'Test Customer',
                limit: 10,
                offset: 5
            });

            const calls = mockDb.all.mock.calls;
            expect(calls[0][0]).toContain('status = ?');
            expect(calls[0][0]).toContain('customer_name LIKE ?');
            expect(calls[0][0]).toContain('LIMIT ? OFFSET ?');
        });

        it('should handle database errors', async () => {
            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(new Error('Database error'));
            });

            await expect(service.getOrders()).rejects.toThrow(DatabaseError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('getOrderById', () => {
        it('should return order with items when found', async () => {
            const mockOrder = { 
                id: 1, 
                customer_name: 'Test Customer', 
                order_date: '2024-01-01' 
            };
            const mockItems = [
                { id: 1, order_id: 1, bom_name: 'BOM 1' },
                { id: 2, order_id: 1, bom_name: 'BOM 2' }
            ];

            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('FROM orders')) {
                    callback(null, mockOrder);
                }
            });

            mockDb.all.mockImplementation((sql, params, callback) => {
                if (sql.includes('JOIN bom_models')) {
                    callback(null, mockItems);
                }
            });

            const result = await service.getOrderById(1);

            expect(result).toEqual({
                ...mockOrder,
                items: mockItems,
                item_count: 2
            });
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should throw NotFoundError when order not found', async () => {
            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, null);
            });

            await expect(service.getOrderById(999)).rejects.toThrow(NotFoundError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('createOrder', () => {
        it('should create order with items successfully', async () => {
            const orderData = {
                customer_name: 'Test Customer',
                notes: 'Test notes',
                items: [
                    { bom_model_id: 1, quantity: 2 },
                    { bom_model_id: 2, quantity: 3 }
                ]
            };

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO orders')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('BEGIN') || sql.includes('COMMIT')) {
                    callback(null);
                } else if (sql.includes('UPDATE orders SET total_cost')) {
                    callback(null);
                }
            });

            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('SELECT COALESCE(SUM')) {
                    callback(null, { bom_cost: 100 });
                } else if (sql.includes('SELECT * FROM orders')) {
                    callback(null, { id: 1, customer_name: 'Test Customer' });
                }
            });

            const result = await service.createOrder(orderData);

            expect(result).toHaveProperty('id', 1);
            expect(result).toHaveProperty('total_cost');
            expect(result).toHaveProperty('item_count', 2);
            expect(mockDb.run).toHaveBeenCalledWith('BEGIN TRANSACTION', [], expect.any(Function));
            expect(mockDb.run).toHaveBeenCalledWith('COMMIT', [], expect.any(Function));
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should create order without items', async () => {
            const orderData = {
                customer_name: 'Test Customer',
                notes: 'Test notes'
            };

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO orders')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('COMMIT')) {
                    callback(null);
                }
            });

            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, { id: 1, customer_name: 'Test Customer' });
            });

            const result = await service.createOrder(orderData);

            expect(result).toHaveProperty('id', 1);
            expect(result).toHaveProperty('total_cost', 0);
            expect(result).toHaveProperty('item_count', 0);
        });

        it('should throw ValidationError for invalid customer name', async () => {
            const orderData = { customer_name: '' };

            await expect(service.createOrder(orderData)).rejects.toThrow(ValidationError);
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should rollback transaction on error', async () => {
            const orderData = {
                customer_name: 'Test Customer',
                items: [{ bom_model_id: 1, quantity: 2 }]
            };

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO orders')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('BEGIN')) {
                    callback(null);
                } else if (sql.includes('INSERT INTO order_items')) {
                    callback(new Error('Insert failed'));
                }
            });

            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, { bom_cost: 100 });
            });

            await expect(service.createOrder(orderData)).rejects.toThrow(DatabaseError);
            expect(mockDb.run).toHaveBeenCalledWith('ROLLBACK', [], expect.any(Function));
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('updateOrder', () => {
        it('should update order successfully', async () => {
            const updateData = {
                customer_name: 'Updated Customer',
                notes: 'Updated notes',
                status: 'completed'
            };

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('UPDATE orders')) {
                    callback.call({ changes: 1 }, null);
                }
            });

            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, { id: 1, customer_name: 'Updated Customer' });
            });

            const result = await service.updateOrder(1, updateData);

            expect(result).toHaveProperty('customer_name', 'Updated Customer');
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should throw NotFoundError when order not found', async () => {
            mockDb.run.mockImplementation((sql, params, callback) => {
                callback.call({ changes: 0 }, null);
            });

            await expect(service.updateOrder(999, { customer_name: 'Test' })).rejects.toThrow(NotFoundError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('deleteOrder', () => {
        it('should delete order successfully', async () => {
            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('SELECT id FROM orders')) {
                    callback(null, { id: 1 });
                }
            });

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('PRAGMA foreign_keys')) {
                    callback(null);
                } else if (sql.includes('DELETE FROM orders')) {
                    callback.call({ changes: 1 }, null);
                }
            });

            const result = await service.deleteOrder(1);

            expect(result).toEqual({ message: 'Order deleted successfully' });
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should throw NotFoundError when order not found', async () => {
            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, null);
            });

            await expect(service.deleteOrder(999)).rejects.toThrow(NotFoundError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('calculateOrderCost', () => {
        it('should calculate total order cost', async () => {
            const mockItems = [
                { order_id: 1, item_type: 'bom', bom_model_id: 1, quantity: 2, total_cost: 100 },
                { order_id: 1, item_type: 'material', total_cost: 50 }
            ];

            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, mockItems);
            });

            const result = await service.calculateOrderCost(1);

            expect(result).toEqual({
                order_id: 1,
                item_count: 2,
                total_cost: expect.any(Number)
            });
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('calculateMaterialRequirements', () => {
        it('should calculate material requirements for order', async () => {
            const mockBomRows = [
                {
                    material_id: 1,
                    material_name: 'Material 1',
                    material_cost: 10,
                    material_unit: 'kg',
                    bom_qty_needed: 5,
                    custom_conversions: '{}'
                }
            ];

            mockDb.all.mockImplementation((sql, params, callback) => {
                if (sql.includes('JOIN bom_items bi')) {
                    callback(null, mockBomRows);
                } else if (sql.includes('JOIN bundle_items')) {
                    callback(null, []);
                }
            });

            const result = await service.calculateMaterialRequirements(1);

            expect(result).toHaveProperty('order_id', 1);
            expect(result).toHaveProperty('materials');
            expect(result).toHaveProperty('total_materials');
            expect(result).toHaveProperty('total_cost');
            expect(result).toHaveProperty('calculated_at');
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('addOrderItem', () => {
        it('should add BOM item to order', async () => {
            const itemData = {
                bom_model_id: 1,
                quantity: 2,
                item_type: 'bom'
            };

            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('SELECT id FROM orders')) {
                    callback(null, { id: 1 });
                } else if (sql.includes('SELECT pb.total_cost')) {
                    callback(null, { bundle_cost: 100 });
                } else if (sql.includes('SELECT * FROM order_items')) {
                    callback(null, { id: 1, item_name: 'Test Item' });
                }
            });

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO order_items')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('UPDATE orders SET total_cost')) {
                    callback(null);
                }
            });

            // Mock computeBomUnitCost
            service.computeBomUnitCost = jest.fn().mockResolvedValue(50);

            const result = await service.addOrderItem(1, itemData);

            expect(result).toHaveProperty('id', 1);
            expect(result).toHaveProperty('item_name', 'Test Item');
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should validate item data', async () => {
            await expect(service.addOrderItem(1, {})).rejects.toThrow(ValidationError);
            await expect(service.addOrderItem(1, { quantity: 0 })).rejects.toThrow(ValidationError);
            await expect(service.addOrderItem(1, { quantity: 1, item_type: 'invalid' })).rejects.toThrow(ValidationError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('removeOrderItem', () => {
        it('should remove item from order', async () => {
            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('DELETE FROM order_items')) {
                    callback.call({ changes: 1 }, null);
                } else if (sql.includes('UPDATE orders SET total_cost')) {
                    callback(null);
                }
            });

            const result = await service.removeOrderItem(1, 1);

            expect(result).toEqual({ message: 'Order item deleted successfully' });
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should throw NotFoundError when item not found', async () => {
            mockDb.run.mockImplementation((sql, params, callback) => {
                callback.call({ changes: 0 }, null);
            });

            await expect(service.removeOrderItem(1, 999)).rejects.toThrow(NotFoundError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });
});