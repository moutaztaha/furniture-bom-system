const PolyboardExtractor = require('../services/PolyboardExtractor');
const TemplateService = require('../services/TemplateService');
const { getDatabase } = require('../database/init');
const assert = require('assert');

async function testStaticEnforcement() {
    console.log('--- Starting Static Enforcement Verification ---');

    // 1. Test PolyboardExtractor (Mock Data)
    console.log('\n[1/2] Testing PolyboardExtractor...');
    const mockText = `
    Cabinet: TestStatic
    Dim: 600x720x560
    Parts:
    Side Left 720x560x18
    `;

    // Test with generateFormulas: false
    const extractedStatic = PolyboardExtractor.parseCabinetDetails(mockText, 'test.pdf', { generateFormulas: false });
    console.log('extractedStatic.is_static:', extractedStatic.is_static);
    assert.strictEqual(extractedStatic.is_static, true, 'is_static should be true when generateFormulas is false');

    // Test with generateFormulas: true
    const extractedDynamic = PolyboardExtractor.parseCabinetDetails(mockText, 'test.pdf', { generateFormulas: true });
    console.log('extractedDynamic.is_static:', extractedDynamic.is_static);
    assert.strictEqual(extractedDynamic.is_static, false, 'is_static should be false when generateFormulas is true');

    // 2. Test TemplateService (Database Persistence)
    console.log('\n[2/2] Testing TemplateService...');
    const db = await getDatabase();
    const templateName = 'Test Static Template ' + Date.now();

    // Simulate data from Extractor
    const mockPolyboardData = {
        parts: [{
            name: 'TestPart',
            quantity: 1,
            material: 'TestBoard',
            dimensions: {
                width: 100,
                length: 100,
                thickness: 18
            }
        }],
        is_static: true // Mimic what we just tested
    };

    try {
        const result = await TemplateService.createFromPolyboard(mockPolyboardData, templateName);
        console.log('Template created with ID:', result.id);

        // Fetch back from DB to verify
        const row = await new Promise((resolve, reject) => {
            db.get('SELECT params_schema FROM cabinet_templates WHERE id = ?', [result.id], (err, row) => {
                if (err) reject(err);
                resolve(row);
            });
        });

        let paramsSchema = row.params_schema;
        if (typeof paramsSchema === 'string') {
            try {
                paramsSchema = JSON.parse(paramsSchema);
            } catch (e) {
                console.error('Failed to parse params_schema string:', row.params_schema);
                throw e;
            }
        }

        console.log('Persisted params_schema:', paramsSchema);
        assert.strictEqual(paramsSchema.is_static, true, 'is_static should be true in DB params_schema');

        console.log('\n✅ Verification Successful! Static flag is correctly propagated and stored.');
    } catch (err) {
        console.error('❌ TemplateService Test Failed:', err);
        process.exit(1);
    }
}

testStaticEnforcement().catch(err => {
    console.error('Global Error:', err);
    process.exit(1);
});
