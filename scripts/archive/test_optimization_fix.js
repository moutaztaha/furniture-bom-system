
const axios = require('axios');
const sqlite3 = require('sqlite3').verbose();

const API_URL = 'http://localhost:3003/api';
// Using the correct DB path
const db = new sqlite3.Database('./database/bom_system.db');

async function testFix() {
    try {
        // 1. Create new instance to trigger fresh explosion with fixed logic
        console.log('Creating new instance...');
        const createRes = await axios.post(`${API_URL}/cabinets/instances`, {
            template_id: 4, // Kara Vanity (ID 4 from previous query)
            name: 'Verification Instance ' + Date.now(),
            params: {
                width_mm: 800,
                height_mm: 800,
                depth_mm: 500,
                thickness_mm: 18
            }
        });
        const instanceId = createRes.data.id;
        console.log(`Created instance ID: ${instanceId}`);

        // Wait a small amount for logic to settle (async DB inserts in backend)
        await new Promise(r => setTimeout(r, 1000));

        // Check parts
        db.all("SELECT * FROM cabinet_parts WHERE instance_id = ?", [instanceId], (err, parts) => {
            console.log(`Parts found in DB: ${parts ? parts.length : 0}`);
            if (parts) console.log(parts.map(p => `${p.part_type}: ${p.width_mm}x${p.height_mm}`).join('\n'));
        });

        await new Promise(r => setTimeout(r, 1000));

        // 2. Submit Nesting
        console.log('Submitting nesting job...');
        const res = await axios.post(`${API_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width_mm: 2440,
            sheet_height_mm: 1220,
            algorithm: 'guillotine'
        });

        console.log('Nesting result:', res.data.result ? 'SUCCESS' : 'FAILURE');
        if (res.data.result) {
            console.log('Sheets:', res.data.result.stats?.total_sheets);
            console.log('Waste:', res.data.result.stats?.waste_pct + '%');
            console.log('Parts Placed:', res.data.result.placements?.length);
        }

    } catch (error) {
        console.error('API Error:', error.response ? error.response.data : error.message);
    }
}

testFix();
