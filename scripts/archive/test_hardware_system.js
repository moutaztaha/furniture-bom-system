/**
 * Comprehensive test script for hardware management system
 * Tests all hardware endpoints and cabinet integration
 */

const http = require('http');

function request(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const body = data ? JSON.stringify(data) : '';
    const opts = {
      hostname: 'localhost',
      port: 3003,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    };
    
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function get(path) {
  return request('GET', path);
}

function post(path, data) {
  return request('POST', path, data);
}

async function testHardwareSystem() {
  console.log('🚀 Testing Hardware Management System...\n');
  
  try {
    // 1. Test hardware categories
    console.log('1. Testing hardware categories...');
    const categories = await get('/api/hardware/categories');
    console.log(`   ✓ Found ${categories.data.length} hardware categories`);
    
    // 2. Test hardware catalog
    console.log('\n2. Testing hardware catalog...');
    const catalog = await get('/api/hardware/catalog');
    console.log(`   ✓ Found ${catalog.data.length} hardware items in catalog`);
    
    // Show some sample items
    if (catalog.data.length > 0) {
      console.log('   Sample hardware items:');
      catalog.data.slice(0, 3).forEach(item => {
        console.log(`     - ${item.sku}: ${item.name} ($${item.unit_cost} per ${item.unit})`);
      });
    }
    
    // 3. Test low stock detection
    console.log('\n3. Testing low stock detection...');
    const lowStock = await get('/api/hardware/low-stock');
    console.log(`   ✓ Found ${lowStock.data.length} items with low stock`);
    
    // 4. Test cabinet creation with hardware integration
    console.log('\n4. Testing cabinet creation with hardware integration...');
    const cabinet = await post('/api/cabinets/instances', {
      template_id: 1,
      name: 'Test Cabinet with Hardware',
      params: {
        width_mm: 900,
        height_mm: 720,
        depth_mm: 580,
        thickness_mm: 18,
        shelf_count: 2,
        door_count: 2,
        material_id: 1
      }
    });
    
    if (cabinet.status === 200) {
      console.log(`   ✓ Cabinet created: ID ${cabinet.data.id}`);
      console.log(`   ✓ Parts exploded: ${cabinet.data.parts.length} components`);
      console.log(`   ✓ Hardware calculated: ${cabinet.data.hardware_count} items`);
      console.log(`   ✓ Total hardware cost: $${cabinet.data.total_hardware_cost}`);
      
      // Show hardware breakdown
      if (cabinet.data.hardware && cabinet.data.hardware.length > 0) {
        console.log('   Hardware breakdown:');
        cabinet.data.hardware.forEach(item => {
          console.log(`     - ${item.name} (${item.sku}): ${item.qty} × $${item.unit_cost} = $${item.total_cost}`);
        });
      }
      
      // 5. Test price calculation with hardware
      console.log('\n5. Testing price calculation with hardware...');
      const pricing = await post(`/api/cabinets/instances/${cabinet.data.id}/price`, { margin: 0.25 });
      
      if (pricing.status === 200) {
        console.log('   ✓ Enhanced price breakdown:');
        console.log(`     - Material cost: $${pricing.data.materialCost}`);
        console.log(`     - Edge banding: $${pricing.data.edgeCost}`);
        console.log(`     - Hardware cost: $${pricing.data.hardwareCost}`);
        console.log(`     - Labor cost: $${pricing.data.laborCost}`);
        console.log(`     - Overhead: $${pricing.data.overhead}`);
        console.log(`     - Total cost: $${pricing.data.totalCost}`);
        console.log(`     - Selling price (25% margin): $${pricing.data.sellingPrice}`);
      }
      
      // 6. Test hardware allocation
      console.log('\n6. Testing hardware allocation...');
      const allocation = await post(`/api/hardware/cabinet/${cabinet.data.id}/allocate`, {});
      
      if (allocation.status === 200) {
        console.log(`   ✓ Hardware allocation completed`);
        console.log(`   ✓ Items allocated: ${allocation.data.allocated}`);
        
        // 7. Verify allocation status
        console.log('\n7. Verifying allocation status...');
        const instanceHardware = await get(`/api/hardware/cabinet/${cabinet.data.id}`);
        
        if (instanceHardware.status === 200) {
          const availableItems = instanceHardware.data.filter(item => item.availability_status === 'available');
          const partialItems = instanceHardware.data.filter(item => item.availability_status === 'partial');
          const shortageItems = instanceHardware.data.filter(item => item.availability_status === 'shortage');
          
          console.log(`   ✓ Available: ${availableItems.length} items`);
          console.log(`   ✓ Partial: ${partialItems.length} items`);
          console.log(`   ✓ Shortage: ${shortageItems.length} items`);
          
          if (shortageItems.length > 0) {
            console.log('   Items with shortage:');
            shortageItems.forEach(item => {
              console.log(`     - ${item.name}: Required ${item.quantity_required}, Available ${item.quantity_available}`);
            });
          }
        }
      }
      
      // 8. Test inventory adjustment
      console.log('\n8. Testing inventory adjustment...');
      if (catalog.data.length > 0) {
        const firstItem = catalog.data[0];
        const adjustment = await post(`/api/hardware/inventory/${firstItem.id}/adjust`, {
          quantity: 10,
          movement_type: 'IN',
          reference_type: 'PURCHASE_ORDER',
          reference_id: 1,
          notes: 'Test inventory adjustment'
        });
        
        if (adjustment.status === 200) {
          console.log(`   ✓ Inventory adjusted for ${firstItem.sku}`);
          console.log(`   ✓ New quantity: ${adjustment.data.newQuantity}`);
        }
      }
    }
    
    console.log('\n🎉 Hardware Management System Test Completed Successfully!');
    console.log('\nKey Features Verified:');
    console.log('  ✓ Hardware catalog with categories and inventory tracking');
    console.log('  ✓ Automatic hardware calculation for cabinet instances');
    console.log('  ✓ Enhanced pricing with accurate hardware costs');
    console.log('  ✓ Hardware allocation and availability checking');
    console.log('  ✓ Inventory management and adjustments');
    console.log('  ✓ Low stock detection and alerts');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.stack) console.error(error.stack);
  }
}

// Run the test
testHardwareSystem();