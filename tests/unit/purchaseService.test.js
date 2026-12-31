/**
 * Unit Tests for Purchase Service
 */

const { PurchaseService } = require('../../services/purchaseService');
const { getDatabase } = require('../../database/init');
const { ValidationError, NotFoundError, DatabaseError } = require('../../utils/errors');

// Mock the database module
jest.mock('../../database/init');

describe('PurchaseService', () => {
    let service;
    let mockDb;
    let mockGetDatabase;

    beforeEach(() => {
        service = new PurchaseService();
        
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

    describe('generatePONumber', () => {
        it('should generate unique PO number in correct format', () => {
            const poNumber = service.generatePONumber();
            
            expect(poNumber).toMatch(/^PO-\d{8}-\d{9}-\d{3}$/);
            expect(poNumber).toContain('PO-');
        });

        it('should generate different PO numbers on subsequent calls', () => {
            const poNumber1 = service.generatePONumber();
            const poNumber2 = service.generatePONumber();
            
            expect(poNumber1).not.toBe(poNumber2);
        });
    });

    describe('generatePRNumber', () => {
        it('should generate unique PR number in correct format', () => {
            const prNumber = service.generatePRNumber();
            
            expect(prNumber).toMatch(/^PR-\d{8}-\d{9}-\d{3}$/);
            expect(prNumber).toContain('PR-');
        });
    });

    describe('generateReceiptNumber', () => {
        it('should generate unique receipt number in correct format', () => {
            const receiptNumber = service.generateReceiptNumber();
            
            expect(receiptNumber).toMatch(/^RCPT-\d{8}-\d{9}-\d{3}$/);
            expect(receiptNumber).toContain('RCPT-');
        });
    });

    describe('validatePOPayload', () => {
        it('should validate valid PO payload', () => {
            const validPayload = {
                supplier_id: 1,
                items: [
                    { material_id: 1, ordered_qty: 10, price: 5.0 },
                    { material_id: 2, ordered_qty: 5, price: 3.0 }
                ]
            };

            const result = service.validatePOPayload(validPayload);

            expect(result.valid).toBe(true);
            expect(result.errors).toHaveLength(0);
        });

        it('should detect invalid supplier_id', () => {
            const invalidPayload = {
                supplier_id: 'invalid',
                items: [{ material_id: 1, ordered_qty: 10, price: 5.0 }]
            };

            const result = service.validatePOPayload(invalidPayload);

            expect(result.valid).toBe(false);
            expect(result.errors).toContainEqual(
                expect.objectContaining({ field: 'supplier_id' })
            );
        });

        it('should detect missing items', () => {
            const invalidPayload = {
                supplier_id: 1,
                items: []
            };

            const result = service.validatePOPayload(invalidPayload);

            expect(result.valid).toBe(false);
            expect(result.errors).toContainEqual(
                expect.objectContaining({ field: 'items' })
            );
        });

        it('should detect invalid item quantities', () => {
            const invalidPayload = {
                supplier_id: 1,
                items: [
                    { material_id: 1, ordered_qty: -5, price: 5.0 },
                    { material_id: 2, ordered_qty: 0, price: 3.0 }
                ]
            };

            const result = service.validatePOPayload(invalidPayload);

            expect(result.valid).toBe(false);
            expect(result.errors.some(e => e.field.includes('ordered_qty'))).toBe(true);
        });
    });

    describe('validatePRPayload', () => {
        it('should validate valid PR payload', () => {
            const validPayload = {
                requester_id: 1,
                department: 'Engineering',
                items: [
                    { material_id: 1, requested_qty: 10 },
                    { material_id: 2, requested_qty: 5 }
                ]
            };

            const result = service.validatePRPayload(validPayload);

            expect(result.valid).toBe(true);
            expect(result.errors).toHaveLength(0);
        });

        it('should detect invalid requester_id', () => {
            const invalidPayload = {
                requester_id: 'invalid',
                items: [{ material_id: 1, requested_qty: 10 }]
            };

            const result = service.validatePRPayload(invalidPayload);

            expect(result.valid).toBe(false);
            expect(result.errors).toContainEqual(
                expect.objectContaining({ field: 'requester_id' })
            );
        });
    });

    describe('getPurchaseRequests', () => {
        it('should return purchase requests with totals', async () => {
            const mockPRs = [
                { id: 1, pr_no: 'PR-001', status: 'DRAFT', total_requested: 10, total_approved: 5 },
                { id: 2, pr_no: 'PR-002', status: 'SUBMITTED', total_requested: 15, total_approved: 0 }
            ];

            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, mockPRs);
            });

            const result = await service.getPurchaseRequests();

            expect(result).toHaveLength(2);
            expect(result[0]).toHaveProperty('total_requested', 10);
            expect(result[0]).toHaveProperty('total_approved', 5);
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should apply status filter', async () => {
            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, []);
            });

            await service.getPurchaseRequests({ status: 'APPROVED' });

            const calls = mockDb.all.mock.calls;
            expect(calls[0][0]).toContain('pr.status = ?');
            expect(calls[0][1]).toContain('APPROVED');
        });
    });

    describe('getPurchaseRequestById', () => {
        it('should return PR with items when found', async () => {
            const mockPR = { id: 1, pr_no: 'PR-001', status: 'DRAFT' };
            const mockItems = [
                { id: 1, material_id: 1, requested_qty: 10, material_name: 'Material 1' },
                { id: 2, material_id: 2, requested_qty: 5, material_name: 'Material 2' }
            ];

            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('FROM purchase_requests')) {
                    callback(null, mockPR);
                }
            });

            mockDb.all.mockImplementation((sql, params, callback) => {
                if (sql.includes('FROM purchase_request_items')) {
                    callback(null, mockItems);
                }
            });

            const result = await service.getPurchaseRequestById(1);

            expect(result).toEqual({
                ...mockPR,
                items: mockItems
            });
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should throw NotFoundError when PR not found', async () => {
            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, null);
            });

            await expect(service.getPurchaseRequestById(999)).rejects.toThrow(NotFoundError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('createPurchaseRequest', () => {
        it('should create PR with items successfully', async () => {
            const prData = {
                requester_id: 1,
                department: 'Engineering',
                notes: 'Test notes',
                items: [
                    { material_id: 1, requested_qty: 10, unit: 'kg' },
                    { material_id: 2, requested_qty: 5, unit: 'pcs' }
                ]
            };

            mockDb.all.mockImplementation((sql, params, callback) => {
                // Materials validation
                callback(null, [{ id: 1 }, { id: 2 }]);
            });

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO purchase_requests')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('BEGIN') || sql.includes('COMMIT')) {
                    callback(null);
                }
            });

            const result = await service.createPurchaseRequest(prData);

            expect(result).toEqual({ id: 1, pr_no: expect.stringMatching(/^PR-\d{8}-\d{9}-\d{3}$/) });
            expect(mockDb.run).toHaveBeenCalledWith('BEGIN TRANSACTION', [], expect.any(Function));
            expect(mockDb.run).toHaveBeenCalledWith('COMMIT', [], expect.any(Function));
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should validate materials exist', async () => {
            const prData = {
                items: [
                    { material_id: 999, requested_qty: 10 } // Non-existent material
                ]
            };

            mockDb.all.mockImplementation((sql, params, callback) => {
                // Materials validation - return empty array (material not found)
                callback(null, []);
            });

            await expect(service.createPurchaseRequest(prData)).rejects.toThrow(ValidationError);
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should rollback transaction on error', async () => {
            const prData = {
                items: [{ material_id: 1, requested_qty: 10 }]
            };

            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, [{ id: 1 }]);
            });

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO purchase_requests')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('BEGIN')) {
                    callback(null);
                } else if (sql.includes('INSERT INTO purchase_request_items')) {
                    callback(new Error('Insert failed'));
                }
            });

            await expect(service.createPurchaseRequest(prData)).rejects.toThrow(DatabaseError);
            expect(mockDb.run).toHaveBeenCalledWith('ROLLBACK', [], expect.any(Function));
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('submitPurchaseRequest', () => {
        it('should submit DRAFT PR successfully', async () => {
            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('SELECT status FROM purchase_requests')) {
                    callback(null, { status: 'DRAFT' });
                }
            });

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('UPDATE purchase_requests')) {
                    callback.call({ changes: 1 }, null);
                }
            });

            const result = await service.submitPurchaseRequest(1);

            expect(result).toEqual({ message: 'PR submitted', id: 1 });
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should throw error for non-DRAFT status', async () => {
            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, { status: 'SUBMITTED' });
            });

            await expect(service.submitPurchaseRequest(1)).rejects.toThrow(ValidationError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('approvePurchaseRequest', () => {
        it('should approve PR with valid approvals', async () => {
            const approvals = [
                { item_id: 1, approved_qty: 8 },
                { item_id: 2, approved_qty: 3 }
            ];

            mockDb.get.mockImplementation((sql, params, callback) => {
                if (sql.includes('SELECT status FROM purchase_requests')) {
                    callback(null, { status: 'SUBMITTED' });
                } else if (sql.includes('SELECT SUM')) {
                    callback(null, { rq: 15, aq: 11 }); // Partial approval
                }
            });

            mockDb.all.mockImplementation((sql, params, callback) => {
                if (sql.includes('SELECT id, requested_qty')) {
                    callback(null, [
                        { id: 1, requested_qty: 10 },
                        { id: 2, requested_qty: 5 }
                    ]);
                }
            });

            mockDb.run.mockImplementation((sql, params, callback) => {
                callback.call({ changes: 1 }, null);
            });

            const result = await service.approvePurchaseRequest(1, approvals);

            expect(result).toEqual({ 
                message: 'PR approved', 
                id: 1, 
                status: 'PARTLY_APPROVED' 
            });
            expect(mockDb.close).toHaveBeenCalled();
        });

        it('should validate approval quantities', async () => {
            const approvals = [
                { item_id: 1, approved_qty: 15 } // Exceeds requested quantity
            ];

            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, { status: 'SUBMITTED' });
            });

            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, [{ id: 1, requested_qty: 10 }]);
            });

            await expect(service.approvePurchaseRequest(1, approvals)).rejects.toThrow(ValidationError);
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('getPurchaseOrders', () => {
        it('should return purchase orders with supplier names', async () => {
            const mockPOs = [
                { id: 1, po_number: 'PO-001', supplier_name: 'Supplier A', status: 'DRAFT' },
                { id: 2, po_number: 'PO-002', supplier_name: 'Supplier B', status: 'APPROVED' }
            ];

            mockDb.all.mockImplementation((sql, params, callback) => {
                callback(null, mockPOs);
            });

            const result = await service.getPurchaseOrders();

            expect(result).toHaveLength(2);
            expect(result[0]).toHaveProperty('supplier_name', 'Supplier A');
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('createPurchaseOrder', () => {
        it('should create PO with items successfully', async () => {
            const poData = {
                supplier_id: 1,
                pr_id: 1,
                notes: 'Test PO',
                items: [
                    { material_id: 1, ordered_qty: 10, price: 5.0, currency: 'USD' },
                    { material_id: 2, ordered_qty: 5, price: 3.0, currency: 'EGP' }
                ]
            };

            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO purchase_orders')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('BEGIN') || sql.includes('COMMIT')) {
                    callback(null);
                }
            });

            mockDb.get.mockImplementation((sql, params, callback) => {
                callback(null, { id: 1, po_number: 'PO-001', supplier_name: 'Supplier A' });
            });

            const result = await service.createPurchaseOrder(poData);

            expect(result).toHaveProperty('id', 1);
            expect(result).toHaveProperty('po_number', 'PO-001');
            expect(mockDb.close).toHaveBeenCalled();
        });
    });

    describe('recordMovement', () => {
        it('should record inventory movement successfully', async () => {
            mockDb.run.mockImplementation((sql, params, callback) => {
                if (sql.includes('INSERT INTO inventory_movements')) {
                    callback.call({ lastID: 1 }, null);
                } else if (sql.includes('UPDATE inventory')) {
                    callback.call({ changes: 1 }, null);
                } else if (sql.includes('BEGIN') || sql.includes('COMMIT')) {
                    callback(null);
                }
            });

            const result = await service.recordMovement(1, 'IN', 10, 1, 'PURCHASE_ORDER', 'Test movement');

            expect(result).toBe(1);
        });
    });
});