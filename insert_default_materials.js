const db = require('./database/db');

async function insertDefaultMaterials() {
  try {
    console.log('Inserting default edge banding materials...');
    
    const defaultMaterials = [
      { 
        material_code: 'PVC-23-WHITE', 
        name: 'White PVC Edge Banding', 
        type: 'PVC', 
        width_mm: 23, 
        thickness_mm: 1.0, 
        color_name: 'Pure White', 
        color_code: '#FFFFFF', 
        texture: 'MATTE', 
        unit_cost_per_meter: 0.75 
      },
      { 
        material_code: 'PVC-23-BLACK', 
        name: 'Black PVC Edge Banding', 
        type: 'PVC', 
        width_mm: 23, 
        thickness_mm: 1.0, 
        color_name: 'Jet Black', 
        color_code: '#000000', 
        texture: 'MATTE', 
        unit_cost_per_meter: 0.75 
      },
      { 
        material_code: 'PVC-23-WALNUT', 
        name: 'Walnut Wood Grain PVC', 
        type: 'PVC', 
        width_mm: 23, 
        thickness_mm: 1.0, 
        color_name: 'Walnut', 
        color_code: '#8B4513', 
        texture: 'WOOD_GRAIN', 
        unit_cost_per_meter: 1.25 
      },
      { 
        material_code: 'ABS-23-WHITE', 
        name: 'White ABS Edge Banding', 
        type: 'ABS', 
        width_mm: 23, 
        thickness_mm: 1.0, 
        color_name: 'White', 
        color_code: '#F5F5F5', 
        texture: 'MATTE', 
        unit_cost_per_meter: 0.85 
      },
      { 
        material_code: 'WOOD-20-OAK', 
        name: 'Oak Wood Edge Banding', 
        type: 'WOOD', 
        width_mm: 20, 
        thickness_mm: 0.6, 
        color_name: 'Natural Oak', 
        color_code: '#DEB887', 
        texture: 'WOOD_GRAIN', 
        unit_cost_per_meter: 2.50 
      }
    ];

    for (const material of defaultMaterials) {
      await db.run(`
        INSERT OR IGNORE INTO edge_banding_materials 
        (material_code, name, type, width_mm, thickness_mm, color_name, color_code, texture, unit_cost_per_meter)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [material.material_code, material.name, material.type, material.width_mm, 
          material.thickness_mm, material.color_name, material.color_code, 
          material.texture, material.unit_cost_per_meter]);
      
      console.log(`Inserted material: ${material.material_code}`);
    }

    console.log('✅ Default materials inserted successfully');
    
    // Verify insertion
    const materials = await db.all('SELECT * FROM edge_banding_materials');
    console.log(`Total materials in database: ${materials?.length || 0}`);
    
  } catch (error) {
    console.error('Error inserting materials:', error);
  }
}

insertDefaultMaterials();