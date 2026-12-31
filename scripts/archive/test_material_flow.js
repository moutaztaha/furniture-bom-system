
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database/bom_system.db');

const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Material ID Flow Verification Test...');

    try {
        // 1. Create a dummy instance explicitly passing material_id = 1
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Material Flow Test',
            params: { width: 500, height: 500, depth: 300, material_id: 1 }
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // Wait for parts insertion
        await new Promise(r => setTimeout(r, 1000));

        // 2. Check DB to see if parts have material_id = 1
        db.all('SELECT id, part_type, material_id FROM cabinet_parts WHERE instance_id = ?', [instanceId], (err, rows) => {
            if (err) {
                console.error('❌ DB Query Failed', err);
                return;
            }

            if (rows.length === 0) {
                console.error('❌ No parts found!');
                return;
            }

            let allGood = true;
            rows.forEach(r => {
                console.log(`   - Part: ${r.part_type}, Mat ID: ${r.material_id}`);
                if (r.material_id !== 1) allGood = false;
            });

            if (allGood) {
                console.log('✅ PASS: All parts have correct material_id=1');
            } else {
                console.error('❌ FAIL: Some parts have incorrect/null material_id');
            }
        });

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
