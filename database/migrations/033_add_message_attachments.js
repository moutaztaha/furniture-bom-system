module.exports.up = async (db) => {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run(`ALTER TABLE messages ADD COLUMN attachment_url TEXT`, (err) => {
                if (err && !err.message.includes('duplicate column')) {
                    console.error('Error adding attachment_url:', err);
                }
            });
            db.run(`ALTER TABLE messages ADD COLUMN attachment_name TEXT`, (err) => {
                if (err && !err.message.includes('duplicate column')) {
                    console.error('Error adding attachment_name:', err);
                }
            });
            db.run(`ALTER TABLE messages ADD COLUMN attachment_type TEXT`, (err) => {
                if (err && !err.message.includes('duplicate column')) {
                    console.error('Error adding attachment_type:', err);
                }
                resolve();
            });
        });
    });
};

module.exports.down = async (db) => {
    // SQLite doesn't support DROP COLUMN easily, so we just return success
    return Promise.resolve();
};
