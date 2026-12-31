const { getDatabase } = require('../database/init');

async function inspectTable() {
    try {
        const db = await getDatabase();

        console.log('--- Inspecting user_preferences table ---');

        // Query to get column information from information_schema
        const result = await db.query(`
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns
            WHERE table_name = 'user_preferences'
        `);

        if (result.rows.length === 0) {
            console.log('Table user_preferences does not exist or has no columns.');
        } else {
            console.table(result.rows);
        }

        process.exit(0);
    } catch (error) {
        console.error('Inspection failed:', error);
        process.exit(1);
    }
}

inspectTable();
