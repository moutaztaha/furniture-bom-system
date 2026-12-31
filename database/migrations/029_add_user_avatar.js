// Migration: Add avatar_url column to users table for profile photos
const { getDatabase } = require('../init');

module.exports = {
    name: '029_add_user_avatar',

    async up() {
        const db = await getDatabase();

        return new Promise((resolve, reject) => {
            db.run(`ALTER TABLE users ADD COLUMN avatar_url TEXT DEFAULT ''`, (err) => {
                if (err && !err.message.includes('duplicate column')) {
                    console.log('Avatar column may already exist:', err.message);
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
