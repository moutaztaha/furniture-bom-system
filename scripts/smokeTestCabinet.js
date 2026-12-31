const db = require('../database/db');
const http = require('http');

function post(host, port, path, data) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(data);
    const opts = { host, port, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } };
    const req = http.request(opts, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function get(host, port, path) {
  return new Promise((resolve, reject) => {
    http.get({ host, port, path }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

// create instance & explode parts
async function run() {
  try {
    console.log('Creating cabinet instance...');
    const res = await post('localhost', 3003, '/api/cabinets/instances', {
      template_id: 1,
      name: 'Cab 900×720×580',
      params: {
        width_mm: 900,
        height_mm: 720,
        depth_mm: 580,
        thickness_mm: 18,
        shelf_count: 1,
        door_count: 1,
        material_id: 1   // assume exists
      }
    });
    console.log('✔ instance created id =', res.id);
    console.log('parts:', res.parts);

    // price preview
    console.log('Getting price breakdown...');
    const price = await post('localhost', 3003, `/api/cabinets/instances/${res.id}/price`, { margin: 0.2 });
    console.log('price breakdown:', price);

    // submit nesting job
    console.log('Submitting nesting job...');
    const nest = await post('localhost', 3003, `/api/cabinets/instances/${res.id}/submit-nesting`, {
      raw_material_id: 1,
      sheet_width_mm: 2440,
      sheet_height_mm: 1220,
      kerf: 3
    });
    console.log('nesting job id =', nest.jobId);

    // poll status
    console.log('Polling job status...');
    let status = 'queued';
    let attempts = 0;
    while (status === 'queued' || status === 'running') {
      const st = await get('localhost', 3003, `/api/cabinets/nesting/${nest.jobId}/status`);
      status = st.status;
      console.log('job status:', status);
      if (status === 'done') {
        console.log('waste %:', (st.result.waste_pct * 100).toFixed(1));
        console.log('sheets:', st.result.sheet_count);
        console.log('SVG path:', st.svgPath);
        break;
      }
      if (status === 'failed') {
        console.log('Job failed!');
        break;
      }
      attempts++;
      if (attempts > 20) {
        console.log('Timeout waiting for job completion');
        break;
      }
      await new Promise(r => setTimeout(r, 500));
    }
    console.log('Test completed successfully!');
  } catch (e) {
    console.error('Test failed:', e.message);
    if (e.stack) console.error(e.stack);
  } finally {
    process.exit(0);
  }
}

run();