// @ts-check
const { test, expect, request } = require('@playwright/test');

/**
 * API Tests - Direct API endpoint testing
 */

const API_BASE = 'http://localhost:3003/api';

test.describe('API Health', () => {
    test('should return health status', async ({ request }) => {
        const response = await request.get(`${API_BASE}/health`);
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(data).toHaveProperty('status');
    });
});

test.describe('Materials API', () => {
    test('should list materials', async ({ request }) => {
        const response = await request.get(`${API_BASE}/materials`);
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(Array.isArray(data)).toBeTruthy();
    });

    test('should create and delete material', async ({ request }) => {
        // Create
        const createResponse = await request.post(`${API_BASE}/materials`, {
            data: {
                name: `API Test Material ${Date.now()}`,
                price: 50,
                unit: 'pcs'
            }
        });
        expect(createResponse.ok()).toBeTruthy();

        const created = await createResponse.json();
        expect(created).toHaveProperty('id');

        // Delete
        const deleteResponse = await request.delete(`${API_BASE}/materials/${created.id}`);
        expect(deleteResponse.ok()).toBeTruthy();
    });
});

test.describe('BOMs API', () => {
    test('should list BOMs', async ({ request }) => {
        const response = await request.get(`${API_BASE}/boms`);
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(Array.isArray(data)).toBeTruthy();
    });
});

test.describe('Nesting API', () => {
    test('should run nesting optimization', async ({ request }) => {
        const response = await request.post(`${API_BASE}/cabinets/nesting`, {
            data: {
                sheet_width_mm: 2440,
                sheet_height_mm: 1220,
                kerf_mm: 3,
                algorithm: 'guillotine',
                parts: [
                    { id: '1', width: 600, height: 400, qty: 2 },
                    { id: '2', width: 300, height: 200, qty: 4 }
                ]
            }
        });
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(data).toHaveProperty('sheets');
        expect(data).toHaveProperty('stats');
        expect(data.stats).toHaveProperty('waste_pct');
    });

    test('should compare all algorithms', async ({ request }) => {
        const response = await request.post(`${API_BASE}/cabinets/nesting/compare`, {
            data: {
                sheet_width_mm: 2440,
                sheet_height_mm: 1220,
                parts: [
                    { id: '1', width: 500, height: 300, qty: 3 }
                ]
            }
        });
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(data).toHaveProperty('comparison');
        expect(data).toHaveProperty('recommended');
    });
});

test.describe('CNC API', () => {
    test('should calculate hardware placements', async ({ request }) => {
        const response = await request.post(`${API_BASE}/cnc/hardware/calculate`, {
            data: {
                width: 600,
                height: 720,
                depth: 560,
                doors: [{ width: 597, height: 716, side: 'left' }],
                drawers: [],
                shelves: 2
            }
        });
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(data).toHaveProperty('hinges');
        expect(data).toHaveProperty('shelfPins');
        expect(data).toHaveProperty('summary');
    });

    test('should optimize cut sequence', async ({ request }) => {
        const response = await request.post(`${API_BASE}/cnc/cuts/optimize`, {
            data: {
                placements: [
                    { x: 0, y: 0, width: 600, height: 400, name: 'Part 1' },
                    { x: 610, y: 0, width: 300, height: 200, name: 'Part 2' }
                ],
                sheetDimensions: { width: 2440, height: 1220 }
            }
        });
        expect(response.ok()).toBeTruthy();

        const data = await response.json();
        expect(data).toHaveProperty('sequence');
        expect(data).toHaveProperty('metrics');
    });
});
