const { getDatabase } = require('../database/init');

async function inspectMaterials() {
    try {
        const db = await getDatabase();
        console.log('Connected to Database.');

        // Get Schema (Postgres)
        const schema = await db.all("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'materials';");
        console.log('\n--- Materials Schema ---');
        console.table(schema);

        // Get Data
        const rows = await db.all('SELECT id, name FROM materials LIMIT 10');
        console.log('\n--- Sample Materials ---');
        console.table(rows);

    } catch (err) {
        console.error('Error:', err);
    }
}

inspectMaterials();
