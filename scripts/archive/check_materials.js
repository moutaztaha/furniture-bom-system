const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
    return;
  }
  console.log('Connected to database');
});

async function checkMaterials() {
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM edge_banding_materials', (err, rows) => {
      if (err) {
        console.error('Query error:', err.message);
        reject(err);
      } else {
        console.log('Materials found:', rows.length);
        if (rows.length > 0) {
          console.log('First material:', rows[0]);
        }
        resolve(rows);
      }
    });
  });
}

checkMaterials().then(() => {
  db.close();
}).catch(err => {
  console.error('Failed:', err);
  db.close();
});