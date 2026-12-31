module.exports = {
  up: async (db) => {
    await new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run(`
          CREATE TABLE IF NOT EXISTS requisitions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_no TEXT UNIQUE,
            requester_id INTEGER,
            department TEXT,
            status TEXT DEFAULT 'DRAFT',
            notes TEXT,
            approved_by INTEGER,
            issued_by INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )
        `, (err) => err ? reject(err) : resolve());
      });
    });

    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS requisition_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          requisition_id INTEGER NOT NULL,
          material_id INTEGER NOT NULL,
          requested_qty REAL NOT NULL,
          approved_qty REAL DEFAULT 0,
          issued_qty REAL DEFAULT 0,
          unit TEXT,
          item_status TEXT DEFAULT 'PENDING',
          remarks TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (requisition_id) REFERENCES requisitions(id) ON DELETE CASCADE,
          FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        )
      `, (err) => err ? reject(err) : resolve());
    });

    await new Promise((resolve, reject) => {
      db.run("CREATE INDEX IF NOT EXISTS idx_requisitions_status ON requisitions(status)", (err) => err ? reject(err) : resolve());
    });
    await new Promise((resolve, reject) => {
      db.run("CREATE INDEX IF NOT EXISTS idx_requisition_items_req ON requisition_items(requisition_id)", (err) => err ? reject(err) : resolve());
    });
    await new Promise((resolve, reject) => {
      db.run("CREATE INDEX IF NOT EXISTS idx_requisition_items_material ON requisition_items(material_id)", (err) => err ? reject(err) : resolve());
    });
  },

  down: async (db) => {
    await new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run("DROP TABLE IF EXISTS requisition_items", (err) => err ? reject(err) : resolve());
      });
    });
    await new Promise((resolve, reject) => {
      db.run("DROP TABLE IF EXISTS requisitions", (err) => err ? reject(err) : resolve());
    });
  }
};
