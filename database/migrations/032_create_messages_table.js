module.exports.up = async (db) => {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run(`
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sender_id INTEGER NOT NULL,
                    receiver_id INTEGER NOT NULL,
                    content TEXT NOT NULL,
                    read_status INTEGER DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (sender_id) REFERENCES users(id),
                    FOREIGN KEY (receiver_id) REFERENCES users(id)
                )
            `);
            db.run(`CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id)`);
            db.run(`CREATE INDEX IF NOT EXISTS idx_messages_receiver ON messages(receiver_id)`);
            db.run(`CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at)`, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    });
};

module.exports.down = async (db) => {
    return new Promise((resolve, reject) => {
        db.run('DROP TABLE IF EXISTS messages', (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
};
