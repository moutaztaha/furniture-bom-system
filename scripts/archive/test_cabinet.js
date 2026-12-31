const http = require('http');

function post(path, data) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(data);
    const opts = {
      hostname: 'localhost',
      port: 3003,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    };
    
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('Invalid JSON response: ' + data));
        }
      });
    });
    
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function test() {
  try {
    console.log('Testing cabinet instance creation...');
    
    // Create cabinet instance
    const instance = await post('/api/cabinets/instances', {
      template_id: 1,
      name: 'Test Cabinet',
      params: {
        width_mm: 900,
        height_mm: 720,
        depth_mm: 580,
        thickness_mm: 18,
        shelf_count: 1,
        door_count: 1,
        material_id: 1
      }
    });
    
    console.log('✓ Instance created:', instance.id);
    console.log('Parts generated:', instance.parts.length);
    
    // Get price breakdown
    const price = await post(`/api/cabinets/instances/${instance.id}/price`, { margin: 0.2 });
    console.log('✓ Price breakdown:', price);
    
    // Submit nesting job
    const nesting = await post(`/api/cabinets/instances/${instance.id}/submit-nesting`, {
      raw_material_id: 1,
      sheet_width_mm: 2440,
      sheet_height_mm: 1220,
      kerf: 3
    });
    
    console.log('✓ Nesting job submitted:', nesting.jobId);
    console.log('All tests passed!');
    
  } catch (error) {
    console.error('Test failed:', error.message);
    if (error.stack) console.error(error.stack);
  }
}

test();