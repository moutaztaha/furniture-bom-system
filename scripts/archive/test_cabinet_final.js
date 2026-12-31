const http = require('http');

function request(method, path, data, token = null) {
  return new Promise((resolve, reject) => {
    const body = data ? JSON.stringify(data) : null;
    const opts = {
      hostname: 'localhost',
      port: 3003,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...(body && { 'Content-Length': Buffer.byteLength(body) }),
        ...(token && { 'Authorization': `Bearer ${token}` }),
        'Host': 'localhost:3003'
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
    if (body) req.write(body);
    req.end();
  });
}

async function post(path, data, token = null) {
  return request('POST', path, data, token);
}

async function get(path, token = null) {
  return request('GET', path, null, token);
}

async function test() {
  console.log('🚀 Testing cabinet parametric system...\n');

  try {
    // 1. Login
    console.log('1. Testing authentication...');
    const login = await post('/api/auth/login', {
      username: 'admin',
      password: 'admin123'
    });

    if (!login.token) {
      throw new Error('Login failed');
    }

    const token = login.token;
    console.log('✅ Login successful\n');

    // 2. Get existing cabinet templates
    console.log('2. Getting cabinet templates...');
    const templates = await get('/api/cabinets/templates', token);
    console.log(`✅ Found ${templates.length} templates`);
    templates.forEach(template => {
      console.log(`   - ${template.name} (ID: ${template.id})`);
    });

    if (templates.length === 0) {
      throw new Error('No cabinet templates found');
    }

    // 3. Create cabinet instance with parametric explosion
    console.log('\n3. Testing cabinet instance creation with parametric explosion...');
    const template = templates[0];
    console.log(`Using template: ${template.name}`);

    const instance = await post('/api/cabinets/instances', {
      template_id: template.id,
      name: 'Test Cabinet Instance',
      params: {
        width_mm: 900,
        height_mm: 720,
        depth_mm: 580,
        thickness_mm: 18,
        shelf_count: 2,
        door_count: 2,
        material_id: 1
      }
    }, token);

    console.log('✅ Instance created:', instance.id);
    console.log('✅ Instance created:', instance.id);

    const parts = await get(`/api/cabinets/instances/${instance.id}/parts`, token);
    console.log('📦 Parts generated:', parts.length);
    parts.forEach(part => {
      console.log(`  - ${part.part_type}: ${part.width_mm}x${part.height_mm}x${part.thickness_mm}mm`);
    });

    instance.parts = parts; // Attach for later use

    // 4. Test pricing calculation
    console.log('\n4. Testing pricing calculation...');
    const pricing = await post(`/api/cabinets/instances/${instance.id}/price`, {
      margin: 0.3
    }, token);

    console.log('✅ Pricing calculation completed');
    console.log('💰 Material cost:', pricing.breakdown.material);
    console.log('🔧 Hardware cost:', pricing.breakdown.hardware);
    console.log('⚡ Labor cost:', pricing.breakdown.labor);
    console.log('📊 Total price:', pricing.final_price);

    // 5. Test nesting optimization
    console.log('\n5. Testing nesting optimization...');
    const nesting = await post(`/api/cabinets/instances/${instance.id}/submit-nesting`, {
      raw_material_id: 1,
      sheet_width_mm: 2440,
      sheet_height_mm: 1220,
      kerf: 3
    }, token);

    console.log('✅ Nesting optimization submitted');
    console.log('🎯 Job ID:', nesting.job_id);
    console.log('📋 Sheets:', nesting.result?.sheets?.length);
    console.log('Waste:', nesting.result?.stats?.waste_pct);

    console.log('\n🎉 Cabinet parametric system test completed successfully!');
    console.log('\n📊 Summary:');
    console.log('- Authentication: ✅');
    console.log('- Cabinet template loading: ✅');
    console.log('- Parametric cabinet explosion: ✅');
    console.log('- Parts generation: ✅');
    console.log('- Pricing calculation: ✅');
    console.log('- Nesting optimization: ✅');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.stack) console.error(error.stack);
    process.exit(1);
  }
}

test();