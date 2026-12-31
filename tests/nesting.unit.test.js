/**
 * Nesting Algorithms Unit Tests
 * Tests nesting through the processJob API
 */

const nestingWorker = require('../services/nestingWorker');

describe('Nesting Worker', () => {
    // Sample parts for testing - note: API uses 'qty' not 'quantity'
    const sampleParts = [
        { id: 1, width: 400, height: 300, qty: 2, name: 'Part A', material_id: 1 },
        { id: 2, width: 600, height: 400, qty: 1, name: 'Part B', material_id: 1 },
    ];

    const baseJob = {
        cabinetInstanceId: 'test',
        parts: sampleParts,
        sheet_width_mm: 2440,
        sheet_height_mm: 1220,
        kerf_mm: 3
    };

    describe('processJob basic functionality', () => {
        test('should return result object with guillotine', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'guillotine'
            });

            expect(result).toBeDefined();
            expect(result).toHaveProperty('sheets');
            expect(result).toHaveProperty('stats');
            expect(result).toHaveProperty('svg');
        });

        test('should return result object with maxrects', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'maxrects'
            });

            expect(result).toBeDefined();
            expect(result).toHaveProperty('sheets');
        });

        test('should return result object with skyline', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'skyline'
            });

            expect(result).toBeDefined();
            expect(result).toHaveProperty('sheets');
        });

        test('should return result object with ffd', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'ffd'
            });

            expect(result).toBeDefined();
            expect(result).toHaveProperty('sheets');
        });

        test('should return result object with genetic', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'genetic'
            });

            expect(result).toBeDefined();
            expect(result).toHaveProperty('sheets');
        });
    });

    describe('processJob stats', () => {
        test('should have waste percentage in stats', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'guillotine'
            });

            expect(result.stats).toHaveProperty('waste_pct');
            expect(typeof result.stats.waste_pct).toBe('number');
        });

        test('should have total sheets in stats', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'guillotine'
            });

            expect(result.stats).toHaveProperty('total_sheets');
            expect(typeof result.stats.total_sheets).toBe('number');
        });

        test('should have area calculations in stats', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'guillotine'
            });

            expect(result.stats).toHaveProperty('total_area_m2');
            expect(result.stats).toHaveProperty('used_area_m2');
        });
    });

    describe('processJob sheets structure', () => {
        test('sheets should be an array', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'guillotine'
            });

            expect(Array.isArray(result.sheets)).toBe(true);
        });

        test('sheets should have placements property', async () => {
            const result = await nestingWorker.processJob({
                ...baseJob,
                algorithm: 'guillotine'
            });

            if (result.sheets.length > 0) {
                expect(result.sheets[0]).toHaveProperty('placements');
            }
        });
    });

    describe('compareAllAlgorithms', () => {
        test('should return comparison object', async () => {
            const results = await nestingWorker.compareAllAlgorithms(baseJob);

            expect(results).toBeDefined();
            expect(results).toHaveProperty('comparison');
            expect(results).toHaveProperty('recommended');
        });

        test('should have guillotine in comparison', async () => {
            const results = await nestingWorker.compareAllAlgorithms(baseJob);

            expect(results.comparison).toHaveProperty('guillotine');
        });

        test('should have maxrects in comparison', async () => {
            const results = await nestingWorker.compareAllAlgorithms(baseJob);

            expect(results.comparison).toHaveProperty('maxrects');
        });
    });
});
