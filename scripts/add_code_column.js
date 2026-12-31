const { getDatabase } = require('../database/init');

async function migrate() {
    const db = await getDatabase();

    console.log('Starting migration: Add code column to materials table');

    try {
        // Check if column exists first (PostgreSQL specific check)
        // Note: The getDatabase wrapper might be abstracting PostgreSQL, but let's try a safe ADD COLUMN IF NOT EXISTS approach or catch the error.
        // Since we are using the 'pg' library via the wrapper, we can check basic SQL.

        await db.run('ALTER TABLE materials ADD COLUMN code VARCHAR(50)');
        console.log('Added code column to materials table');

        // Add unique index - making it unique might be strict, but good for a "standard"
        // Let's make it unique to prevent duplicates if the user intends it to be a key.
        await db.run('CREATE UNIQUE INDEX idx_materials_code ON materials(code)');
        console.log('Added unique index on materials(code)');

    } catch (err) {
        if (err.message && err.message.includes('already exists')) {
            console.log('Column or index already exists, skipping.');
        } else {
            console.error('Migration failed:', err);
        }
    }

    // Check if we need to backfill any existing materials? 
    // Probably not, they just won't have a code initially.

    console.log('Migration completed.');
    // We don't have a close method exposed that terminates the process, so we might hang unless we exit.
    process.exit(0);
}

migrate();
