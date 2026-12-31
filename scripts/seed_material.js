const http = require('http');
const fs = require('fs');

const payload = {
  name: 'Test Material Alpha',
  current_cost: 12.5,
  consumption_unit: 'COUNT'
};

const data = JSON.stringify(payload);

const options = {
  hostname: 'localhost',
  port: 3001,
  path: '/api/materials',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data)
  }
};

const logPath = 'scripts/seed_material.log';

const req = http.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => (body += chunk));
  res.on('end', () => {
    const log = `STATUS ${res.statusCode}\n${body}`;
    fs.writeFileSync(logPath, log);
    console.log(log);
    process.exit(res.statusCode === 201 ? 0 : 1);
  });
});

req.on('error', (err) => {
  const log = `ERROR ${err.message}`;
  fs.writeFileSync(logPath, log);
  console.error(log);
  process.exit(1);
});

req.write(data);
req.end();