/**
 * Migration: Update cabinet_hardware_items to reference materials table
 * 
 * Changes the foreign key from cabinet_hardware to materials table
 * to allow using materials as hardware items in cabinet instances.
 */

module.exports = {
    name: '027_hardware_items_use_materials',

    async up(db) {
        return new Promise((resolve, reject) => {
            db.serialize(() => {
                // SQLite doesn't support ALTER TABLE to change foreign keys
                // We need to recreate the table

                // 1. Create new table with correct foreign key
                db.run(`CREATE TABLE IF NOT EXISTS cabinet_hardware_items_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          instance_id INTEGER NOT NULL,
          hardware_id INTEGER NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1,
          notes TEXT,
          FOREIGN KEY (instance_id) REFERENCES cabinet_instances (id) ON DELETE CASCADE,
          FOREIGN KEY (hardware_id) REFERENCES materials (id) ON DELETE CASCADE
        )`, (err) => {
                    if (err) {
                        console.error('Error creating new table:', err);
                        // If table already exists with new schema, that's fine
                    }
                });

                // 2. Copy existing data (if any valid entries exist)
                // Note: This may fail if existing hardware_ids don't exist in materials
                // We'll skip invalid entries
                db.run(`INSERT OR IGNORE INTO cabinet_hardware_items_new (id, instance_id, hardware_id, quantity, notes)
          SELECT chi.id, chi.instance_id, chi.hardware_id, chi.quantity, chi.notes
          FROM cabinet_hardware_items chi
          WHERE EXISTS (SELECT 1 FROM materials m WHERE m.id = chi.hardware_id)`, (err) => {
                    if (err) {
                        console.log('Note: Could not copy existing hardware items (this is expected if none exist):', err.message);
                    }
                });

                // 3. Drop old table
                db.run(`DROP TABLE IF EXISTS cabinet_hardware_items`, (err) => {
                    if (err) {
                        console.error('Error dropping old table:', err);
                    }
                });

                // 4. Rename new table
                db.run(`ALTER TABLE cabinet_hardware_items_new RENAME TO cabinet_hardware_items`, (err) => {
                    if (err) {
                        console.error('Error renaming table:', err);
                        // Table might not exist if creation failed initially
                        return reject(err);
                    }
                    console.log('Migration 027: cabinet_hardware_items now references materials table');
                    resolve();
                });
            });
        });
    },

    async down(db) {
        // Revert to using cabinet_hardware table
        return new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run(`CREATE TABLE IF NOT EXISTS cabinet_hardware_items_old (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          instance_id INTEGER NOT NULL,
          hardware_id INTEGER NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1,
          notes TEXT,
          FOREIGN KEY (instance_id) REFERENCES cabinet_instances (id) ON DELETE CASCADE,
          FOREIGN KEY (hardware_id) REFERENCES cabinet_hardware (id) ON DELETE CASCADE
        )`);

                db.run(`INSERT OR IGNORE INTO cabinet_hardware_items_old (id, instance_id, hardware_id, quantity, notes)
          SELECT chi.id, chi.instance_id, chi.hardware_id, chi.quantity, chi.notes
          FROM cabinet_hardware_items chi
          WHERE EXISTS (SELECT 1 FROM cabinet_hardware ch WHERE ch.id = chi.hardware_id)`);

                db.run(`DROP TABLE IF EXISTS cabinet_hardware_items`);

                db.run(`ALTER TABLE cabinet_hardware_items_old RENAME TO cabinet_hardware_items`, (err) => {
                    if (err) return reject(err);
                    console.log('Migration 027 reverted: cabinet_hardware_items now references cabinet_hardware table');
                    resolve();
                });
            });
        });
    }
};
