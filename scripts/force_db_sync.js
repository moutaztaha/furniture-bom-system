const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const { PostgresWrapper } = require('../database/init');

// Use the same connection strategy as init.js
// If DB_FILE is used (sqlite replacement via pg-wrapper? No, the code uses pg directly but wraps it)
// Let's assume standard PG connection or the wrapper handles it.
// Actually, database/init.js uses `pg.Pool` or `sqlite3` depending on env? 
// Checking init.js again... it imports pg.Pool.
// Let's just try to piggyback on the existing init logic.

// BUT, init.js exports { getDatabase, initializeDatabase }. 
// I can just import initializeDatabase and run it?
// initializeDatabase checks for tables IF NOT EXISTS. So running it again should be safe and fix the issue.

const { initializeDatabase } = require('../database/init');

(async () => {
    console.log('Forcing database initialization...');
    try {
        await initializeDatabase();
        console.log('Database initialization completed successfully.');
        process.exit(0);
    } catch (error) {
        console.error('Database initialization failed:', error);
        process.exit(1);
    }
})();
