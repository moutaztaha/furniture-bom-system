const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Testing fixed inventory query...');

const query = `
    SELECT i.*, m.name as material_name, m.consumption_unit as unit, 
           c.name as category, sc.name as subcategory,
           CASE 
               WHEN i.current_stock <= i.reorder_point THEN 'LOW'
               WHEN i.current_stock <= i.minimum_stock THEN 'CRITICAL'
               ELSE 'NORMAL'
           END as stock_status,
           (SELECT COUNT(*) FROM reorder_alerts ra WHERE ra.material_id = i.material_id AND ra.status = 'ACTIVE') as active_alerts
    FROM inventory i
    JOIN materials m ON i.material_id = m.id
    LEFT JOIN categories c ON m.category_id = c.id
    LEFT JOIN subcategories sc ON m.subcategory_id = sc.id
    ORDER BY 
        CASE 
            WHEN i.current_stock <= i.minimum_stock THEN 1
            WHEN i.current_stock <= i.reorder_point THEN 2
            ELSE 3
        END,
        m.name
`;

db.all(query, [], (err, rows) => {
    if (err) {
        console.error('Query error:', err.message);
        console.error('Full error:', err);
    } else {
        console.log('Query successful, rows returned:', rows.length);
        if (rows.length > 0) {
            console.log('Sample row:', rows[0]);
        } else {
            console.log('No inventory data found');
        }
    }
    db.close();
});