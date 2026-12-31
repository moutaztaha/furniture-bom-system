const { getPostgresPool } = require('./database/init');
const pool = getPostgresPool();

async function test() {
    try {
        const query = `
        SELECT 
            pb.id,
            pb.name,
            pb.description,
            pb.created_at,
            pb.updated_at,
            COALESCE(COUNT(bi.id), 0) as item_count,
            COALESCE(SUM(bi.quantity * (
                SELECT COALESCE(SUM(bom_items.quantity * m.current_cost), 0)
                FROM bom_items 
                LEFT JOIN materials m ON bom_items.material_id = m.id
                WHERE bom_items.bom_model_id = bi.bom_model_id
            )), 0) as total_cost
        FROM product_bundles pb
        LEFT JOIN bundle_items bi ON pb.id = bi.bundle_id
        WHERE pb.is_active = 1
        GROUP BY pb.id, pb.name, pb.description, pb.created_at, pb.updated_at
        ORDER BY pb.created_at DESC
        `;
        const result = await pool.query(query);
        console.log('Success:', result.rows);
    } catch (e) {
        console.error('Error:', e);
    } finally {
        process.exit(0);
    }
}
test();
