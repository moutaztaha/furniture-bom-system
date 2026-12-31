const { getDatabase } = require('./database/init');

async function testConverter() {
    try {
        const db = await getDatabase();
        console.log('Testing datetime(?) with Postgres Wrapper...');

        // This query tests datetime(?) which previously crashed Postgres
        await new Promise((resolve, reject) => {
            db.all(
                "SELECT 1 as result WHERE datetime('2025-01-01') <= datetime('2025-01-02')",
                [],
                (err, rows) => {
                    if (err) return reject(err);
                    console.log('Success (no params):', rows);
                    resolve();
                }
            );
        });

        // This query tests datetime(col) with placeholders
        console.log('Testing datetime(?) with placeholders...');
        await new Promise((resolve, reject) => {
            db.all(
                "SELECT * FROM hr_attendance WHERE datetime(attendance_date) >= datetime(?) LIMIT 1",
                ['2025-01-01'],
                (err, rows) => {
                    if (err) return reject(err);
                    console.log('Success (with params):', rows);
                    resolve();
                }
            );
        });

        console.log('All wrapper tests passed!');
    } catch (e) {
        console.error('Test Failed:', e);
    } finally {
        process.exit(0);
    }
}

testConverter();
