const axios = require('axios');

const BASE_URL = 'http://localhost:3003/api';

async function runVerification() {
    try {
        console.log('Starting verification...');

        // 1. Create Template
        console.log('\n1. Creating Template...');
        const templateRes = await axios.post(`${BASE_URL}/cabinets/templates`, {
            name: 'Test Base Cabinet',
            description: 'A test cabinet for verification',
            params_schema: {
                width: { type: 'number', min: 300, max: 1200, default: 600 },
                height: { type: 'number', min: 600, max: 1000, default: 800 },
                depth: { type: 'number', min: 300, max: 800, default: 560 }
            }
        });
        console.log('Template created:', templateRes.data);
        const templateId = templateRes.data.id;

        // 2. Create Instance
        console.log('\n2. Creating Instance...');
        const instanceRes = await axios.post(`${BASE_URL}/cabinets/instances`, {
            template_id: templateId,
            name: 'My Custom Cabinet',
            params: {
                width: 800,
                height: 850,
                depth: 600,
                material_thickness: 18,
                shelf_count: 1
            }
        });
        console.log('Instance created:', instanceRes.data);
        const instanceId = instanceRes.data.id;

        // 3. Calculate Price
        console.log('\n3. Calculating Price...');
        const priceRes = await axios.post(`${BASE_URL}/cabinets/instances/${instanceId}/price`, {
            params: {
                width: 800,
                height: 850,
                depth: 600,
                material_thickness: 18,
                shelf_count: 1
            }
        });
        console.log('Price calculated:', priceRes.data);

        // 4. Submit Nesting Job
        console.log('\n4. Submitting Nesting Job...');
        const nestingRes = await axios.post(`${BASE_URL}/cabinets/instances/${instanceId}/submit-nesting`, {
            sheet_width: 2440,
            sheet_height: 1220
        });
        console.log('Nesting job submitted:', nestingRes.data);
        const jobId = nestingRes.data.jobId;

        // 5. Check Nesting Status
        console.log('\n5. Checking Nesting Status...');
        const statusRes = await axios.get(`${BASE_URL}/cabinets/nesting/${jobId}/status`);
        console.log('Nesting status:', statusRes.data);

        console.log('\nVerification SUCCESS!');

    } catch (error) {
        console.error('\nVerification FAILED:', error.response ? error.response.data : error.message);
    }
}

runVerification();
