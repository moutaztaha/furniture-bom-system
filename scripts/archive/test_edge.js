
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database/bom_system.db');

const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Edge Banding Deduction Verification Test...');

    try {
        // 1. Create a dummy instance
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Edge Test Instance',
            params: { width: 800, height: 800, depth: 500 }
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // wait for parts
        await new Promise(r => setTimeout(r, 1000));

        // 2. Prepare database environment
        // Ensure we have an edge banding material with known thickness
        // Check if one exists, if not create

        let edgeMatId = '';

        await new Promise((resolve, reject) => {
            db.get("SELECT id FROM edge_banding_materials WHERE thickness_mm = 1", (err, row) => {
                if (row) {
                    edgeMatId = row.id;
                    resolve();
                } else {
                    db.run("INSERT INTO edge_banding_materials (name, thickness_mm) VALUES ('1mm Test Tape', 1)", function (err) {
                        edgeMatId = this.lastID;
                        resolve();
                    });
                }
            });
        });
        console.log(`✅ Using Edge Banding Material ID: ${edgeMatId} (1mm)`);

        // 3. Update parts
        // Part 1: No Edge Banding -> 100x100 -> Expected Nest: 100x100
        // Part 2: Left+Right Edge (1mm) -> 100x100 -> Expected Nest: 98x100
        // Part 3: Top Edge (1mm) -> 100x100 -> Expected Nest: 100x99

        await new Promise((resolve, reject) => {
            db.all('SELECT id FROM cabinet_parts WHERE instance_id = ?', [instanceId], (err, parts) => {
                if (err) return reject(err);
                if (parts.length < 3) return reject('Not enough parts generated');

                const p1 = parts[0].id;
                const p2 = parts[1].id;
                const p3 = parts[2].id;

                db.serialize(() => {
                    // P1: None
                    db.run("UPDATE cabinet_parts SET width_mm = 100, height_mm = 100, edge_left=0, edge_right=0, edge_top=0, edge_bottom=0, edge_banding_material_id=NULL WHERE id = ?", [p1]);

                    // P2: Left+Right (1mm each)
                    db.run("UPDATE cabinet_parts SET width_mm = 100, height_mm = 100, edge_left=1, edge_right=1, edge_top=0, edge_bottom=0, edge_banding_material_id=? WHERE id = ?", [edgeMatId, p2]);

                    // P3: Top ONLY (1mm)
                    db.run("UPDATE cabinet_parts SET width_mm = 100, height_mm = 100, edge_left=0, edge_right=0, edge_top=1, edge_bottom=0, edge_banding_material_id=? WHERE id = ?", [edgeMatId, p3]);

                    resolve();
                });
            });
        });
        console.log('✅ Updated parts with test dimensions and edge banding');

        // 4. Submit Nesting
        const nestRes = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: 2440,
            sheet_height_mm: 1220
        });

        const result = nestRes.data.result;
        console.log('✅ Nesting Submitted');

        // 5. Verify Results
        let p1Pass = false, p2Pass = false, p3Pass = false;

        // We iterate placements. Since all started as 100x100 (partially), identifying them might be tricky by size alone if they overlap.
        // P1: 100x100
        // P2: 98x100 (or 100x98 if rotated)
        // P3: 100x99 (or 99x100 if rotated)

        result.sheets.forEach(sheet => {
            sheet.placements.forEach(p => {
                // Normalized logic (min, max) to ignore rotation for dimension check
                const minDim = Math.min(p.width, p.height);
                const maxDim = Math.max(p.width, p.height);

                console.log(`  - Found Part: ${p.width}x${p.height} (Norm: ${minDim}x${maxDim})`);

                if (minDim === 100 && maxDim === 100) p1Pass = true;
                if (minDim === 98 && maxDim === 100) p2Pass = true;
                if (minDim === 99 && maxDim === 100) p3Pass = true;
            });
        });

        if (p1Pass && p2Pass && p3Pass) {
            console.log('✅ PASS: All edge banding deductions verified correctly');
        } else {
            console.error('❌ FAIL: Deductions checks failed');
            if (!p1Pass) console.error('   - Failed to find 100x100 (No Banding)');
            if (!p2Pass) console.error('   - Failed to find 98x100 (L+R Banding)');
            if (!p3Pass) console.error('   - Failed to find 99x100 (Top Banding)');
        }

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
