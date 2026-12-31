const axios = require('axios');

const API_BASE = 'http://localhost:3003/api/edge-banding';

async function testEdgeBandingSystem() {
  console.log('🧪 Starting Edge Banding System Tests...\n');

  try {
    // Test 1: Get all edge banding materials
    console.log('1️⃣ Testing: Get all edge banding materials');
    const materialsResponse = await axios.get(`${API_BASE}/materials`);
    console.log(`✅ Found ${materialsResponse.data.length} materials`);
    console.log('Sample materials:', materialsResponse.data.slice(0, 2).map(m => ({
      code: m.material_code,
      name: m.name,
      type: m.type,
      width: m.width_mm,
      cost: m.unit_cost_per_meter
    })));

    // Test 2: Get specific material
    console.log('\n2️⃣ Testing: Get specific material');
    const materialResponse = await axios.get(`${API_BASE}/materials/1`);
    console.log('✅ Material details:', {
      code: materialResponse.data.material_code,
      name: materialResponse.data.name,
      type: materialResponse.data.type,
      cost: materialResponse.data.unit_cost_per_meter
    });

    // Test 3: Test cutting optimization
    console.log('\n3️⃣ Testing: Cutting optimization algorithm');
    const optimizationData = {
      material_id: 1,
      required_cuts: [
        { length: 2.4, quantity: 3 },  // 3 pieces of 2.4m
        { length: 1.8, quantity: 2 },  // 2 pieces of 1.8m
        { length: 1.2, quantity: 4 }   // 4 pieces of 1.2m
      ],
      stock_length: 50 // 50m rolls
    };
    
    const optimizationResponse = await axios.post(`${API_BASE}/optimize-cutting`, optimizationData);
    console.log('✅ Optimization results:');
    console.log(`   Total stock needed: ${optimizationResponse.data.total_stock_needed} rolls`);
    console.log(`   Total used: ${optimizationResponse.data.total_used_meters}m`);
    console.log(`   Total waste: ${optimizationResponse.data.total_waste_meters}m`);
    console.log(`   Efficiency: ${optimizationResponse.data.overall_efficiency}%`);
    
    // Show cutting patterns
    console.log('   Cutting patterns:');
    optimizationResponse.data.patterns.forEach((pattern, index) => {
      console.log(`   Pattern ${index + 1}: ${pattern.cuts.map(c => `${c.quantity}×${c.length}m`).join(', ')}`);
      console.log(`     Efficiency: ${pattern.efficiency_percentage}%`);
    });

    // Test 4: Test cabinet edge banding calculation
    console.log('\n4️⃣ Testing: Cabinet edge banding calculation');
    const cabinetParams = {
      width_mm: 800,
      height_mm: 720,
      depth_mm: 560,
      shelf_count: 2,
      door_count: 2,
      thickness_mm: 18
    };
    
    const cabinetCalculationResponse = await axios.post(`${API_BASE}/cabinet/1/calculate`, {
      params: cabinetParams
    });
    
    console.log('✅ Cabinet edge banding calculation:');
    cabinetCalculationResponse.data.forEach(material => {
      console.log(`   Material: ${material.material_name}`);
      console.log(`   Stock needed: ${material.total_stock_needed} rolls`);
      console.log(`   Total used: ${material.total_used_meters}m`);
      console.log(`   Efficiency: ${material.overall_efficiency}%`);
    });

    // Test 5: Add inventory
    console.log('\n5️⃣ Testing: Add inventory');
    const inventoryData = {
      material_id: 1,
      roll_number: 'ROLL-TEST-001',
      initial_length_meters: 50,
      location: 'Warehouse A-1',
      received_date: '2024-11-22',
      batch_number: 'BATCH-2024-001',
      notes: 'Test inventory addition'
    };
    
    const inventoryResponse = await axios.post(`${API_BASE}/inventory`, inventoryData);
    console.log('✅ Inventory added:', inventoryResponse.data);

    // Test 6: Get inventory by material
    console.log('\n6️⃣ Testing: Get inventory by material');
    const inventoryByMaterialResponse = await axios.get(`${API_BASE}/materials/1/inventory`);
    console.log(`✅ Found ${inventoryByMaterialResponse.data.length} inventory items`);
    console.log('Sample inventory:', inventoryByMaterialResponse.data.slice(0, 2).map(inv => ({
      roll_number: inv.roll_number,
      available: inv.available_length_meters,
      used: inv.used_length_meters
    })));

    // Test 7: Check low stock materials
    console.log('\n7️⃣ Testing: Low stock check');
    const lowStockResponse = await axios.get(`${API_BASE}/low-stock`);
    console.log(`✅ Found ${lowStockResponse.data.length} materials with low stock`);
    if (lowStockResponse.data.length > 0) {
      console.log('Low stock materials:', lowStockResponse.data.map(m => ({
        code: m.material_code,
        name: m.name,
        available: m.total_available,
        min_stock: m.min_stock_meters
      })));
    }

    // Test 8: Record usage
    console.log('\n8️⃣ Testing: Record edge banding usage');
    const usageData = {
      inventory_id: 1,
      cabinet_instance_id: 1,
      part_type: 'side_panel',
      part_dimensions: JSON.stringify({ length: 800, width: 560 }),
      used_length_meters: 1.6,
      waste_length_meters: 0.1,
      operator: 'Test Operator',
      notes: 'Test usage recording'
    };
    
    const usageResponse = await axios.post(`${API_BASE}/usage`, usageData);
    console.log('✅ Usage recorded:', usageResponse.data);

    // Test 9: Check material availability after usage
    console.log('\n9️⃣ Testing: Material availability after usage');
    const availabilityResponse = await axios.get(`${API_BASE}/materials/1/availability`);
    console.log('✅ Material availability:', {
      material: availabilityResponse.data.material_code,
      total_available: availabilityResponse.data.total_available,
      roll_count: availabilityResponse.data.roll_count
    });

    // Test 10: Analytics
    console.log('\n🔟 Testing: Usage analytics');
    const analyticsResponse = await axios.get(`${API_BASE}/analytics/usage`, {
      params: {
        date_from: '2024-11-01',
        date_to: '2024-11-30'
      }
    });
    console.log(`✅ Found analytics data for ${analyticsResponse.data.length} materials`);
    if (analyticsResponse.data.length > 0) {
      console.log('Analytics sample:', analyticsResponse.data.slice(0, 2).map(a => ({
        material: a.material_code,
        total_cuts: a.total_cuts,
        total_used: a.total_used_meters,
        avg_efficiency: a.avg_efficiency
      })));
    }

    console.log('\n🎉 All Edge Banding System tests completed successfully!');
    
    // Summary
    console.log('\n📊 Test Summary:');
    console.log('✅ Material catalog management');
    console.log('✅ Cutting optimization algorithms');
    console.log('✅ Cabinet edge banding calculations');
    console.log('✅ Inventory management');
    console.log('✅ Usage tracking');
    console.log('✅ Analytics and reporting');
    
  } catch (error) {
    console.error('❌ Test failed:', error.response?.data || error.message);
    process.exit(1);
  }
}

// Run tests if this script is executed directly
if (require.main === module) {
  testEdgeBandingSystem().catch(console.error);
}

module.exports = { testEdgeBandingSystem };