const http = require('http');
const fs = require('fs');

function postJson(path, data) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(data);
    const req = http.request({
      hostname: 'localhost',
      port: 3003,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        const entry = `STATUS ${res.statusCode}\n${body}`;
        fs.writeFileSync('scripts/seed_supplier.log', entry);
        try {
          const json = JSON.parse(body);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(json);
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${JSON.stringify(json)}`));
          }
        } catch (e) {
          reject(new Error(`Invalid JSON response: ${body}`));
        }
      });
    });
    req.on('error', (err) => {
      fs.writeFileSync('scripts/seed_supplier.log', `ERROR ${err.message}`);
      reject(err);
    });
    req.write(payload);
    req.end();
  });
}

(async () => {
  try {
    const supplier = await postJson('/api/suppliers', {
      name: 'Test Supplier',
      email: 'supplier@example.com',
      contact_person: 'Alex',
      phone: '123-456-7890',
      address: '123 Road, City',
      payment_terms: 'Net 30',
      lead_time_days: 7
    });
    console.log(JSON.stringify(supplier, null, 2));
  } catch (err) {
    console.error('ERROR', err.message);
    process.exit(1);
  }
})();