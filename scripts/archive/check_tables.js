const db = require('./database/db');

async function checkTables() {
  try {
    // Check all tables
    const allTables = await db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
    console.log('All tables:', allTables.map(t => t.name));
    
    // Check for cabinet-related tables
    const cabinetTables = await db.all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%cabinet%'");
    console.log('Cabinet tables:', cabinetTables.map(t => t.name));
    
    // Check for hardware tables
    const hardwareTables = await db.all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%hardware%'");
    console.log('Hardware tables:', hardwareTables.map(t => t.name));
    
    // Check for edge banding tables
    const edgeTables = await db.all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%edge%'");
    console.log('Edge banding tables:', edgeTables.map(t => t.name));
    
    // Check existing BOM models
    const bomModels = await db.all("SELECT * FROM bom_models LIMIT 5");
    console.log('BOM models sample:', bomModels);
    
  } catch (error) {
    console.error('Error checking tables:', error);
  }
}

checkTables();