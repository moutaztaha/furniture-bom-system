
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database/bom_system.db');

const API_URL = 'http://localhost:3003/api';

async function runTest() {
    console.log('🧪 Starting Grain & Material Verification Test...');

    try {
        // 1. Create a dummy instance to play with (using existing template ID 4 - Kara Vanity)
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4,
            name: 'Grain Test Instance',
            params: { width: 800, height: 800, depth: 500 }
        });
        const instanceId = createRes.data.id;
        console.log(`✅ Created Instance ID: ${instanceId}`);

        // 2. Poll for parts to be ready (it's async in backend)
        await new Promise(r => setTimeout(r, 1000));

        // 3. Manually update parts in DB to set specific materials and grain
        // We want:
        // - Part A: Material 1, Grain 'vertical' -> Should NOT rotate (assuming logic)
        // - Part B: Material 1, Grain 'horizontal' -> MUST rotate
        // - Part C: Material 2 -> Separate Sheet

        await new Promise((resolve, reject) => {
            db.all('SELECT id FROM cabinet_parts WHERE instance_id = ?', [instanceId], (err, parts) => {
                if (err) return reject(err);
                if (parts.length < 3) return reject('Not enough parts generated');

                const p1 = parts[0].id;
                const p2 = parts[1].id;
                const p3 = parts[2].id;

                db.serialize(() => {
                    // Material 1 (ID 'mat-A'), Vertical
                    db.run("UPDATE cabinet_parts SET material_id = 'mat-A', grain_direction = 'vertical', width_mm = 500, height_mm = 800 WHERE id = ?", [p1]);

                    // Material 1 (ID 'mat-A'), Horizontal
                    db.run("UPDATE cabinet_parts SET material_id = 'mat-A', grain_direction = 'horizontal', width_mm = 500, height_mm = 800 WHERE id = ?", [p2]);

                    // Material 2 (ID 'mat-B')
                    db.run("UPDATE cabinet_parts SET material_id = 'mat-B', width_mm = 500, height_mm = 800 WHERE id = ?", [p3]);

                    resolve();
                });
            });
        });
        console.log('✅ Updated parts with test data (Materials & Grain)');

        // 4. Submit Nesting Job
        const nestRes = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: 2440,
            sheet_height_mm: 1220
        });
        const jobId = nestRes.data.job_id;
        console.log(`✅ Submitted Nesting Job ID: ${jobId}`);

        // 5. Wait for result
        await new Promise(r => setTimeout(r, 1000));

        // 6. Check Result
        // We can fetch from DB or just check the response from submit if it returned the result (it does in current code)
        const result = nestRes.data.result;

        console.log('\n📊 Nesting Results:');
        console.log(`Total Sheets: ${result.sheets.length}`);

        // DEBUG: Log all sheets
        result.sheets.forEach((s, i) => {
            console.log(`Sheet ${i}: Material ID = '${s.material_id}'`);
        });

        // Verification Logic
        const sheetsMatA = result.sheets.filter(s => s.material_id === 'mat-A');
        const sheetsMatB = result.sheets.filter(s => s.material_id === 'mat-B');

        console.log(`Sheets for Mat-A: ${sheetsMatA.length}`);
        console.log(`Sheets for Mat-B: ${sheetsMatB.length}`);

        if (sheetsMatA.length > 0 && sheetsMatB.length > 0) {
            console.log('✅ PASS: Materials separated into different sheets');
        } else {
            console.error('❌ FAIL: Material separation failed');
        }

        // Check Rotation for Mat-A parts
        // Part 1 (Vertical, 500x800) -> Should remain 500x800 (w=500, h=800) or check 'rotated' flag
        // Part 2 (Horizontal, 500x800) -> Should become 800x500 (w=800, h=500) OR check 'rotated' flag = true

        let p1Found = false;
        let p2Found = false;

        sheetsMatA.forEach(sheet => {
            sheet.placements.forEach(p => {
                console.log(`  - Part on Mat-A: ${p.width}x${p.height} (Rotated: ${p.rotated}) Grain: ${p.grain}`);

                if (p.grain === 'vertical') {
                    if (!p.rotated) {
                        console.log('    ✅ Vertical part NOT rotated (Correct)');
                        p1Found = true;
                    } else {
                        console.error('    ❌ Vertical part WAS rotated (Incorrect)');
                    }
                }
                if (p.grain === 'horizontal') {
                    if (p.rotated) {
                        console.log('    ✅ Horizontal part WAS rotated (Correct)');
                        p2Found = true;
                    } else {
                        console.error('    ❌ Horizontal part NOT rotated (Incorrect)');
                    }
                }
            });
        });

        if (p1Found && p2Found) {
            console.log('✅ PASS: Grain direction constraints respected');
        } else {
            console.error('❌ FAIL: Grain direction constraints check failed');
        }

    } catch (error) {
        console.error('❌ Test Failed:', error.message);
        if (error.response) console.error('Data:', error.response.data);
    }
}

runTest();
