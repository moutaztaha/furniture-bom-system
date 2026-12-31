const db = require('./database/db');

async function checkCabinetData() {
  try {
    // Check cabinet templates
    const templates = await db.all("SELECT * FROM cabinet_templates LIMIT 10");
    console.log('Cabinet Templates:', templates);
    
    // Check cabinet instances
    const instances = await db.all("SELECT * FROM cabinet_instances LIMIT 5");
    console.log('Cabinet Instances:', instances);
    
    // Check hardware catalog
    const hardware = await db.all("SELECT * FROM hardware_catalog LIMIT 5");
    console.log('Hardware Catalog:', hardware);
    
    // Check edge banding materials
    const edgeMaterials = await db.all("SELECT * FROM edge_banding_materials LIMIT 5");
    console.log('Edge Banding Materials:', edgeMaterials);
    
    // Check assembly instructions
    const assemblyInstructions = await db.all("SELECT * FROM cabinet_assembly_instructions LIMIT 3");
    console.log('Assembly Instructions:', assemblyInstructions);
    
  } catch (error) {
    console.error('Error checking cabinet data:', error);
  }
}

checkCabinetData();