// Migration: Add phone and department columns to users table
const { getDatabase } = require('../init');

module.exports = {
    name: '028_add_user_profile_fields',

    async up() {
        const db = await getDatabase();

        return new Promise((resolve, reject) => {
            db.serialize(() => {
                // Add phone column if it doesn't exist
                db.run(`ALTER TABLE users ADD COLUMN phone TEXT DEFAULT ''`, (err) => {
                    if (err && !err.message.includes('duplicate column')) {
                        console.log('Phone column may already exist:', err.message);
                    }
                });

                // Add department column if it doesn't exist
                db.run(`ALTER TABLE users ADD COLUMN department TEXT DEFAULT ''`, (err) => {
                    if (err && !err.message.includes('duplicate column')) {
                        console.log('Department column may already exist:', err.message);
                    }
                });

                db.close((err) => {
                    if (err) reject(err);
                    else resolve();
                });
            });
        });
    },

    async down() {
        // SQLite doesn't support DROP COLUMN easily, so we'll leave columns
        console.log('Down migration not supported for column additions in SQLite');
    }
};
