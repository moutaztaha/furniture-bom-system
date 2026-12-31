module.exports.up = async (db) => {
  await new Promise((resolve, reject) => db.serialize(() => {
    db.run('BEGIN');
    const stmts = [
      `CREATE INDEX IF NOT EXISTS idx_inventory_material_id ON inventory(material_id)`,
      `CREATE INDEX IF NOT EXISTS idx_material_suppliers_supplier ON material_suppliers(supplier_id)`,
      `CREATE INDEX IF NOT EXISTS idx_material_suppliers_material ON material_suppliers(material_id)`,
      `CREATE INDEX IF NOT EXISTS idx_bom_items_material ON bom_items(material_id)`,
      `CREATE INDEX IF NOT EXISTS idx_reorder_alerts_material ON reorder_alerts(material_id)`,
      `CREATE INDEX IF NOT EXISTS idx_user_activity_user ON user_activity_log(user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_accounting_journal_lines_account ON accounting_journal_lines(account_code)`
    ];
    let pending = stmts.length;
    stmts.forEach(sql => db.run(sql, [], (err) => {
      if (err) {
        console.warn(`Warning: Failed to create index: ${sql} - ${err.message}`);
      }
      if (--pending === 0) {
        db.run('COMMIT', [], (err2) => err2 ? reject(err2) : resolve());
      }
    }));
  }));
};
