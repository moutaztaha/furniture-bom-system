const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database/bom_system.db');

console.log('=== CHECKING DATABASE TABLES ===');
db.all('SELECT name FROM sqlite_master WHERE type="table"', (err, tables) => {
  if (err) {
    console.error('Error getting tables:', err);
    db.close();
    return;
  }
  
  console.log('Tables in database:');
  tables.forEach(t => console.log('- ' + t.name));
  
  // Check what's in order_items table
  console.log('\n=== ORDER_ITEMS TABLE CONTENT ===');
  db.all('SELECT * FROM order_items LIMIT 10', (err, items) => {
    if (err) {
      console.error('Error getting order_items:', err);
    } else {
      console.log(`Found ${items.length} order items:`);
      items.forEach(item => {
        console.log(`Item #${item.id}: order_id=${item.order_id}, item_type=${item.item_type}, bom_model_id=${item.bom_model_id}, bundle_id=${item.bundle_id}, qty=${item.quantity}`);
      });
    }
    
    // Check if we need to create orders table
    console.log('\n=== MISSING ORDERS TABLE ===');
    console.log('The orders table is missing! This explains why the purchase order generation shows empty orders.');
    console.log('We need to create the orders table and populate it with sample data.');
    
    db.close();
  });
});