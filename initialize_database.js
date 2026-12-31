const { initializeDatabase } = require('./database/init');

console.log('Initializing database with all tables...');

initializeDatabase((err) => {
    if (err) {
        console.error('Database initialization failed:', err);
    } else {
        console.log('Database initialization completed successfully');
    }
});