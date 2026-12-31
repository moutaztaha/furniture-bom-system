const { getDatabase } = require('../database/init');

async function inspectBom() {
    const db = await getDatabase();

    // Get the BOM ID
    const bomName = 'Giza 55 - Vanity';
    const bom = await new Promise(resolve => {
        db.get('SELECT * FROM bom_models WHERE name = ?', [bomName], (err, row) => resolve(row));
    });

    if (!bom) {
        console.log(`BOM '${bomName}' not found.`);
        return;
    }

    console.log(`BOM: ${bom.name}, Total Cost in DB: ${bom.total_cost}`);

    // Get items
    const query = `
        SELECT 
            bi.quantity,
            m.name as material_name,
            m.code,
            m.consumption_unit,
            m.current_cost,
            (bi.quantity * m.current_cost) as line_total
        FROM bom_items bi
        JOIN materials m ON bi.material_id = m.id
        WHERE bi.bom_model_id = ?
    `;

    db.all(query, [bom.id], (err, rows) => {
        if (err) {
            console.error(err);
            return;
        }

        console.log('Items:');
        let calculatedTotal = 0;
        rows.forEach(row => {
            console.log(`${row.code} | ${row.material_name} | Qty: ${row.quantity.toFixed(4)} ${row.consumption_unit} | UnitCost: ${row.current_cost} | Total: ${row.line_total.toFixed(2)}`);
            calculatedTotal += row.line_total;
        });

        console.log('------------------------------------------------');
        console.log(`Sum of Line Totals: ${calculatedTotal.toFixed(2)}`);
    });
}

inspectBom();
