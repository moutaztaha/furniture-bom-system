
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database/bom_system.db');

const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Edge Banding Toggle Verification Test...');

    try {
        // 1. Create a dummy instance
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Toggle Test Instance',
            params: { width: 800, height: 800, depth: 500 }
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // wait for parts
        await new Promise(r => setTimeout(r, 1000));

        // 2. Ensure 1mm edge tape exists
        let edgeMatId = '';
        await new Promise((resolve, reject) => {
            db.get("SELECT id FROM edge_banding_materials WHERE thickness_mm = 1", (err, row) => {
                if (row) {
                    edgeMatId = row.id;
                    resolve();
                } else {
                    db.run("INSERT INTO edge_banding_materials (name, thickness_mm) VALUES ('1mm Toggle Tape', 1)", function (err) {
                        edgeMatId = this.lastID;
                        resolve();
                    });
                }
            });
        });

        // 3. Set up part with 1mm Left+Right
        await new Promise((resolve, reject) => {
            db.all('SELECT id FROM cabinet_parts WHERE instance_id = ?', [instanceId], (err, parts) => {
                if (err) return reject(err);
                const p1 = parts[0].id; // Just use first part
                db.run(
                    "UPDATE cabinet_parts SET width_mm = 100, height_mm = 100, edge_left=1, edge_right=1, edge_top=0, edge_bottom=0, edge_banding_material_id=? WHERE id = ?",
                    [edgeMatId, p1],
                    (err) => resolve()
                );
            });
        });
        console.log('✅ Updated part: 100x100 with 1mm L/R Edge Banding');


        // 4. Test Case A: use_net_size = TRUE (Expect 98mm)
        console.log('\n🔹 Scenario A: use_net_size = TRUE');
        const nestResA = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: 2440,
            sheet_height_mm: 1220,
            use_net_size: true
        });

        let passedA = false;
        nestResA.data.result.sheets.forEach(sheet => {
            sheet.placements.forEach(p => {
                const w = Math.min(p.width, p.height); // Normalize
                console.log(`   Result Part Width: ${w}`);
                if (w === 98) passedA = true;
            });
        });

        if (passedA) console.log('✅ PASS: Deduction Applied');
        else console.error('❌ FAIL: Deduction NOT Applied but should be');


        // 5. Test Case B: use_net_size = FALSE (Expect 100mm)
        console.log('\n🔹 Scenario B: use_net_size = FALSE');
        const nestResB = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: 2440,
            sheet_height_mm: 1220,
            use_net_size: false
        });

        let passedB = false;
        nestResB.data.result.sheets.forEach(sheet => {
            sheet.placements.forEach(p => {
                const w = Math.min(p.width, p.height); // Normalize
                console.log(`   Result Part Width: ${w}`);
                if (w === 100) passedB = true;
            });
        });

        if (passedB) console.log('✅ PASS: Deduction NOT Applied (Correct)');
        else console.error('❌ FAIL: Deduction Applied but should NOT be');

        if (passedA && passedB) console.log('\n🎉 ALL TESTS PASSED: Toggle works correctly!');

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
