const db = require('./database/db');

async function debugQuery() {
  try {
    console.log('Testing direct database query...');
    
    const query = `
      SELECT ebm.*, hs.name as supplier_name 
      FROM edge_banding_materials ebm
      LEFT JOIN hardware_suppliers hs ON ebm.supplier_id = hs.id
      WHERE 1=1
      ORDER BY ebm.name
    `;
    
    console.log('Running query:', query);
    const materials = await db.all(query);
    console.log('Materials found:', materials?.length || 0);
    if (materials && materials.length > 0) {
      console.log('First material:', materials[0]);
    }
    
  } catch (error) {
    console.error('Query error:', error);
  }
}

debugQuery();