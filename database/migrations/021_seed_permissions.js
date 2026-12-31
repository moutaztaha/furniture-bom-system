module.exports.up = async (db) => {
  await new Promise((resolve, reject) => db.serialize(() => {
    db.run('BEGIN');
    const stmts = [
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('admin','mrp','run',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('admin','mrp','read',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('admin','mrp','confirm',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('production_manager','mrp','run',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('production_manager','mrp','read',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('production_manager','mrp','confirm',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('admin','eco','read',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('admin','eco','update',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('admin','eco','approve',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('production_manager','eco','read',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('production_manager','eco','update',1)`,
      `INSERT OR IGNORE INTO role_permissions (role, resource, action, allowed) VALUES ('production_manager','eco','approve',1)`
    ];
    let pending = stmts.length;
    stmts.forEach(sql => db.run(sql, [], (err) => {
      if (err) return reject(err);
      if (--pending === 0) db.run('COMMIT', [], (e) => e ? reject(e) : resolve());
    }));
  }));
};
