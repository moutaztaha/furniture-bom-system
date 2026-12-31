module.exports = {
  up: async (db) => {
    // Purchase Requests
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS purchase_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          pr_no TEXT UNIQUE,
          requester_id INTEGER,
          department TEXT,
          status TEXT DEFAULT 'DRAFT',
          notes TEXT,
          approved_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS purchase_request_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          purchase_request_id INTEGER NOT NULL,
          material_id INTEGER NOT NULL,
          requested_qty REAL NOT NULL,
          approved_qty REAL DEFAULT 0,
          unit TEXT,
          target_date DATETIME,
          supplier_id INTEGER,
          item_status TEXT DEFAULT 'PENDING',
          remarks TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (purchase_request_id) REFERENCES purchase_requests(id) ON DELETE CASCADE,
          FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Purchase Orders
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS purchase_orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          po_no TEXT UNIQUE,
          supplier_id INTEGER NOT NULL,
          status TEXT DEFAULT 'DRAFT',
          pr_id INTEGER,
          notes TEXT,
          sent_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS purchase_order_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          purchase_order_id INTEGER NOT NULL,
          material_id INTEGER NOT NULL,
          ordered_qty REAL NOT NULL,
          received_qty REAL DEFAULT 0,
          unit TEXT,
          price REAL,
          currency TEXT,
          item_status TEXT DEFAULT 'PENDING',
          remarks TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
          FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Receipts
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS receipts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          receipt_no TEXT UNIQUE,
          po_id INTEGER NOT NULL,
          status TEXT DEFAULT 'DRAFT',
          received_by INTEGER,
          notes TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => err ? reject(err) : resolve());
    });
    await new Promise((resolve, reject) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS receipt_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          receipt_id INTEGER NOT NULL,
          po_item_id INTEGER NOT NULL,
          material_id INTEGER NOT NULL,
          received_qty REAL NOT NULL,
          unit TEXT,
          item_status TEXT DEFAULT 'PENDING',
          remarks TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
          FOREIGN KEY (po_item_id) REFERENCES purchase_order_items(id) ON DELETE CASCADE,
          FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        )
      `, (err) => err ? reject(err) : resolve());
    });

    // Indexes
    const indexSQLs = [
      "CREATE INDEX IF NOT EXISTS idx_pr_status ON purchase_requests(status)",
      "CREATE INDEX IF NOT EXISTS idx_pr_items_pr ON purchase_request_items(purchase_request_id)",
      "CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_orders(status)",
      "CREATE INDEX IF NOT EXISTS idx_po_items_po ON purchase_order_items(purchase_order_id)",
      "CREATE INDEX IF NOT EXISTS idx_receipts_po ON receipts(po_id)",
      "CREATE INDEX IF NOT EXISTS idx_receipt_items_receipt ON receipt_items(receipt_id)"
    ];
    for (const sql of indexSQLs) {
      await new Promise((resolve, reject) => db.run(sql, (err) => err ? reject(err) : resolve()));
    }
  },

  down: async (db) => {
    const drops = [
      "DROP TABLE IF EXISTS receipt_items",
      "DROP TABLE IF EXISTS receipts",
      "DROP TABLE IF EXISTS purchase_order_items",
      "DROP TABLE IF EXISTS purchase_orders",
      "DROP TABLE IF EXISTS purchase_request_items",
      "DROP TABLE IF EXISTS purchase_requests"
    ];
    for (const sql of drops) {
      await new Promise((resolve, reject) => db.run(sql, (err) => err ? reject(err) : resolve()));
    }
  }
};
