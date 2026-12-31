/**
 * Migration 005: Fix purchasing schema to align with routes
 * Adds missing columns to purchase_orders and purchase_order_items
 */
const logger = require('../../utils/logger');

module.exports = {
  up: async (db) => {
    await new Promise((resolve) => db.serialize(resolve));

    const addColumn = (table, columnDef) => new Promise((resolve) => {
      db.run(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`, (err) => {
        // Ignore error if column already exists
        if (err) {
          if (process.env.NODE_ENV !== 'production') {
            console.warn(`Ignoring add column error on ${table}: ${columnDef} -> ${err.message}`);
          }
        }
        resolve();
      });
    });

    // purchase_orders missing columns
    await addColumn('purchase_orders', 'po_no TEXT UNIQUE');
    await addColumn('purchase_orders', 'supplier_id INTEGER');
    await addColumn('purchase_orders', "status TEXT DEFAULT 'DRAFT'");
    await addColumn('purchase_orders', 'pr_id INTEGER');
    await addColumn('purchase_orders', 'sent_at DATETIME');
    await addColumn('purchase_orders', 'updated_at DATETIME DEFAULT CURRENT_TIMESTAMP');

    // purchase_order_items missing columns
    await addColumn('purchase_order_items', 'ordered_qty REAL');
    await addColumn('purchase_order_items', 'received_qty REAL DEFAULT 0');
    await addColumn('purchase_order_items', 'unit TEXT');
    await addColumn('purchase_order_items', 'price REAL');
    await addColumn('purchase_order_items', 'currency TEXT');
    await addColumn('purchase_order_items', "item_status TEXT DEFAULT 'PENDING'");
    await addColumn('purchase_order_items', 'remarks TEXT');
    await addColumn('purchase_order_items', 'updated_at DATETIME DEFAULT CURRENT_TIMESTAMP');

    // Helpful indexes
    const indexes = [
      "CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders(supplier_id)",
      "CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status)",
      "CREATE INDEX IF NOT EXISTS idx_po_items_po ON purchase_order_items(purchase_order_id)",
      "CREATE INDEX IF NOT EXISTS idx_po_items_material ON purchase_order_items(material_id)"
    ];
    for (const sql of indexes) {
      await new Promise((resolve) => db.run(sql, () => resolve()));
    }
  },

  down: async (db) => {
    // No-op: SQLite cannot easily drop columns without table recreation
  }
};
