// Migration: Add created_by column to users table
const { getDatabase } = require('../init');

module.exports = {
    name: '030_add_user_created_by',

    async up() {
        const db = await getDatabase();

        return new Promise((resolve, reject) => {
            db.run(`ALTER TABLE users ADD COLUMN created_by INTEGER REFERENCES users(id)`, (err) => {
                if (err && !err.message.includes('duplicate column')) {
                    console.log('created_by column may already exist:', err.message);
                }
                db.close((closeErr) => {
                    if (closeErr) reject(closeErr);
                    else resolve();
                });
            });
        });
    },

    async down() {
        console.log('Down migration not supported for column additions in SQLite');
    }
};
