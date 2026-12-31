const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

const db = new sqlite3.Database(DB_PATH);

console.log('Creating sample inventory data...');

// First, let's get the material IDs
db.all("SELECT id, name FROM materials LIMIT 5", (err, materials) => {
    if (err) {
        console.error('Error getting materials:', err);
        db.close();
        return;
    }
    
    console.log('Found materials:', materials.length);
    
    if (materials.length === 0) {
        console.log('No materials found. Cannot create inventory.');
        db.close();
        return;
    }
    
    // Create sample inventory for each material
    const inventoryData = materials.map((material, index) => ({
        material_id: material.id,
        current_stock: 100 + (index * 50), // Varying stock levels
        reserved_stock: 10 + (index * 5),
        minimum_stock: 20,
        maximum_stock: 500,
        reorder_point: 30,
        reorder_quantity: 100,
        location: `Warehouse-${String.fromCharCode(65 + index)}`, // A, B, C, etc.
        bin_location: `Bin-${index + 1}`,
        unit_cost: 5.50 + (index * 2.25),
        last_counted_date: new Date().toISOString(),
        last_movement_date: new Date().toISOString(),
        updated_at: new Date().toISOString()
    }));
    
    // Insert inventory data
    const insertQuery = `
        INSERT INTO inventory (
            material_id, current_stock, reserved_stock, minimum_stock, maximum_stock,
            reorder_point, reorder_quantity, location, bin_location, unit_cost,
            last_counted_date, last_movement_date, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    let completed = 0;
    inventoryData.forEach(item => {
        db.run(insertQuery, [
            item.material_id, item.current_stock, item.reserved_stock,
            item.minimum_stock, item.maximum_stock, item.reorder_point,
            item.reorder_quantity, item.location, item.bin_location,
            item.unit_cost, item.last_counted_date, item.last_movement_date,
            item.updated_at
        ], function(err) {
            if (err) {
                console.error('Error inserting inventory:', err);
            } else {
                console.log(`Inserted inventory for material ID ${item.material_id}`);
            }
            
            completed++;
            if (completed === inventoryData.length) {
                console.log('Sample inventory data created successfully!');
                db.close();
            }
        });
    });
});