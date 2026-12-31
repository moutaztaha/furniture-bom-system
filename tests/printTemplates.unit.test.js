/**
 * Print Templates Service Unit Tests
 * Tests template configuration structure (mocks PDF generation)
 */

// Mock jsPDF to avoid autotable plugin issues in test environment
jest.mock('jspdf', () => {
    return {
        jsPDF: jest.fn().mockImplementation(() => ({
            internal: {
                pageSize: {
                    getWidth: () => 210,
                    getHeight: () => 297
                },
                getNumberOfPages: () => 1
            },
            setFontSize: jest.fn(),
            setTextColor: jest.fn(),
            setFont: jest.fn(),
            text: jest.fn(),
            setPage: jest.fn(),
            save: jest.fn(),
            output: jest.fn().mockReturnValue(new ArrayBuffer(100)),
            autoTable: jest.fn(),
            lastAutoTable: { finalY: 100 }
        }))
    };
});

const {
    DEFAULT_TEMPLATE,
    PRESET_TEMPLATES,
    generateBOMPDF
} = require('../services/bomPrintTemplates');

describe('BOM Print Templates', () => {
    const sampleBOM = {
        id: 1,
        name: 'Test Cabinet BOM',
        version: 2,
        description: 'Sample BOM for testing',
        total_cost: 1500.00
    };

    const sampleItems = [
        {
            id: 1,
            part_number: 'P001',
            name: 'Side Panel',
            quantity: 2,
            unit: 'pcs',
            cost_per_unit: 45.00
        },
        {
            id: 2,
            part_number: 'P002',
            name: 'Back Panel',
            quantity: 1,
            unit: 'pcs',
            cost_per_unit: 35.00
        }
    ];

    describe('DEFAULT_TEMPLATE structure', () => {
        test('should have name property', () => {
            expect(DEFAULT_TEMPLATE.name).toBeDefined();
            expect(typeof DEFAULT_TEMPLATE.name).toBe('string');
        });

        test('should have pageSize property', () => {
            expect(DEFAULT_TEMPLATE.pageSize).toBeDefined();
            expect(['a4', 'letter', 'legal']).toContain(DEFAULT_TEMPLATE.pageSize);
        });

        test('should have orientation property', () => {
            expect(DEFAULT_TEMPLATE.orientation).toBeDefined();
            expect(['portrait', 'landscape']).toContain(DEFAULT_TEMPLATE.orientation);
        });

        test('should have margins object', () => {
            expect(DEFAULT_TEMPLATE.margins).toBeDefined();
            expect(DEFAULT_TEMPLATE.margins.top).toBeDefined();
            expect(DEFAULT_TEMPLATE.margins.right).toBeDefined();
            expect(DEFAULT_TEMPLATE.margins.bottom).toBeDefined();
            expect(DEFAULT_TEMPLATE.margins.left).toBeDefined();
        });

        test('should have header configuration', () => {
            expect(DEFAULT_TEMPLATE.header).toBeDefined();
            expect(DEFAULT_TEMPLATE.header.show).toBeDefined();
            expect(DEFAULT_TEMPLATE.header.companyName).toBeDefined();
        });

        test('should have table configuration', () => {
            expect(DEFAULT_TEMPLATE.table).toBeDefined();
            expect(DEFAULT_TEMPLATE.table.theme).toBeDefined();
            expect(Array.isArray(DEFAULT_TEMPLATE.table.columns)).toBe(true);
            expect(DEFAULT_TEMPLATE.table.columns.length).toBeGreaterThan(0);
        });

        test('should have footer configuration', () => {
            expect(DEFAULT_TEMPLATE.footer).toBeDefined();
            expect(DEFAULT_TEMPLATE.footer.show).toBeDefined();
            expect(DEFAULT_TEMPLATE.footer.showPageNumbers).toBeDefined();
        });

        test('should have styles object', () => {
            expect(DEFAULT_TEMPLATE.styles).toBeDefined();
            expect(DEFAULT_TEMPLATE.styles.primaryColor).toBeDefined();
        });
    });

    describe('PRESET_TEMPLATES', () => {
        test('should have standard preset', () => {
            expect(PRESET_TEMPLATES.standard).toBeDefined();
            expect(PRESET_TEMPLATES.standard.name).toBe('Standard');
        });

        test('should have minimal preset', () => {
            expect(PRESET_TEMPLATES.minimal).toBeDefined();
            expect(PRESET_TEMPLATES.minimal.name).toBe('Minimal');
        });

        test('should have detailed preset', () => {
            expect(PRESET_TEMPLATES.detailed).toBeDefined();
            expect(PRESET_TEMPLATES.detailed.name).toBe('Detailed');
        });

        test('should have production preset', () => {
            expect(PRESET_TEMPLATES.production).toBeDefined();
            expect(PRESET_TEMPLATES.production.name).toBe('Production');
        });

        test('minimal should have fewer columns than detailed', () => {
            expect(PRESET_TEMPLATES.minimal.table.columns.length)
                .toBeLessThan(PRESET_TEMPLATES.detailed.table.columns.length);
        });

        test('detailed should use landscape orientation', () => {
            expect(PRESET_TEMPLATES.detailed.orientation).toBe('landscape');
        });

        test('production should have different header color than standard', () => {
            expect(PRESET_TEMPLATES.production.table.headerColor)
                .not.toEqual(PRESET_TEMPLATES.standard.table.headerColor);
        });

        test('all presets should have required structure', () => {
            Object.values(PRESET_TEMPLATES).forEach(preset => {
                expect(preset.name).toBeDefined();
                expect(preset.pageSize).toBeDefined();
                expect(preset.orientation).toBeDefined();
                expect(preset.table).toBeDefined();
                expect(preset.table.columns).toBeDefined();
            });
        });
    });

    describe('generateBOMPDF', () => {
        test('should generate a PDF document object', () => {
            const doc = generateBOMPDF(sampleBOM, sampleItems);

            expect(doc).toBeDefined();
            expect(typeof doc.save).toBe('function');
            expect(typeof doc.output).toBe('function');
        });

        test('should handle empty items array', () => {
            const doc = generateBOMPDF(sampleBOM, []);
            expect(doc).toBeDefined();
        });

        test('should accept custom template config', () => {
            const customTemplate = {
                ...DEFAULT_TEMPLATE,
                header: {
                    ...DEFAULT_TEMPLATE.header,
                    companyName: 'Custom Company'
                }
            };

            const doc = generateBOMPDF(sampleBOM, sampleItems, customTemplate);
            expect(doc).toBeDefined();
        });

        test('should work with each preset template', () => {
            Object.keys(PRESET_TEMPLATES).forEach(presetKey => {
                const doc = generateBOMPDF(sampleBOM, sampleItems, PRESET_TEMPLATES[presetKey]);
                expect(doc).toBeDefined();
            });
        });

        test('should produce output from mocked PDF', () => {
            const doc = generateBOMPDF(sampleBOM, sampleItems);
            const output = doc.output('arraybuffer');

            expect(output).toBeDefined();
        });
    });
});
