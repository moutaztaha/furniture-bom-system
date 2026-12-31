const { logger } = require('../../utils/logger');

module.exports = {
    up: async (db) => {
        return new Promise((resolve, reject) => {
            db.run("ALTER TABLE cabinet_templates ADD COLUMN part_definitions JSON", (err) => {
                if (err) {
                    // Ignore duplicate column error just in case
                    if (err.message.includes('duplicate column name')) {
                        logger.info('Column part_definitions already exists');
                        resolve();
                    } else {
                        reject(err);
                    }
                } else {
                    logger.info('Added column part_definitions to cabinet_templates');
                    resolve();
                }
            });
        });
    },
    down: async (db) => {
        // SQLite doesn't support dropping columns easily in older versions, 
        // but for this we can ignore or do a full table rebuild if needed. 
        // For now, we'll skip complex downgrade.
        logger.info('Downgrade for part_definitions not implemented (requires table recreation in SQLite)');
        return Promise.resolve();
    }
};
