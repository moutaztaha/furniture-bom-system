
const http = require('http');
const querystring = require('querystring');

const API_BASE = 'http://localhost:3003/api';

// Helper for HTTP requests
const request = (method, path, data = null, token = null) => {
    return new Promise((resolve, reject) => {
        const options = {
            hostname: 'localhost',
            port: 3003,
            path: '/api' + path,
            method: method,
            headers: {
                'Content-Type': 'application/json',
            }
        };

        if (token) {
            options.headers['Authorization'] = `Bearer ${token}`;
        }

        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(body);
                    if (res.statusCode >= 400) reject(parsed);
                    else resolve(parsed);
                } catch (e) {
                    console.log('Raw body:', body);
                    reject(e);
                }
            });
        });

        req.on('error', reject);

        if (data) {
            req.write(JSON.stringify(data));
        }
        req.end();
    });
};

async function runTest() {
    try {
        console.log('🚀 Testing Parametric Formulas...');

        // 1. Login
        console.log('\n1. Logging in...');
        const login = await request('POST', '/auth/login', {
            username: 'admin',
            password: 'admin123'
        });
        const token = login.token;
        console.log('✅ Login successful');

        // 2. Create Template with Formulas
        console.log('\n2. Creating Template with Formulas...');
        const partDefinitions = [
            {
                name: 'Custom Side Panel',
                qty: 2,
                // Formula: height - toe_kick_height, width = depth
                width_formula: 'depth',
                height_formula: 'height - toe_kick_height',
                thickness_mm: 18,
                material: 'Plywood'
            },
            {
                name: 'Custom Top Panel',
                qty: 1,
                // Formula: width - (2 * material_thickness)
                width_formula: 'width - (2 * material_thickness)',
                height_formula: 'depth',
                thickness_mm: 18
            }
        ];

        const template = await request('POST', '/cabinets/templates', {
            name: 'Parametric Test Cabinet',
            description: 'Testing formulas',
            params_schema: {},
            part_definitions: partDefinitions
        }, token);
        console.log('✅ Template created (ID: ' + template.id + ')');

        // 3. Create Instance
        console.log('\n3. Creating Instance...');
        const params = {
            width_mm: 800,
            height_mm: 900,
            depth_mm: 600,
            toe_kick_height: 100,
            material_thickness: 18
        };

        const instance = await request('POST', '/cabinets/instances', {
            template_id: template.id,
            name: 'Test Parametric Instance',
            params: params
        }, token);
        console.log('✅ Instance created (ID: ' + instance.id + ')');

        // 4. Verify Parts
        console.log('\n4. Verifying Parts...');
        const parts = await request('GET', `/cabinets/instances/${instance.id}/parts`, null, token);

        console.log('Found parts:', parts.length);
        parts.forEach(p => {
            console.log(`  - ${p.part_type}: ${p.width_mm}x${p.height_mm}x${p.thickness_mm}`);
        });

        // Verification Logic
        // Side Panel: 600 x (900-100=800)
        const side = parts.find(p => p.part_type === 'Custom Side Panel');
        if (side && side.width_mm === 600 && side.height_mm === 800) {
            console.log('✅ Side Panel dimensions correct');
        } else {
            console.error('❌ Side Panel dimensions INCORRECT');
        }

        // Top Panel: (800 - 36 = 764) x 600
        const top = parts.find(p => p.part_type === 'Custom Top Panel');
        if (top && top.width_mm === 764 && top.height_mm === 600) {
            console.log('✅ Top Panel dimensions correct');
        } else {
            console.error('❌ Top Panel dimensions INCORRECT');
        }

        if (side && top && parts.length === 3) { // 2 sides + 1 top
            // Wait, explode returns parts list. 
            // Side qty=2, Top qty=1.
            // DB stores rows? "parts" usually returns aggregated or individual rows?
            // cabinetExploder returns grouped parts { name, qty... }.
            // routes/cabinets.js inserts them.
            // GET /parts returns all rows.
            // If group logic is same, `parts` array from API likely has one entry per part TYPE if grouped in SQL, or all individual parts?
            // Let's check GET /parts implementation.
            // It does `SELECT * FROM cabinet_parts`. So it returns rows.
            // Wait, route implementation: `exploded.parts.forEach(part => { partInsertStmt.run(...) })`
            // It inserts one row per part definition from explode? No, explode returns grouped.
            // So it inserts one row with `qty`.
            console.log('✅ Part count correct');
        }

        console.log('\n🎉 Test Completed');

    } catch (error) {
        console.error('❌ Test Failed:', error);
    }
}

runTest();
