/**
 * Enhanced Cabinet Explosion Service with Hardware Integration
 * Integrates with hardware management system for accurate hardware calculations
 */

const db = require('../database/db');
const HardwareService = require('./hardwareService');
const EdgeBandingService = require('./edgeBandingService');

/**
 * Enhanced explosion of parametric cabinet into parts and hardware
 * @param {Object} p - cabinet parameters
 * @returns {Object} { parts: [], hardware: [], total_hardware_cost: number }
 */
function explodeCabinetEnhanced(p) {
  const parts = [];
  const hardware = [];
  const edgeBanding = [];
  const w = Number(p.width_mm);
  const h = Number(p.height_mm);
  const d = Number(p.depth_mm);
  const t = Number(p.thickness_mm || 18);
  const shelves = Number(p.shelf_count || 1);
  const mat = Number(p.material_id);
  const doors = Number(p.door_count || 1);

  // Panel parts (same as original)
  parts.push({ part_type: 'side', material_id: mat, qty: 2, width_mm: d, height_mm: h, thickness_mm: t });
  parts.push({ part_type: 'top', material_id: mat, qty: 1, width_mm: w, height_mm: d, thickness_mm: t });
  parts.push({ part_type: 'bottom', material_id: mat, qty: 1, width_mm: w, height_mm: d, thickness_mm: t });
  parts.push({ part_type: 'back', material_id: p.back_material_id || mat, qty: 1, width_mm: w, height_mm: h, thickness_mm: p.back_thickness_mm || t });
  
  // Shelves
  for (let i = 0; i < shelves; i++) {
    parts.push({ part_type: 'shelf', material_id: mat, qty: 1, width_mm: w, height_mm: d, thickness_mm: t });
  }
  
  // Doors
  const doorW = Math.floor(w / doors);
  for (let i = 0; i < doors; i++) {
    parts.push({ part_type: 'door', material_id: p.door_material_id || mat, qty: 1, width_mm: doorW, height_mm: h, thickness_mm: p.door_thickness_mm || t });
  }

  // Enhanced hardware calculation
  const hardwareItems = calculateCabinetHardware(p);
  hardware.push(...hardwareItems);

  // Calculate edge banding requirements
  const edgeBandingItems = calculateEdgeBandingRequirements(p);
  edgeBanding.push(...edgeBandingItems);

  return { parts, hardware, edgeBanding };
}

/**
 * Calculate cabinet hardware requirements based on parameters
 * @param {Object} params - cabinet parameters
 * @returns {Array} hardware items
 */
function calculateCabinetHardware(params) {
  const hardware = [];
  const doors = Number(params.door_count || 1);
  const shelves = Number(params.shelf_count || 1);
  const width = Number(params.width_mm);
  const height = Number(params.height_mm);
  const depth = Number(params.depth_mm);

  // Standard hardware requirements based on cabinet configuration
  
  // Hinges - 2 per door for standard cabinets
  if (doors > 0) {
    hardware.push({
      part_type: 'hinge',
      sku: 'HINGE-001',
      name: 'Concealed Hinge 110°',
      qty: doors * 2,
      unit: 'piece',
      unit_cost: 2.50,
      total_cost: doors * 2 * 2.50,
      application_notes: 'Standard concealed hinge for cabinet doors'
    });
  }

  // Handles - 1 per door
  if (doors > 0) {
    hardware.push({
      part_type: 'handle',
      sku: 'HANDLE-001',
      name: 'Modern Bar Handle 160mm',
      qty: doors,
      unit: 'piece',
      unit_cost: 4.75,
      total_cost: doors * 4.75,
      application_notes: 'Modern bar handle for cabinet doors'
    });
  }

  // Shelf pins - 4 per shelf (2 per side)
  if (shelves > 0) {
    hardware.push({
      part_type: 'shelf_pin',
      sku: 'SHELF-001',
      name: 'Shelf Pin 5mm',
      qty: shelves * 4,
      unit: 'piece',
      unit_cost: 0.15,
      total_cost: shelves * 4 * 0.15,
      application_notes: 'Shelf support pins for adjustable shelves'
    });
  }

  // Connectors - cam locks for assembly (estimate based on cabinet size)
  const connectorCount = Math.ceil((width + height + depth) / 300); // Rough estimate
  if (connectorCount > 0) {
    hardware.push({
      part_type: 'connector',
      sku: 'CONNECT-001',
      name: 'Cam Lock Connector',
      qty: connectorCount * 4,
      unit: 'piece',
      unit_cost: 0.35,
      total_cost: connectorCount * 4 * 0.35,
      application_notes: 'Cam lock connectors for cabinet assembly'
    });
  }

  // Levelers - 4 per cabinet base
  hardware.push({
    part_type: 'leveler',
    sku: 'LEVELER-001',
    name: 'Adjustable Leveler',
    qty: 4,
    unit: 'piece',
    unit_cost: 1.25,
    total_cost: 4 * 1.25,
    application_notes: 'Adjustable levelers for cabinet base'
  });

  // Screws - confirmat screws for panel assembly
  const screwCount = Math.ceil((width * height * depth) / 1000000 * 20); // Rough estimate
  if (screwCount > 0) {
    hardware.push({
      part_type: 'screw',
      sku: 'SCREW-001',
      name: 'Confirmat Screw 50mm',
      qty: screwCount,
      unit: 'piece',
      unit_cost: 0.08,
      total_cost: screwCount * 0.08,
      application_notes: 'Confirmat screws for panel assembly'
    });
  }

  return hardware;
}

/**
 * Calculate edge banding requirements for cabinet parts
 * @param {Object} params - cabinet parameters
 * @returns {Array} edge banding items
 */
function calculateEdgeBandingRequirements(params) {
  const edgeBanding = [];
  const w = Number(params.width_mm);
  const h = Number(params.height_mm);
  const d = Number(params.depth_mm);
  const shelves = Number(params.shelf_count || 1);
  const doors = Number(params.door_count || 1);
  const doorW = Math.floor(w / doors);

  // Default edge banding material (can be overridden by template requirements)
  const defaultMaterial = {
    material_id: 1, // Default to white PVC
    material_code: 'PVC-23-WHITE',
    material_name: 'White PVC Edge Banding',
    width_mm: 23,
    thickness_mm: 1.0,
    unit_cost_per_meter: 0.75
  };

  // Side panels - edge banding on visible edges
  // Long edges (height) are visible, short edges (depth) may be visible
  const sidePanelLongEdge = h / 1000; // meters
  const sidePanelShortEdge = d / 1000; // meters
  
  edgeBanding.push({
    part_type: 'side_panel',
    part_name: 'Side Panel',
    edge_type: 'long_edges',
    ...defaultMaterial,
    qty: 2, // 2 side panels
    length_per_piece: sidePanelLongEdge,
    total_length: sidePanelLongEdge * 2 * 2, // 2 panels × 2 long edges each
    total_cost: sidePanelLongEdge * 2 * 2 * defaultMaterial.unit_cost_per_meter,
    notes: 'Visible long edges of side panels'
  });

  // Top/Bottom panels - edge banding on visible edges
  const topBottomLongEdge = w / 1000; // meters
  const topBottomShortEdge = d / 1000; // meters
  
  edgeBanding.push({
    part_type: 'top_bottom_panel',
    part_name: 'Top/Bottom Panel',
    edge_type: 'long_edges',
    ...defaultMaterial,
    qty: 2, // top and bottom
    length_per_piece: topBottomLongEdge,
    total_length: topBottomLongEdge * 2, // front edge only (visible)
    total_cost: topBottomLongEdge * 2 * defaultMaterial.unit_cost_per_meter,
    notes: 'Visible front edge of top/bottom panels'
  });

  // Shelves - edge banding on visible edges
  if (shelves > 0) {
    edgeBanding.push({
      part_type: 'shelf',
      part_name: 'Shelf',
      edge_type: 'long_edges',
      ...defaultMaterial,
      qty: shelves,
      length_per_piece: topBottomLongEdge,
      total_length: topBottomLongEdge * shelves, // front edge only (visible)
      total_cost: topBottomLongEdge * shelves * defaultMaterial.unit_cost_per_meter,
      notes: 'Visible front edge of shelves'
    });
  }

  // Doors - edge banding on all edges (if not pre-finished)
  if (doors > 0) {
    const doorPerimeter = ((doorW + h) * 2) / 1000; // meters
    
    edgeBanding.push({
      part_type: 'door',
      part_name: 'Door',
      edge_type: 'all_edges',
      ...defaultMaterial,
      qty: doors,
      length_per_piece: doorPerimeter,
      total_length: doorPerimeter * doors,
      total_cost: doorPerimeter * doors * defaultMaterial.unit_cost_per_meter,
      notes: 'All edges of doors (if not pre-finished)'
    });
  }

  // Back panel - usually no edge banding (hidden)
  // But add minimal for edge protection if specified
  if (params.edge_band_back === true) {
    const backPerimeter = ((w + h) * 2) / 1000; // meters
    
    edgeBanding.push({
      part_type: 'back_panel',
      part_name: 'Back Panel',
      edge_type: 'all_edges',
      ...defaultMaterial,
      qty: 1,
      length_per_piece: backPerimeter,
      total_length: backPerimeter,
      total_cost: backPerimeter * defaultMaterial.unit_cost_per_meter,
      notes: 'Edge protection for back panel'
    });
  }

  return edgeBanding;
}

/**
 * Enhanced cost breakdown with hardware and edge banding integration
 * @param {Object} params - cabinet parameters
 * @param {number} margin - profit margin
 * @returns {Object} complete cost breakdown
 */
async function computePriceBreakdownEnhanced(params, margin = 0.2) {
  const { parts, hardware, edgeBanding } = explodeCabinetEnhanced(params);

  // Get actual hardware costs from database if available
  let hardwareCost = 0;
  for (const item of hardware) {
    try {
      const dbHardware = await new Promise((resolve, reject) => {
        db.get('SELECT unit_cost FROM hardware_catalog WHERE sku = ? AND is_active = 1', 
          [item.sku], (err, row) => {
            if (err) return reject(err);
            resolve(row);
          });
      });
      
      if (dbHardware) {
        item.unit_cost = dbHardware.unit_cost;
        item.total_cost = item.qty * dbHardware.unit_cost;
      }
      hardwareCost += item.total_cost;
    } catch (error) {
      console.error(`Error fetching hardware cost for ${item.sku}:`, error);
      hardwareCost += item.total_cost; // Use default cost
    }
  }

  // Calculate edge banding cost from detailed requirements
  let edgeBandingCost = 0;
  for (const item of edgeBanding) {
    // Try to get actual material cost from database
    try {
      const dbMaterial = await new Promise((resolve, reject) => {
        db.get('SELECT unit_cost_per_meter FROM edge_banding_materials WHERE id = ?', 
          [item.material_id], (err, row) => {
            if (err) return reject(err);
            resolve(row);
          });
      });
      
      if (dbMaterial) {
        item.unit_cost_per_meter = dbMaterial.unit_cost_per_meter;
        item.total_cost = item.total_length * dbMaterial.unit_cost_per_meter;
      }
      edgeBandingCost += item.total_cost;
    } catch (error) {
      console.error(`Error fetching edge banding cost for material ${item.material_id}:`, error);
      edgeBandingCost += item.total_cost; // Use default cost
    }
  }

  // Material costs (same as original)
  const materialPriceM2 = 40;
  const laborRateHr = 15;
  const overheadPct = 0.12;

  // Panel material cost
  let materialCost = 0;
  parts.filter(p => p.width_mm > 0).forEach(p => {
    const areaM2 = (p.width_mm * p.height_mm * p.qty) / 1e6;
    materialCost += areaM2 * materialPriceM2;
  });
  materialCost = Number(materialCost.toFixed(2));

  // Labor (enhanced to include hardware installation and edge banding time)
  const baseLaborHrs = 0.7;
  const hardwareLaborHrs = hardware.reduce((total, item) => total + (item.qty * 0.02), 0); // 0.02 hrs per hardware piece
  const edgeBandingLaborHrs = edgeBanding.reduce((total, item) => total + (item.total_length * 0.1), 0); // 0.1 hrs per meter of edge banding
  const totalLaborHrs = baseLaborHrs + hardwareLaborHrs + edgeBandingLaborHrs;
  const laborCost = Number((totalLaborHrs * laborRateHr).toFixed(2));

  // Subtotal
  const subtotal = materialCost + edgeBandingCost + hardwareCost + laborCost;

  // Overhead
  const overhead = Number((subtotal * overheadPct).toFixed(2));

  // Total cost
  const totalCost = Number((subtotal + overhead).toFixed(2));

  // Selling price
  const sellingPrice = Number((totalCost * (1 + margin)).toFixed(2));

  return {
    materialCost,
    edgeBandingCost: Number(edgeBandingCost.toFixed(2)),
    hardwareCost: Number(hardwareCost.toFixed(2)),
    laborCost,
    overhead,
    totalCost,
    sellingPrice,
    margin: (margin * 100).toFixed(0) + '%',
    hardware, // Include detailed hardware list
    edgeBanding, // Include detailed edge banding list
    parts // Include detailed parts list
  };
}

/**
 * Get hardware requirements for cabinet instance from database
 * @param {number} instanceId - cabinet instance ID
 * @param {number} templateId - template ID
 * @param {Object} params - cabinet parameters
 * @returns {Object} hardware requirements and costs
 */
async function getCabinetHardwareRequirements(instanceId, templateId, params) {
  try {
    // First try to get from database template requirements
    const dbRequirements = await HardwareService.calculateHardwareRequirements(instanceId, templateId, params);
    
    if (dbRequirements.hardware && dbRequirements.hardware.length > 0) {
      return dbRequirements;
    }
    
    // Fallback to standard calculation if no template requirements found
    const standardHardware = calculateCabinetHardware(params);
    const totalCost = standardHardware.reduce((sum, item) => sum + item.total_cost, 0);
    
    return {
      hardware: standardHardware,
      total_cost: totalCost
    };
  } catch (error) {
    console.error('Error getting cabinet hardware requirements:', error);
    // Fallback to standard calculation
    const standardHardware = calculateCabinetHardware(params);
    const totalCost = standardHardware.reduce((sum, item) => sum + item.total_cost, 0);
    
    return {
      hardware: standardHardware,
      total_cost: totalCost
    };
  }
}

module.exports = { 
  explodeCabinetEnhanced, 
  computePriceBreakdownEnhanced, 
  calculateCabinetHardware,
  calculateEdgeBandingRequirements,
  getCabinetHardwareRequirements 
};