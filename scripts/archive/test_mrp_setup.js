const { initializeDatabase, getDatabase } = require('./database/init');
const fs = require('fs');

async function runTest() {
    console.log('Starting MRP Test Setup...');

    // Initialize DB to ensure schema updates (ALTER TABLE) are applied
    await initializeDatabase();
    const db = await getDatabase();

    const suffix = Date.now();

    // 1. Create Test Data
    // Material 1: Raw Wood (Raw Material)
    // Material 2: Drawer Box (Sub-assembly) -> Consumes Raw Wood
    // BOM Model 1: Drawer Box BOM -> Produces Material 2
    // BOM Model 2: Cabinet (Final Product) -> Consumes Material 2

    db.serialize(() => {
        // Create Materials
        db.run(`INSERT INTO materials (name, consumption_unit) VALUES ('Test Raw Wood ${suffix}', 'pcs')`, function (err) {
            if (err) return console.error(err);
            const rawWoodId = this.lastID;
            console.log('Created Raw Wood:', rawWoodId);

            db.run(`INSERT INTO materials (name, consumption_unit) VALUES ('Test Drawer Box ${suffix}', 'pcs')`, function (err) {
                if (err) return console.error(err);
                const drawerBoxId = this.lastID;
                console.log('Created Drawer Box Material:', drawerBoxId);

                // Create BOM for Drawer Box (Sub-assembly)
                db.run(`INSERT INTO bom_models (name, material_id) VALUES ('Test Drawer Box BOM ${suffix}', ?)`, [drawerBoxId], function (err) {
                    if (err) return console.error(err);
                    const drawerBomId = this.lastID;
                    console.log('Created Drawer Box BOM:', drawerBomId);

                    // Link Raw Wood to Drawer Box BOM (1 Drawer Box needs 4 Raw Wood)
                    db.run(`INSERT INTO bom_items (bom_model_id, material_id, quantity) VALUES (?, ?, 4)`, [drawerBomId, rawWoodId], function (err) {
                        if (err) return console.error(err);

                        // Create BOM for Cabinet (Final Product)
                        db.run(`INSERT INTO bom_models (name) VALUES ('Test Cabinet BOM ${suffix}')`, function (err) {
                            if (err) return console.error(err);
                            const cabinetBomId = this.lastID;
                            console.log('Created Cabinet BOM:', cabinetBomId);

                            // Link Drawer Box to Cabinet BOM (1 Cabinet needs 2 Drawer Boxes)
                            db.run(`INSERT INTO bom_items (bom_model_id, material_id, quantity) VALUES (?, ?, 2)`, [cabinetBomId, drawerBoxId], function (err) {
                                if (err) return console.error(err);

                                // Create Order for Cabinet
                                db.run(`INSERT INTO orders (order_number, status) VALUES ('TEST-ORDER-${suffix}', 'OPEN')`, function (err) {
                                    if (err) return console.error(err);
                                    const orderId = this.lastID;
                                    console.log('Created Order:', orderId);

                                    // Order 1 Cabinet
                                    db.run(`INSERT INTO order_items (order_id, bom_model_id, quantity, item_type) VALUES (?, ?, 1, 'bom')`, [orderId, cabinetBomId], function (err) {
                                        if (err) return console.error(err);
                                        console.log('Created Order Item');
                                        console.log('Test Data Setup Complete.');

                                        // Export IDs for verification script
                                        fs.writeFileSync('test_ids.json', JSON.stringify({
                                            rawWoodId,
                                            drawerBoxId,
                                            drawerBomId,
                                            cabinetBomId,
                                            orderId
                                        }));

                                        db.close();
                                    });
                                });
                            });
                        });
                    });
                });
            });
        });
    });
}

runTest();
