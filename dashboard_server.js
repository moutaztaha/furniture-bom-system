const http = require('http');
const fs = require('fs');
const path = require('path');

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/cabinet_dashboard.html') {
    const filePath = path.join(__dirname, 'cabinet_dashboard.html');
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('Dashboard not found');
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(data);
      }
    });
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

const PORT = 3005;
server.listen(PORT, () => {
  console.log(`Cabinet Dashboard running at http://localhost:${PORT}`);
});