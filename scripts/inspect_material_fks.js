const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'database', 'bom_system.db');

function all(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

(async () => {
  const db = new sqlite3.Database(DB_PATH);
  try {
    console.log('Inspecting FKs that reference materials(id)...');
    const tables = await all(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
    const refs = [];
    for (const { name } of tables) {
      const fks = await all(db, `PRAGMA foreign_key_list(${name})`);
      for (const fk of fks) {
        if ((fk.table || '').toLowerCase() === 'materials') {
          refs.push({
            table: name,
            from: fk.from,
            to: fk.to,
            on_update: fk.on_update,
            on_delete: fk.on_delete,
            match: fk.match,
            id: fk.id,
            seq: fk.seq
          });
        }
      }
    }
    if (refs.length === 0) {
      console.log('No foreign keys reference materials(id).');
    } else {
      console.log('Foreign keys referencing materials(id):');
      console.table(refs);
    }

    console.log('\nChecking for current FK violations involving materials...');
    const issues = await all(db, 'PRAGMA foreign_key_check');
    const materialIssues = issues.filter(r => (r.parent || '').toLowerCase() === 'materials');
    if (materialIssues.length === 0) {
      console.log('No FK violations found involving materials.');
    } else {
      console.log('FK violations (involving materials):');
      console.table(materialIssues);
    }
  } catch (err) {
    console.error('Error inspecting FKs:', err);
  } finally {
    db.close();
  }
})();