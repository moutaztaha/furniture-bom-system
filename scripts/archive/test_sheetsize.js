
const axios = require('axios');

const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Sheet Size Verification Test...');

    try {
        // 1. Create a dummy instance
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Sheet Size Test',
            params: { width: 500, height: 500, depth: 300 }
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // Wait for parts
        await new Promise(r => setTimeout(r, 1000));

        // 2. Submit Nesting with Custom Sheet Size (e.g., 3000 x 1500)
        // We send payload with BOTH keys just to be safe, but focus on _mm which we fixed.
        // Or we rely on the fix to handle whatever.
        // Let's test the ROUTE fix by sending the legacy keys (which the frontend WAS sending)
        // If the legacy keys work now, the backend fix is good.
        // But we also updated frontend.
        // Let's just verify that passing `sheet_width_mm` works.

        const customWidth = 3000;
        const customHeight = 1500;

        console.log(`\n🔹 Testing with Sheet Size: ${customWidth}x${customHeight}`);

        const nestRes = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: customWidth,
            sheet_height_mm: customHeight,
            algorithm: 'guillotine'
        });

        // Check the result - does the sheet object in result reflect these dimensions?
        // The nesting result usually contains 'sheetWidth' and 'sheetHeight' or we can infer from the bounds?
        // Let's check `result.sheets[0].width`

        const result = nestRes.data.result;
        if (result.sheets.length > 0) {
            const s = result.sheets[0];
            console.log(`   Result Sheet: ${s.width} x ${s.height}`);

            if (s.width === customWidth && s.height === customHeight) {
                console.log('✅ PASS: Sheet dimensions matched input');
            } else {
                console.error(`❌ FAIL: Expected ${customWidth}x${customHeight}, got ${s.width}x${s.height}`);
            }
        } else {
            console.warn('⚠️ No sheets generated (might be empty part list?)');
        }

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
