
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database/bom_system.db');

const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Delete Validation Test...');

    try {
        // 1. Create a dummy instance
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Delete Me Test',
            params: { width: 500, height: 500, depth: 300, material_id: 1 }
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // Wait for parts insertion
        await new Promise(r => setTimeout(r, 1000));

        // 2. Verify parts exist
        await new Promise((resolve, reject) => {
            db.get('SELECT COUNT(*) as count FROM cabinet_parts WHERE instance_id = ?', [instanceId], (err, row) => {
                if (err) reject(err);
                console.log(`   - Initial Parts Count: ${row.count}`);
                if (row.count === 0) reject(new Error('Parts not created?'));
                resolve();
            });
        });

        // 3. Delete Instance
        await axios.delete(`${API_URL}/cabinets/instances/${instanceId}`);
        console.log(`✅ Deleted Instance ID: ${instanceId}`);

        // 4. Verify gone from cabinet_instances
        await new Promise((resolve, reject) => {
            db.get('SELECT * FROM cabinet_instances WHERE id = ?', [instanceId], (err, row) => {
                if (err) reject(err);
                if (!row) console.log('✅ PASS: Instance removed from DB');
                else { console.error('❌ FAIL: Instance still exists in DB'); reject(new Error('Fail')); }
                resolve();
            });
        });

        // 5. Verify gone from cabinet_parts
        await new Promise((resolve, reject) => {
            db.get('SELECT COUNT(*) as count FROM cabinet_parts WHERE instance_id = ?', [instanceId], (err, row) => {
                if (err) reject(err);
                if (row.count === 0) console.log('✅ PASS: Parts removed from DB');
                else { console.error(`❌ FAIL: ${row.count} parts still exist`); reject(new Error('Fail')); }
                resolve();
            });
        });

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
