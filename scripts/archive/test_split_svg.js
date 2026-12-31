
const axios = require('axios');
const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Split SVG Verification Test...');

    try {
        // 1. Create a dummy instance with enough parts to likely force 2 sheets (or just use different materials)
        // We already have instance 25 from previous test with known parts.
        // Or just create a new one to be clean.
        // Let's create one with DIFFERENT materials to strictly force multiple sheets.

        // First, ensure we have 2 materials.
        // Assuming ID 1 and maybe ID 2 exists? Or we create a part with non-existent mat ID and it defaults to 1?
        // Let's stick to simple "enough parts" strategy - huge parts.

        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Split SVG Test',
            params: { width: 1200, height: 2400, depth: 600, door_count: 5 } // Big cabinet
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // Wait for parts
        await new Promise(r => setTimeout(r, 1000));

        // 2. Submit Nesting
        const nestRes = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: 2440,
            sheet_height_mm: 1220,
            algorithm: 'guillotine'
        });

        const result = nestRes.data.result;

        // 3. Check for 'sheets' array with 'svg' property
        if (result.sheets && result.sheets.length > 0) {
            console.log(`✅ Found ${result.sheets.length} sheets`);

            let allHaveSVG = true;
            result.sheets.forEach((s, idx) => {
                if (s.svg && s.svg.startsWith('<svg')) {
                    console.log(`   - Sheet ${idx + 1}: Has SVG (${s.svg.length} chars)`);
                } else {
                    console.error(`   - Sheet ${idx + 1}: MISSING or INVALID SVG`);
                    allHaveSVG = false;
                }
            });

            if (allHaveSVG) console.log('✅ PASS: All sheets have individual SVGs');
            else console.error('❌ FAIL: Some sheets missing SVGs');

        } else {
            console.warn('⚠️ No sheets generated?');
        }

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
