const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const { explodeBOM } = require('./services/mrpService');
const { getDatabase } = require('./database/init');

const DB_PATH = path.join(__dirname, 'database', 'bom_system.db');

async function verify() {
    let db;
    try {
        // We need to use the same DB connection logic or just open it directly for this script
        // Since mrpService expects a db object, we can pass one we create here
        db = new sqlite3.Database(DB_PATH);

        let ids;
        try {
            ids = JSON.parse(fs.readFileSync('test_ids.json', 'utf8'));
            console.log('Loaded Test IDs:', ids);
        } catch (e) {
            console.error("Could not read test_ids.json. Please run test_mrp_setup.js first.");
            return;
        }

        // Simulate MRP Run
        // 1. Get Order Item
        const orderId = ids.orderId;
        const orderItemsQuery = `SELECT bom_model_id, quantity FROM order_items WHERE order_id = ? AND item_type = 'bom'`;

        const orderItems = await new Promise((resolve, reject) => {
            db.all(orderItemsQuery, [orderId], (err, rows) => {
                if (err) reject(err); else resolve(rows || []);
            });
        });

        console.log('Order Items:', orderItems);

        const accumulatedMaterials = {};

        for (const item of orderItems) {
            console.log(`Exploding BOM ${item.bom_model_id} with Qty ${item.quantity}...`);
            // Pass the db instance to the service function
            await explodeBOM(db, item.bom_model_id, item.quantity, accumulatedMaterials);
        }

        console.log('Accumulated Requirements:', accumulatedMaterials);

        // Verification
        // We expect:
        // 1 Cabinet -> 2 Drawer Boxes
        // 1 Drawer Box -> 4 Raw Wood
        // Total Raw Wood = 1 * 2 * 4 = 8

        const expectedRawWood = 8;
        const actualRawWood = accumulatedMaterials[ids.rawWoodId];

        if (actualRawWood === expectedRawWood) {
            console.log('SUCCESS: MRP Logic correctly calculated recursive requirements via Service.');
        } else {
            console.error(`FAILURE: Expected ${expectedRawWood} Raw Wood, got ${actualRawWood}`);
        }

    } catch (e) {
        console.error('Verification Failed:', e);
    } finally {
        if (db) db.close();
    }
}

verify();
