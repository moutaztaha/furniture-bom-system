const EdgeBandingService = require('./services/edgeBandingService');

async function debugService() {
  try {
    console.log('Testing EdgeBandingService...');
    
    const materials = await EdgeBandingService.getAllMaterials();
    console.log('Materials from service:', materials?.length || 0);
    if (materials && materials.length > 0) {
      console.log('First material:', materials[0]);
    }
    
  } catch (error) {
    console.error('Service error:', error);
  }
}

debugService();