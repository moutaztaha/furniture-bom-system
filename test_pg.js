const { getDatabase } = require('./database/init');
async function test() {
    try {
        const db = await getDatabase();
        db.all('SELECT * FROM accounts ORDER BY code', [], (err, rows) => {
            console.log('accounts DB error:', err ? err.message : 'Success');
        });
        db.all('SELECT * FROM exchange_rates WHERE 1=1 ORDER BY rate_date DESC LIMIT 1', [], (err, rows) => {
            console.log('exchange_rates DB error:', err ? err.message : 'Success');
        });
    } catch (e) {
        console.error('Connection error:', e);
    }
}
test();
