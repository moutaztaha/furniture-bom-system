const { getDatabase } = require('../database/init');

// Helper to get BOM items for a specific model
const getBomItems = (db, bomModelId) => {
    return new Promise((resolve, reject) => {
        db.all('SELECT * FROM bom_items WHERE bom_model_id = ?', [bomModelId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
};

// Helper to check if a material is produced by a BOM (is it a sub-assembly?)
const getBomForMaterial = (db, materialId) => {
    return new Promise((resolve, reject) => {
        db.get('SELECT id FROM bom_models WHERE material_id = ?', [materialId], (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
};

// Helper to get lead time for a material
const getLeadTime = (db, materialId) => {
    return new Promise((resolve, reject) => {
        db.get('SELECT days FROM lead_times WHERE material_id = ? ORDER BY days ASC LIMIT 1', [materialId], (err, row) => {
            if (err) reject(err);
            else resolve(row ? row.days : 0);
        });
    });
};

// Recursive function to explode BOM
const explodeBOM = async (db, bomModelId, quantity, accumulatedMaterials) => {
    const items = await getBomItems(db, bomModelId);

    for (const item of items) {
        const totalQty = item.quantity * quantity;

        // Check if this item is a sub-assembly
        const subBom = await getBomForMaterial(db, item.material_id);

        if (subBom) {
            // It is a sub-assembly, recurse
            await explodeBOM(db, subBom.id, totalQty, accumulatedMaterials);
        } else {
            // It is a raw material, accumulate
            if (!accumulatedMaterials[item.material_id]) {
                accumulatedMaterials[item.material_id] = 0;
            }
            accumulatedMaterials[item.material_id] += totalQty;
        }
    }
};

const runMRP = async (horizonDays = 30) => {
    const db = await getDatabase();
    try {
        const since = new Date(Date.now() - horizonDays * 24 * 3600 * 1000).toISOString();

        // 1. Get all open orders
        const ordersQuery = `SELECT id FROM orders WHERE status IN ('OPEN','PENDING','CONFIRMED') AND (order_date IS NULL OR order_date >= ?)`;
        const orders = await new Promise((resolve, reject) => {
            db.all(ordersQuery, [since], (err, rows) => {
                if (err) reject(err); else resolve(rows || []);
            });
        });

        const orderIds = orders.map(o => o.id);
        if (orderIds.length === 0) {
            db.close();
            return { created: 0, recommendations: [] };
        }

        // 2. Get all order items (top-level BOMs)
        const placeholders = orderIds.map(() => '?').join(',');
        const orderItemsQuery = `
      SELECT oi.bom_model_id, oi.quantity 
      FROM order_items oi 
      WHERE oi.order_id IN (${placeholders}) AND oi.item_type = 'bom'
    `;

        const orderItems = await new Promise((resolve, reject) => {
            db.all(orderItemsQuery, orderIds, (err, rows) => {
                if (err) reject(err); else resolve(rows || []);
            });
        });

        // 3. Calculate requirements recursively
        const accumulatedMaterials = {}; // material_id -> total_qty

        for (const item of orderItems) {
            await explodeBOM(db, item.bom_model_id, item.quantity, accumulatedMaterials);
        }

        // 4. Net out existing stock and pending POs, then save recommendations
        if (Object.keys(accumulatedMaterials).length === 0) {
            db.close();
            return { created: 0 };
        }

        // Get current stock levels
        const matIds = Object.keys(accumulatedMaterials);
        const matPlaceholders = matIds.map(() => '?').join(',');

        const stockLevels = await new Promise((resolve, reject) => {
            db.all(`SELECT material_id, current_stock, COALESCE(safety_stock, 0) as safety_stock FROM inventory WHERE material_id IN (${matPlaceholders})`, matIds, (err, rows) => {
                if (err) reject(err); else resolve(rows || []);
            });
        });
        const stockByMat = {};
        const safetyByMat = {};
        for (const s of stockLevels) {
            stockByMat[s.material_id] = Number(s.current_stock) || 0;
            safetyByMat[s.material_id] = Number(s.safety_stock) || 0;
        }

        // Get pending PO quantities (not yet fully received)
        const pendingPOs = await new Promise((resolve, reject) => {
            db.all(
                `SELECT poi.material_id, SUM(poi.purchase_quantity - COALESCE(poi.received_quantity, 0)) as pending_qty
                 FROM purchase_order_items poi
                 JOIN purchase_orders po ON poi.purchase_order_id = po.id
                 WHERE poi.material_id IN (${matPlaceholders})
                   AND po.status NOT IN ('RECEIVED', 'CANCELLED')
                 GROUP BY poi.material_id`,
                matIds, (err, rows) => {
                    if (err) reject(err); else resolve(rows || []);
                }
            );
        });
        const pendingByMat = {};
        for (const p of pendingPOs) pendingByMat[p.material_id] = Number(p.pending_qty) || 0;

        let count = 0;
        let failed = false;

        await new Promise((resolve, reject) => {
            db.serialize(() => {
                db.run('BEGIN');
                const stmt = db.prepare(`INSERT INTO mrp_recommendations (type, material_id, qty, due_date, source_order_id, status) VALUES ('PURCHASE', ?, ?, ?, NULL, 'DRAFT')`);

                const promises = Object.entries(accumulatedMaterials).map(async ([materialId, grossQty]) => {
                    if (failed) return;
                    try {
                        // Net requirements = gross - on_hand - pending_po + safety_stock
                        const onHand = stockByMat[materialId] || 0;
                        const pendingQty = pendingByMat[materialId] || 0;
                        const safetyQty = safetyByMat[materialId] || 0;
                        const netQty = grossQty - onHand - pendingQty + safetyQty;

                        // Only recommend purchase if there's a shortfall
                        if (netQty <= 0) return;

                        const leadDays = await getLeadTime(db, materialId);
                        const due = new Date(Date.now() + (Number(leadDays || 0) * 24 * 3600 * 1000)).toISOString();

                        return new Promise((resStmt, rejStmt) => {
                            stmt.run([materialId, netQty, due], (err) => {
                                if (err) { failed = true; rejStmt(err); }
                                else { count++; resStmt(); }
                            });
                        });
                    } catch (e) {
                        failed = true;
                    }
                });

                Promise.all(promises).then(() => {
                    stmt.finalize((fe) => {
                        if (fe || failed) {
                            db.run('ROLLBACK');
                            reject(fe || new Error('Failed to insert'));
                        } else {
                            db.run('COMMIT');
                            resolve();
                        }
                    });
                });
            });
        });

        db.close();
        return { created: count };

    } catch (err) {
        console.error('MRP Run Error:', err);
        try { db.close(); } catch (e) { }
        throw err;
    }
};

module.exports = {
    runMRP,
    getBomItems,
    getBomForMaterial,
    getLeadTime,
    explodeBOM
};
