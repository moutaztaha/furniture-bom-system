/**
 * Cost Variance Service Unit Tests
 * Uses in-memory test database - does NOT affect real database
 */

const {
    createTestDatabase,
    getTestDatabase,
    closeTestDatabase,
    resetTestDatabase
} = require('./testDatabase');

// Mock the database module
jest.mock('../database/init', () => ({
    getDatabase: async () => require('./testDatabase').getTestDatabase()
}));

const costVarianceService = require('../services/costVarianceService');

describe('Cost Variance Service', () => {
    beforeAll(async () => {
        await createTestDatabase();
    });

    afterAll(async () => {
        await closeTestDatabase();
    });

    beforeEach(async () => {
        await resetTestDatabase();
    });

    describe('recordEstimate', () => {
        test('should record an estimated cost', async () => {
            const result = await costVarianceService.recordEstimate('project', 1, 1000, { materials: 600, labor: 400 });

            expect(result).toBeDefined();
            expect(result.id).toBeDefined();
        });

        test('should update existing estimate on upsert', async () => {
            await costVarianceService.recordEstimate('project', 2, 500);
            const result = await costVarianceService.recordEstimate('project', 2, 750);

            expect(result.id).toBeDefined();
        });
    });

    describe('recordActualCost', () => {
        test('should record an actual cost entry', async () => {
            const result = await costVarianceService.recordActualCost(
                'project', 1, 250, 'materials', 'Wood purchase'
            );

            expect(result).toBeDefined();
            expect(result.id).toBeDefined();
        });

        test('should allow multiple actual cost entries for same entity', async () => {
            await costVarianceService.recordActualCost('project', 3, 100, 'materials');
            await costVarianceService.recordActualCost('project', 3, 200, 'labor');
            const result = await costVarianceService.recordActualCost('project', 3, 50, 'overhead');

            expect(result.id).toBeDefined();
        });
    });

    describe('getVarianceReport', () => {
        test('should calculate under-budget variance correctly', async () => {
            await costVarianceService.recordEstimate('project', 10, 1000);
            await costVarianceService.recordActualCost('project', 10, 600, 'materials');
            await costVarianceService.recordActualCost('project', 10, 300, 'labor');

            const report = await costVarianceService.getVarianceReport('project', 10);

            expect(report.estimated.total).toBe(1000);
            expect(report.actual.total).toBe(900);
            expect(report.variance.amount).toBe(-100); // Under budget
            expect(report.variance.status).toBe('under_budget');
        });

        test('should detect over budget correctly', async () => {
            await costVarianceService.recordEstimate('project', 11, 500);
            await costVarianceService.recordActualCost('project', 11, 400, 'materials');
            await costVarianceService.recordActualCost('project', 11, 200, 'labor');

            const report = await costVarianceService.getVarianceReport('project', 11);

            expect(report.variance.amount).toBe(100); // Over budget
            expect(report.variance.status).toBe('over_budget');
        });

        test('should calculate variance percentage correctly', async () => {
            await costVarianceService.recordEstimate('project', 12, 1000);
            await costVarianceService.recordActualCost('project', 12, 1100, 'total');

            const report = await costVarianceService.getVarianceReport('project', 12);

            expect(report.variance.percentage).toBe(10); // 10% over
        });

        test('should handle missing estimate gracefully', async () => {
            await costVarianceService.recordActualCost('project', 99, 500, 'materials');

            const report = await costVarianceService.getVarianceReport('project', 99);

            expect(report.estimated.total).toBe(0);
            expect(report.actual.total).toBe(500);
        });

        test('should group actual costs by category', async () => {
            await costVarianceService.recordEstimate('project', 20, 1000);
            await costVarianceService.recordActualCost('project', 20, 300, 'materials');
            await costVarianceService.recordActualCost('project', 20, 200, 'materials');
            await costVarianceService.recordActualCost('project', 20, 400, 'labor');

            const report = await costVarianceService.getVarianceReport('project', 20);

            expect(report.actual.byCategory.length).toBe(2);
            const materialsCategory = report.actual.byCategory.find(c => c.category === 'materials');
            expect(materialsCategory.total).toBe(500);
        });
    });

    describe('getVarianceSummary', () => {
        test('should aggregate multiple entities', async () => {
            await costVarianceService.recordEstimate('order', 1, 1000);
            await costVarianceService.recordEstimate('order', 2, 2000);
            await costVarianceService.recordActualCost('order', 1, 900, 'total');
            await costVarianceService.recordActualCost('order', 2, 2200, 'total');

            const summary = await costVarianceService.getVarianceSummary('order');

            expect(summary.totalEstimated).toBe(3000);
            expect(summary.totalActual).toBe(3100);
            expect(summary.totalVariance).toBe(100);
            expect(summary.items.length).toBe(2);
        });

        test('should calculate total variance percentage', async () => {
            await costVarianceService.recordEstimate('cabinet', 1, 500);
            await costVarianceService.recordActualCost('cabinet', 1, 550, 'total');

            const summary = await costVarianceService.getVarianceSummary('cabinet');

            expect(summary.totalVariancePct).toBe(10); // 10% over
        });
    });
});
