const PolyboardExtractor = require('../services/PolyboardExtractor');
const path = require('path');

const pdfPath = 'F:\\AI\\BOM - Copy (4)\\polyboard\\technical drawing.pdf';

async function testExtraction() {
    try {
        console.log(`Extracting from: ${pdfPath}`);
        const text = await PolyboardExtractor.extractText(pdfPath);
        console.log('Text extraction complete. Parsing details...');

        const templateData = PolyboardExtractor.parseCabinetDetails(text, path.basename(pdfPath), { generateFormulas: true });

        if (templateData.parts.length > 0) {
            // Re-infer using the service logic
            const props = PolyboardExtractor.inferCabinetProperties(templateData.parts);
            // Detect zones explicitly to show in test
            const zones = PolyboardExtractor.detectZones(templateData.parts, props);
            console.log('Inferred Zones:', JSON.stringify(zones, null, 2));

            console.log('\n--- Extracted Data ---');
            templateData.parts.forEach(p => {
                if (p.name.includes('Drawer')) {
                    console.log(`\nPart: ${p.name}`);
                    console.log(`  Dims: ${p.dimensions.length} x ${p.dimensions.width}`);
                    console.log(`  Formulas: L='${p.formulas?.length || 'static'}', W='${p.formulas?.width || 'static'}'`);
                }
            });
        } // Close if
    } catch (err) {
        console.error('Test Failed:', err);
    }
}

testExtraction();
