const db = require('../database/db');

class EdgeBandingService {
  
  // Material management
  static async getAllMaterials(filters = {}) {
    let query = `
      SELECT ebm.*, hs.name as supplier_name 
      FROM edge_banding_materials ebm
      LEFT JOIN hardware_suppliers hs ON ebm.supplier_id = hs.id
      WHERE 1=1
    `;
    const params = [];

    if (filters.type) {
      query += ' AND ebm.type = ?';
      params.push(filters.type);
    }
    if (filters.color_name) {
      query += ' AND ebm.color_name LIKE ?';
      params.push(`%${filters.color_name}%`);
    }
    if (filters.width_mm) {
      query += ' AND ebm.width_mm = ?';
      params.push(filters.width_mm);
    }

    query += ' ORDER BY ebm.name';
    return db.all(query, params);
  }

  static async getMaterialById(id) {
    const query = `
      SELECT ebm.*, hs.name as supplier_name 
      FROM edge_banding_materials ebm
      LEFT JOIN hardware_suppliers hs ON ebm.supplier_id = hs.id
      WHERE ebm.id = ?
    `;
    return db.get(query, [id]);
  }

  static async createMaterial(materialData) {
    const {
      material_code, name, type, width_mm, thickness_mm,
      color_name, color_code, texture, unit_cost_per_meter,
      stock_length_meters, min_stock_meters, supplier_id
    } = materialData;

    const query = `
      INSERT INTO edge_banding_materials 
      (material_code, name, type, width_mm, thickness_mm, color_name, color_code, 
       texture, unit_cost_per_meter, stock_length_meters, min_stock_meters, supplier_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const result = await db.run(query, [
      material_code, name, type, width_mm, thickness_mm,
      color_name, color_code, texture, unit_cost_per_meter,
      stock_length_meters, min_stock_meters, supplier_id
    ]);
    
    return this.getMaterialById(result.lastID);
  }

  // Inventory management
  static async getInventoryByMaterial(materialId) {
    const query = `
      SELECT ebi.*, ebm.material_code, ebm.name as material_name
      FROM edge_banding_inventory ebi
      JOIN edge_banding_materials ebm ON ebi.material_id = ebm.id
      WHERE ebi.material_id = ?
      ORDER BY ebi.available_length_meters DESC
    `;
    return db.all(query, [materialId]);
  }

  static async addInventory(inventoryData) {
    const {
      material_id, roll_number, initial_length_meters,
      location, received_date, expiry_date, batch_number, notes
    } = inventoryData;

    const query = `
      INSERT INTO edge_banding_inventory 
      (material_id, roll_number, initial_length_meters, available_length_meters,
       location, received_date, expiry_date, batch_number, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const result = await db.run(query, [
      material_id, roll_number, initial_length_meters, initial_length_meters,
      location, received_date, expiry_date, batch_number, notes
    ]);
    
    return result.lastID;
  }

  static async getLowStockMaterials() {
    const query = `
      SELECT ebm.*, 
             COALESCE(SUM(ebi.available_length_meters), 0) as total_available,
             ebm.min_stock_meters
      FROM edge_banding_materials ebm
      LEFT JOIN edge_banding_inventory ebi ON ebm.id = ebi.material_id
      GROUP BY ebm.id
      HAVING total_available <= ebm.min_stock_meters
      ORDER BY total_available ASC
    `;
    return db.all(query);
  }

  // Cutting optimization
  static async optimizeCuttingPattern(materialId, requiredCuts, stockLength = 50) {
    // Get material info
    const material = await this.getMaterialById(materialId);
    if (!material) throw new Error('Material not found');

    // Sort cuts by length (descending) for better optimization
    const sortedCuts = [...requiredCuts].sort((a, b) => b.length - a.length);
    
    const patterns = [];
    let remainingCuts = [...sortedCuts];
    
    // Generate cutting patterns using First Fit Decreasing algorithm
    while (remainingCuts.length > 0) {
      const pattern = this.generateCuttingPattern(remainingCuts, stockLength);
      if (pattern.cuts.length === 0) break;
      
      patterns.push(pattern);
      
      // Remove cuts that have been satisfied
      pattern.cuts.forEach(cut => {
        const originalCut = remainingCuts.find(c => c.length === cut.length);
        if (originalCut) {
          originalCut.quantity -= cut.quantity;
          if (originalCut.quantity <= 0) {
            remainingCuts = remainingCuts.filter(c => c !== originalCut);
          }
        }
      });
    }

    // Calculate overall efficiency
    const totalUsed = patterns.reduce((sum, p) => sum + p.total_used_meters, 0);
    const totalWaste = patterns.reduce((sum, p) => sum + p.total_waste_meters, 0);
    const totalStock = patterns.length * stockLength;
    
    return {
      material_id: materialId,
      material_name: material.name,
      stock_length_meters: stockLength,
      patterns,
      total_stock_needed: patterns.length,
      total_used_meters: totalUsed,
      total_waste_meters: totalWaste,
      overall_efficiency: ((totalUsed / totalStock) * 100).toFixed(2)
    };
  }

  static generateCuttingPattern(cuts, stockLength) {
    const pattern = {
      cuts: [],
      total_used_meters: 0,
      total_waste_meters: 0,
      efficiency_percentage: 0
    };

    let remainingLength = stockLength;
    const cutQuantities = {};

    // Try to fit as many cuts as possible
    for (const cut of cuts) {
      if (cut.length > stockLength) continue;
      
      const maxQuantity = Math.min(
        cut.quantity,
        Math.floor(remainingLength / cut.length)
      );
      
      if (maxQuantity > 0) {
        pattern.cuts.push({
          length: cut.length,
          quantity: maxQuantity
        });
        
        cutQuantities[cut.length] = maxQuantity;
        remainingLength -= (cut.length * maxQuantity);
      }
    }

    if (pattern.cuts.length > 0) {
      pattern.total_used_meters = stockLength - remainingLength;
      pattern.total_waste_meters = remainingLength;
      pattern.efficiency_percentage = ((pattern.total_used_meters / stockLength) * 100).toFixed(2);
    }

    return pattern;
  }

  // Cabinet integration
  static async getCabinetEdgeBandingRequirements(cabinetTemplateId) {
    const query = `
      SELECT cpeb.*, ebm.material_code, ebm.name as material_name, 
             ebm.color_name, ebm.width_mm, ebm.thickness_mm
      FROM cabinet_part_edge_banding cpeb
      LEFT JOIN edge_banding_materials ebm ON cpeb.edge_band_material_id = ebm.id
      WHERE cpeb.cabinet_template_id = ?
      ORDER BY cpeb.part_type, cpeb.edge_type
    `;
    return db.all(query, [cabinetTemplateId]);
  }

  static async addCabinetEdgeBandingRequirement(requirementData) {
    const {
      cabinet_template_id, part_type, edge_type, edge_band_material_id,
      required_length_formula, is_required, notes
    } = requirementData;

    const query = `
      INSERT INTO cabinet_part_edge_banding 
      (cabinet_template_id, part_type, edge_type, edge_band_material_id,
       required_length_formula, is_required, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    
    const result = await db.run(query, [
      cabinet_template_id, part_type, edge_type, edge_band_material_id,
      required_length_formula, is_required, notes
    ]);
    
    return result.lastID;
  }

  static async calculateCabinetEdgeBanding(cabinetTemplateId, params) {
    const requirements = await this.getCabinetEdgeBandingRequirements(cabinetTemplateId);
    const cutsByMaterial = {};
    
    for (const req of requirements) {
      if (!req.is_required) continue;
      
      // Calculate required length using formula
      const requiredLength = this.evaluateFormula(req.required_length_formula, params);
      if (requiredLength <= 0) continue;

      if (!cutsByMaterial[req.edge_band_material_id]) {
        cutsByMaterial[req.edge_band_material_id] = [];
      }
      
      cutsByMaterial[req.edge_band_material_id].push({
        part_type: req.part_type,
        edge_type: req.edge_type,
        length: requiredLength,
        quantity: 1,
        material_name: req.material_name,
        material_code: req.material_code
      });
    }

    // Group cuts by material and optimize
    const optimizedPlans = [];
    for (const [materialId, cuts] of Object.entries(cutsByMaterial)) {
      const materialCuts = cuts.map(cut => ({
        length: Math.ceil(cut.length / 1000), // Convert mm to meters, round up
        quantity: cut.quantity
      }));
      
      const optimization = await this.optimizeCuttingPattern(parseInt(materialId), materialCuts);
      optimizedPlans.push(optimization);
    }

    return optimizedPlans;
  }

  static evaluateFormula(formula, params) {
    if (!formula) return 0;
    
    try {
      // Simple formula evaluation for edge banding
      // Replace parameter names with values
      let expression = formula;
      for (const [key, value] of Object.entries(params)) {
        expression = expression.replace(new RegExp(`\\b${key}\\b`, 'g'), value);
      }
      
      // Evaluate the expression
      const result = Function('"use strict"; return (' + expression + ')')();
      return Math.max(0, Math.ceil(result));
    } catch (error) {
      console.error('Error evaluating formula:', formula, error);
      return 0;
    }
  }

  // Usage tracking
  static async recordEdgeBandingUsage(usageData) {
    const {
      inventory_id, cabinet_instance_id, part_type, part_dimensions,
      used_length_meters, waste_length_meters, operator, notes
    } = usageData;

    const efficiency = used_length_meters > 0 
      ? ((used_length_meters / (used_length_meters + waste_length_meters)) * 100).toFixed(2)
      : 0;

    const query = `
      INSERT INTO edge_banding_usage 
      (inventory_id, cabinet_instance_id, part_type, part_dimensions,
       used_length_meters, waste_length_meters, efficiency_percentage, operator, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const result = await db.run(query, [
      inventory_id, cabinet_instance_id, part_type, part_dimensions,
      used_length_meters, waste_length_meters, efficiency, operator, notes
    ]);

    // Update inventory
    await this.updateInventoryUsage(inventory_id, used_length_meters, waste_length_meters);
    
    return result.lastID;
  }

  static async updateInventoryUsage(inventoryId, usedLength, wasteLength) {
    const query = `
      UPDATE edge_banding_inventory 
      SET available_length_meters = available_length_meters - ?,
          used_length_meters = used_length_meters + ?,
          waste_length_meters = waste_length_meters + ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;
    
    await db.run(query, [usedLength + wasteLength, usedLength, wasteLength, inventoryId]);
  }

  // Reports and analytics
  static async getUsageAnalytics(dateFrom, dateTo) {
    const query = `
      SELECT 
        ebm.material_code,
        ebm.name as material_name,
        COUNT(ebu.id) as total_cuts,
        SUM(ebu.used_length_meters) as total_used_meters,
        SUM(ebu.waste_length_meters) as total_waste_meters,
        AVG(ebu.efficiency_percentage) as avg_efficiency
      FROM edge_banding_usage ebu
      JOIN edge_banding_inventory ebi ON ebu.inventory_id = ebi.id
      JOIN edge_banding_materials ebm ON ebi.material_id = ebm.id
      WHERE ebu.cut_date BETWEEN ? AND ?
      GROUP BY ebm.id, ebm.material_code, ebm.name
      ORDER BY total_used_meters DESC
    `;
    
    return db.all(query, [dateFrom, dateTo]);
  }

  static async getMaterialAvailability(materialId) {
    const query = `
      SELECT 
        ebm.*,
        COALESCE(SUM(ebi.available_length_meters), 0) as total_available,
        COUNT(ebi.id) as roll_count
      FROM edge_banding_materials ebm
      LEFT JOIN edge_banding_inventory ebi ON ebm.id = ebi.material_id
      WHERE ebm.id = ?
      GROUP BY ebm.id
    `;
    
    return db.get(query, [materialId]);
  }
}

module.exports = EdgeBandingService;