const db = require('./database/db');

async function debugInsert() {
  try {
    console.log('Testing single insert...');
    
    // Check table structure
    const tableInfo = await db.all("PRAGMA table_info(edge_banding_materials)");
    console.log('Table columns:', tableInfo.map(col => col.name));
    
    // Try to insert one material
    const material = {
      material_code: 'PVC-23-WHITE', 
      name: 'White PVC Edge Banding', 
      type: 'PVC', 
      width_mm: 23, 
      thickness_mm: 1.0, 
      color_name: 'Pure White', 
      color_code: '#FFFFFF', 
      texture: 'MATTE', 
      unit_cost_per_meter: 0.75 
    };
    
    console.log('Inserting:', material);
    
    const result = await db.run(`
      INSERT INTO edge_banding_materials 
      (material_code, name, type, width_mm, thickness_mm, color_name, color_code, texture, unit_cost_per_meter)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [material.material_code, material.name, material.type, material.width_mm, 
        material.thickness_mm, material.color_name, material.color_code, 
        material.texture, material.unit_cost_per_meter]);
    
    console.log('Insert result:', result);
    
    // Check if it was inserted
    const materials = await db.all('SELECT * FROM edge_banding_materials');
    console.log(`Materials after insert: ${materials?.length || 0}`);
    if (materials && materials.length > 0) {
      console.log('First material:', materials[0]);
    }
    
  } catch (error) {
    console.error('Error:', error);
  }
}

debugInsert();