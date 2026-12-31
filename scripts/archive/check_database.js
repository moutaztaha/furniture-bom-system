const db = require('./database/db');

async function checkDatabase() {
  try {
    console.log('Checking database for cabinet templates...');
    
    // Check if cabinet_templates table exists
    const tableCheck = await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='cabinet_templates'");
    console.log('Table exists:', tableCheck ? 'Yes' : 'No');
    
    if (tableCheck) {
      // Get count of templates
      const count = await db.get("SELECT COUNT(*) as count FROM cabinet_templates");
      console.log('Template count:', count.count);
      
      // Get first few templates
      const templates = await db.all("SELECT * FROM cabinet_templates LIMIT 3");
      console.log('Templates:', templates);
      
      // Check other cabinet tables
      const tables = ['cabinet_instances', 'cabinet_parts', 'hardware', 'edge_banding_materials'];
      for (const table of tables) {
        const tableExists = await db.get(`SELECT name FROM sqlite_master WHERE type='table' AND name='${table}'`);
        if (tableExists) {
          const count = await db.get(`SELECT COUNT(*) as count FROM ${table}`);
          console.log(`${table} count:`, count.count);
        } else {
          console.log(`${table} table does not exist`);
        }
      }
    }
    
    console.log('\n✅ Database check completed!');
  } catch (error) {
    console.error('❌ Database check failed:', error.message);
  }
}

checkDatabase();