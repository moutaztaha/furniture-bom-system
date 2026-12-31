/**
 * Hardware Management Service
 * Handles hardware catalog, inventory, and automatic quantity calculations
 */

const db = require('../database/db');

/**
 * Hardware Service
 */
class HardwareService {
  
  /**
   * Get all hardware categories
   */
  static getCategories() {
    return new Promise((resolve, reject) => {
      db.all(`
        SELECT c.*, COUNT(h.id) as item_count 
        FROM hardware_categories c 
        LEFT JOIN hardware_catalog h ON c.id = h.category_id AND h.is_active = 1
        GROUP BY c.id 
        ORDER BY c.name
      `, (err, rows) => {
        if (err) return reject(err);
        resolve(rows);
      });
    });
  }

  /**
   * Get hardware catalog with inventory levels
   */
  static getCatalog(filters = {}) {
    return new Promise((resolve, reject) => {
      let whereClause = 'WHERE h.is_active = 1';
      let params = [];
      
      if (filters.category_id) {
        whereClause += ' AND h.category_id = ?';
        params.push(filters.category_id);
      }
      
      if (filters.supplier_id) {
        whereClause += ' AND h.supplier_id = ?';
        params.push(filters.supplier_id);
      }
      
      if (filters.low_stock) {
        whereClause += ' AND i.quantity_available <= h.min_stock_level';
      }

      const query = `
        SELECT 
          h.*,
          c.name as category_name,
          s.name as supplier_name,
          i.quantity_on_hand,
          i.quantity_reserved,
          i.quantity_available,
          CASE 
            WHEN i.quantity_available <= h.min_stock_level THEN 'low'
            WHEN i.quantity_available <= h.min_stock_level * 1.5 THEN 'warning'
            ELSE 'ok'
          END as stock_status
        FROM hardware_catalog h
        LEFT JOIN hardware_categories c ON h.category_id = c.id
        LEFT JOIN hardware_suppliers s ON h.supplier_id = s.id
        LEFT JOIN hardware_inventory i ON h.id = i.hardware_id
        ${whereClause}
        ORDER BY h.name
      `;

      db.all(query, params, (err, rows) => {
        if (err) return reject(err);
        resolve(rows);
      });
    });
  }

  /**
   * Get single hardware item with full details
   */
  static getHardwareById(id) {
    return new Promise((resolve, reject) => {
      db.get(`
        SELECT 
          h.*,
          c.name as category_name,
          s.name as supplier_name,
          i.quantity_on_hand,
          i.quantity_reserved,
          i.quantity_available,
          i.reorder_point,
          i.last_counted_at
        FROM hardware_catalog h
        LEFT JOIN hardware_categories c ON h.category_id = c.id
        LEFT JOIN hardware_suppliers s ON h.supplier_id = s.id
        LEFT JOIN hardware_inventory i ON h.id = i.hardware_id
        WHERE h.id = ?
      `, [id], (err, row) => {
        if (err) return reject(err);
        resolve(row);
      });
    });
  }

  /**
   * Create new hardware item
   */
  static createHardware(hardwareData) {
    return new Promise((resolve, reject) => {
      const {
        sku, name, description, category_id, manufacturer, model, unit, unit_cost,
        supplier_id, min_stock_level, max_stock_level, lead_time_days, specifications
      } = hardwareData;

      const stmt = db.prepare(`
        INSERT INTO hardware_catalog 
        (sku, name, description, category_id, manufacturer, model, unit, unit_cost,
         supplier_id, min_stock_level, max_stock_level, lead_time_days, specifications)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      stmt.run(
        sku, name, description, category_id, manufacturer, model, unit, unit_cost,
        supplier_id, min_stock_level, max_stock_level, lead_time_days, 
        specifications ? JSON.stringify(specifications) : null,
        function(err) {
          if (err) return reject(err);
          
          // Create initial inventory record
          db.run(`
            INSERT INTO hardware_inventory (hardware_id, quantity_on_hand, reorder_point)
            VALUES (?, 0, ?)
          `, [this.lastID, min_stock_level || 10], (err) => {
            if (err) return reject(err);
            resolve(this.lastID);
          });
        }
      );
      stmt.finalize();
    });
  }

  /**
   * Update hardware inventory
   */
  static updateInventory(hardwareId, quantity, movementType, reference = {}, notes = '', userId = 1) {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        
        // Get current inventory
        db.get(`SELECT quantity_on_hand, quantity_reserved FROM hardware_inventory WHERE hardware_id = ?`, 
          [hardwareId], (err, current) => {
          if (err) {
            db.run('ROLLBACK');
            return reject(err);
          }

          if (!current) {
            db.run('ROLLBACK');
            return reject(new Error('Hardware inventory not found'));
          }

          const newQuantity = current.quantity_on_hand + quantity;
          
          if (newQuantity < 0) {
            db.run('ROLLBACK');
            return reject(new Error('Insufficient inventory'));
          }

          // Update inventory
          db.run(`
            UPDATE hardware_inventory 
            SET quantity_on_hand = ?, updated_at = CURRENT_TIMESTAMP
            WHERE hardware_id = ?
          `, [newQuantity, hardwareId], (err) => {
            if (err) {
              db.run('ROLLBACK');
              return reject(err);
            }

            // Record movement
            db.run(`
              INSERT INTO hardware_inventory_movements 
              (hardware_id, movement_type, quantity, reference_type, reference_id, notes, created_by)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [
              hardwareId, movementType, quantity, 
              reference.type || null, reference.id || null, notes, userId
            ], (err) => {
              if (err) {
                db.run('ROLLBACK');
                return reject(err);
              }

              db.run('COMMIT');
              resolve({ success: true, newQuantity });
            });
          });
        });
      });
    });
  }

  /**
   * Get low stock items
   */
  static getLowStockItems() {
    return new Promise((resolve, reject) => {
      db.all(`
        SELECT 
          h.id, h.sku, h.name, h.min_stock_level,
          i.quantity_available, i.quantity_on_hand,
          CASE 
            WHEN i.quantity_available <= h.min_stock_level THEN 'critical'
            WHEN i.quantity_available <= h.min_stock_level * 1.5 THEN 'low'
            ELSE 'ok'
          END as stock_status
        FROM hardware_catalog h
        JOIN hardware_inventory i ON h.id = i.hardware_id
        WHERE h.is_active = 1 AND i.quantity_available <= h.min_stock_level * 1.5
        ORDER BY i.quantity_available / h.min_stock_level ASC
      `, (err, rows) => {
        if (err) return reject(err);
        resolve(rows);
      });
    });
  }

  /**
   * Calculate hardware requirements for cabinet instance
   */
  static calculateHardwareRequirements(instanceId, templateId, params) {
    return new Promise((resolve, reject) => {
      db.all(`
        SELECT 
          chr.*,
          h.sku, h.name, h.unit, h.unit_cost,
          c.name as category_name
        FROM cabinet_hardware_requirements chr
        JOIN hardware_catalog h ON chr.hardware_id = h.id
        JOIN hardware_categories c ON h.category_id = c.id
        WHERE chr.template_id = ? AND chr.is_required = 1
        ORDER BY c.name, h.name
      `, [templateId], (err, requirements) => {
        if (err) return reject(err);

        const hardwareList = [];
        let totalCost = 0;

        requirements.forEach(req => {
          try {
            // Evaluate quantity formula with cabinet parameters
            const quantity = evaluateFormula(req.quantity_formula, params);
            const itemCost = quantity * req.unit_cost;
            totalCost += itemCost;

            hardwareList.push({
              hardware_id: req.hardware_id,
              part_type: req.part_type,
              quantity_required: quantity,
              unit_cost: req.unit_cost,
              total_cost: itemCost,
              sku: req.sku,
              name: req.name,
              unit: req.unit,
              category_name: req.category_name,
              application_notes: req.application_notes
            });
          } catch (e) {
            console.error(`Error calculating hardware requirement for ${req.name}:`, e);
          }
        });

        resolve({ hardware: hardwareList, total_cost: totalCost });
      });
    });
  }

  /**
   * Save hardware requirements for cabinet instance
   */
  static saveInstanceHardware(instanceId, hardwareList) {
    return new Promise(async (resolve, reject) => {
      try {
        // Clear existing hardware requirements first
        await db.run('DELETE FROM cabinet_instance_hardware WHERE instance_id = ?', [instanceId]);

        const items = (hardwareList || []).filter(it => Number.isFinite(it.hardware_id));
        if (items.length === 0) {
          return resolve({ success: true, count: 0 });
        }

        for (const it of items) {
          const qty = Number(it.quantity_required ?? it.qty ?? 0);
          const cost = Number(it.unit_cost ?? 0);
          await db.run(
            `INSERT INTO cabinet_instance_hardware (instance_id, hardware_id, quantity_required, unit_cost)
             VALUES (?,?,?,?)`,
            [instanceId, it.hardware_id, qty, cost]
          );
        }

        resolve({ success: true, count: items.length });
      } catch (e) {
        reject(e);
      }
    });
  }

  /**
   * Get instance hardware requirements with inventory status
   */
  static getInstanceHardware(instanceId) {
    return new Promise((resolve, reject) => {
      db.all(`
        SELECT 
          cih.*,
          h.sku, h.name, h.unit,
          i.quantity_available,
          CASE 
            WHEN cih.quantity_required <= i.quantity_available THEN 'available'
            WHEN cih.quantity_required <= i.quantity_on_hand THEN 'partial'
            ELSE 'shortage'
          END as availability_status
        FROM cabinet_instance_hardware cih
        JOIN hardware_catalog h ON cih.hardware_id = h.id
        JOIN hardware_inventory i ON h.id = i.hardware_id
        WHERE cih.instance_id = ?
        ORDER BY h.name
      `, [instanceId], (err, rows) => {
        if (err) return reject(err);
        resolve(rows);
      });
    });
  }

  /**
   * Allocate hardware for cabinet instance
   */
  static allocateHardware(instanceId, userId = 1) {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        
        // Get all required hardware for this instance
        db.all(`
          SELECT 
            cih.id, cih.hardware_id, cih.quantity_required, cih.quantity_allocated,
            i.quantity_available, h.name, h.sku
          FROM cabinet_instance_hardware cih
          JOIN hardware_inventory i ON cih.hardware_id = i.hardware_id
          JOIN hardware_catalog h ON cih.hardware_id = h.id
          WHERE cih.instance_id = ? AND cih.status = 'pending'
        `, [instanceId], (err, requirements) => {
          if (err) {
            db.run('ROLLBACK');
            return reject(err);
          }

          let allocatedCount = 0;
          let totalToAllocate = requirements.length;

          if (totalToAllocate === 0) {
            db.run('COMMIT');
            return resolve({ success: true, allocated: 0 });
          }

          requirements.forEach(req => {
            const canAllocate = Math.min(req.quantity_required, req.quantity_available);
            
            if (canAllocate > 0) {
              // Reserve inventory
              db.run(`
                UPDATE hardware_inventory 
                SET quantity_reserved = quantity_reserved + ?
                WHERE hardware_id = ?
              `, [canAllocate, req.hardware_id], (err) => {
                if (err) {
                  db.run('ROLLBACK');
                  return reject(err);
                }

                // Update instance hardware allocation
                db.run(`
                  UPDATE cabinet_instance_hardware 
                  SET quantity_allocated = ?, status = ?
                  WHERE id = ?
                `, [canAllocate, canAllocate === req.quantity_required ? 'allocated' : 'partial', req.id], (err) => {
                  if (err) {
                    db.run('ROLLBACK');
                    return reject(err);
                  }

                  // Record inventory movement
                  db.run(`
                    INSERT INTO hardware_inventory_movements 
                    (hardware_id, movement_type, quantity, reference_type, reference_id, notes, created_by)
                    VALUES (?, 'OUT', ?, 'WORK_ORDER', ?, 'Allocated to cabinet instance', ?)
                  `, [req.hardware_id, canAllocate, instanceId, userId], (err) => {
                    if (err) {
                      db.run('ROLLBACK');
                      return reject(err);
                    }

                    allocatedCount++;
                    if (allocatedCount === totalToAllocate) {
                      db.run('COMMIT');
                      resolve({ success: true, allocated: allocatedCount });
                    }
                  });
                });
              });
            } else {
              allocatedCount++;
              if (allocatedCount === totalToAllocate) {
                db.run('COMMIT');
                resolve({ success: true, allocated: allocatedCount });
              }
            }
          });
        });
      });
    });
  }
}

/**
 * Helper function to evaluate quantity formulas
 */
function evaluateFormula(formula, params) {
  // Simple formula evaluator for cabinet parameters
  // Supports basic arithmetic and cabinet parameter references
  const sanitizedFormula = formula.replace(/[^a-zA-Z0-9_*+\-\/\s]/g, '');
  
  // Replace parameter references with actual values
  let evaluatedFormula = sanitizedFormula;
  Object.keys(params).forEach(key => {
    const regex = new RegExp(`\\b${key}\\b`, 'g');
    evaluatedFormula = evaluatedFormula.replace(regex, params[key]);
  });
  
  // Evaluate the formula
  try {
    return Function(`"use strict"; return (${evaluatedFormula})`)();
  } catch (e) {
    console.error(`Error evaluating formula: ${formula} with params:`, params);
    return 0;
  }
}

module.exports = HardwareService;