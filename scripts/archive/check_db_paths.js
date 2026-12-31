const path = require('path');
const fs = require('fs');

// Check different possible database paths
const possiblePaths = [
  path.join(__dirname, 'database', 'bom_system.db'),
  path.join(__dirname, 'bom_system.db'),
  path.join(__dirname, 'db', 'bom_system.db')
];

console.log('Checking database file locations:');
possiblePaths.forEach(p => {
  const exists = fs.existsSync(p);
  console.log(`${p}: ${exists ? 'EXISTS' : 'NOT FOUND'}`);
  if (exists) {
    const stats = fs.statSync(p);
    console.log(`  Size: ${stats.size} bytes`);
    console.log(`  Modified: ${stats.mtime}`);
  }
});