const db = require('./database/db');

async function debugSimpleQuery() {
  try {
    console.log('Testing simple query...');
    
    const materials = await db.all('SELECT * FROM edge_banding_materials');
    console.log('Materials found:', materials?.length || 0);
    if (materials && materials.length > 0) {
      console.log('First material:', materials[0]);
    }
    
  } catch (error) {
    console.error('Query error:', error);
  }
}

debugSimpleQuery();