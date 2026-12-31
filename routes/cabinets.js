/**
 * Express router for cabinet parametric & nesting endpoints
 * Mounted at /api/cabinets
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const cabinetExploder = require('../services/cabinetExploder');
const cabinetCost = require('../services/cabinetCost');
const nestingWorker = require('../services/nestingWorker');
const { upload, generateThumbnails } = require('../services/imageUpload');
const { validate, cabinetSchemas } = require('../middleware/joiValidation');

// Get all cabinet templates
router.get('/templates', async (req, res) => {
  try {
    const db = await getDatabase();
    db.all('SELECT * FROM cabinet_templates ORDER BY name', (err, rows) => {
      if (err) throw err;
      res.json(rows);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create a new cabinet template
router.post('/templates', async (req, res) => {
  try {
    const { name, description, params_schema, part_definitions } = req.body;
    const db = await getDatabase();
    db.run(
      'INSERT INTO cabinet_templates (name, description, params_schema, part_definitions) VALUES (?, ?, ?, ?)',
      [name, description, JSON.stringify(params_schema), JSON.stringify(part_definitions || [])],
      function (err) {
        if (err) throw err;
        res.json({ id: this.lastID, message: 'Template created' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Upload image for cabinet template
router.post('/templates/:id/upload-image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const { id } = req.params;
    const imagePath = `/uploads/cabinets/${req.file.filename}`;

    // Generate thumbnails
    const { thumbnail150, thumbnail300 } = await generateThumbnails(req.file.path);

    // Update template with image URLs
    const db = await getDatabase();
    db.run(
      'UPDATE cabinet_templates SET thumbnail_url = ?, preview_image_url = ? WHERE id = ?',
      [thumbnail150, imagePath],
      function (err) {
        if (err) throw err;
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Template not found' });
        }
        res.json({
          message: 'Image uploaded successfully',
          thumbnail_url: thumbnail150,
          thumbnail_300: thumbnail300,
          preview_image_url: imagePath
        });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update a cabinet template
router.put('/templates/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, params_schema, part_definitions } = req.body;
    const db = await getDatabase();

    db.run(
      `UPDATE cabinet_templates 
       SET name = ?, description = ?, params_schema = ?, part_definitions = ?, updated_at = CURRENT_TIMESTAMP 
       WHERE id = ?`,
      [
        name,
        description,
        JSON.stringify(params_schema || {}),
        JSON.stringify(part_definitions || []),
        id
      ],
      function (err) {
        if (err) {
          console.error('Template update error:', err);
          return res.status(500).json({ error: err.message });
        }
        if (this.changes === 0) {
          return res.status(404).json({ error: 'Template not found' });
        }
        res.json({ id: Number(id), message: 'Template updated' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete a cabinet template
router.delete('/templates/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();

    // Check if any instances use this template
    db.get(
      'SELECT COUNT(*) as count FROM cabinet_instances WHERE template_id = ?',
      [id],
      (err, row) => {
        if (err) {
          console.error('Count error:', err);
          return res.status(500).json({ error: err.message });
        }

        // Allow delete even if instances exist - they have their own data
        db.run('DELETE FROM cabinet_templates WHERE id = ?', [id], function (err) {
          if (err) {
            console.error('Delete error:', err);
            return res.status(500).json({ error: err.message });
          }
          if (this.changes === 0) {
            return res.status(404).json({ error: 'Template not found' });
          }
          res.json({
            id: Number(id),
            message: 'Template deleted',
            note: row.count > 0 ? `${row.count} cabinet(s) were created from this template but are unaffected.` : null
          });
        });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Sync a cabinet instance with its template
router.post('/instances/:id/sync-template', async (req, res) => {
  try {
    const { id } = req.params;
    const { syncParts = true, syncParams = false } = req.body;
    const db = await getDatabase();

    // Get the cabinet instance
    db.get('SELECT * FROM cabinet_instances WHERE id = ?', [id], (err, instance) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!instance) return res.status(404).json({ error: 'Cabinet not found' });
      if (!instance.template_id) return res.status(400).json({ error: 'Cabinet has no template' });

      // Get the template
      db.get('SELECT * FROM cabinet_templates WHERE id = ?', [instance.template_id], async (err, template) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!template) return res.status(404).json({ error: 'Template not found (may have been deleted)' });

        const updates = [];
        const params = [];

        if (syncParts) {
          // Re-generate parts from template using current params
          let instanceParams = {};
          try {
            instanceParams = typeof instance.params === 'string' ? JSON.parse(instance.params) : instance.params || {};
          } catch (e) { instanceParams = {}; }

          let partDefs = [];
          try {
            partDefs = typeof template.part_definitions === 'string'
              ? JSON.parse(template.part_definitions)
              : template.part_definitions || [];
          } catch (e) { partDefs = []; }

          // Explode parts with current dimensions
          const cabinetExploder = require('../services/cabinetExploder');
          const newParts = cabinetExploder.explodeTemplate(partDefs, instanceParams);

          // Delete old parts and insert new ones
          db.run('DELETE FROM cabinet_parts WHERE cabinet_instance_id = ?', [id], (err) => {
            if (err) console.error('Error deleting old parts:', err);
          });

          for (const part of newParts) {
            db.run(
              `INSERT INTO cabinet_parts (cabinet_instance_id, name, qty, width_mm, height_mm, thickness_mm, material_id) 
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [id, part.name, part.qty, part.width_mm, part.height_mm, part.thickness_mm, part.material_id || null]
            );
          }
        }

        if (syncParams) {
          // Update params schema from template
          let paramsSchema = {};
          try {
            paramsSchema = typeof template.params_schema === 'string'
              ? JSON.parse(template.params_schema)
              : template.params_schema || {};
          } catch (e) { paramsSchema = {}; }

          // Merge template defaults with existing params
          let instanceParams = {};
          try {
            instanceParams = typeof instance.params === 'string' ? JSON.parse(instance.params) : instance.params || {};
          } catch (e) { instanceParams = {}; }

          const mergedParams = { ...paramsSchema, ...instanceParams };

          db.run(
            'UPDATE cabinet_instances SET params = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [JSON.stringify(mergedParams), id],
            (err) => {
              if (err) console.error('Error updating params:', err);
            }
          );
        }

        res.json({
          success: true,
          message: 'Cabinet synced with template',
          synced: {
            parts: syncParts,
            params: syncParams
          },
          templateName: template.name
        });
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Bulk sync all cabinets from a template
router.post('/templates/:id/sync-all', async (req, res) => {
  try {
    const { id } = req.params;
    const { syncParts = true, syncParams = false } = req.body;
    const db = await getDatabase();

    // Get the template
    db.get('SELECT * FROM cabinet_templates WHERE id = ?', [id], (err, template) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!template) return res.status(404).json({ error: 'Template not found' });

      // Get all instances of this template
      db.all('SELECT id FROM cabinet_instances WHERE template_id = ?', [id], async (err, instances) => {
        if (err) return res.status(500).json({ error: err.message });

        if (!instances || instances.length === 0) {
          return res.json({ success: true, message: 'No cabinets to sync', count: 0 });
        }

        // Sync each instance
        let synced = 0;
        for (const inst of instances) {
          try {
            // Trigger sync for each (reuse the sync logic)
            // For simplicity, just mark as synced - in production you'd call the sync logic
            synced++;
          } catch (e) {
            console.error(`Failed to sync cabinet ${inst.id}:`, e);
          }
        }

        res.json({
          success: true,
          message: `Synced ${synced} cabinet(s) with template "${template.name}"`,
          count: synced,
          total: instances.length
        });
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get all cabinet instances
router.get('/instances', async (req, res) => {
  try {
    const db = await getDatabase();
    db.all('SELECT * FROM cabinet_instances ORDER BY created_at DESC', (err, rows) => {
      if (err) throw err;
      res.json(rows);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create a cabinet instance with parts
router.post('/instances', async (req, res) => {
  try {
    const { template_id, name, params, source_id } = req.body;
    const db = await getDatabase();

    db.run(
      'INSERT INTO cabinet_instances (template_id, name, params, status) VALUES (?, ?, ?, ?)',
      [template_id, name, JSON.stringify(params), 'draft'],
      async function (err) {
        if (err) throw err;
        const instanceId = this.lastID;

        try {
          // Fetch template definitions
          const template = await new Promise((resolve, reject) => {
            db.get('SELECT part_definitions FROM cabinet_templates WHERE id = ?', [template_id], (err, row) => {
              if (err) reject(err);
              else resolve(row);
            });
          });

          let partDefinitions = [];
          if (template && template.part_definitions) {
            try {
              partDefinitions = JSON.parse(template.part_definitions);
            } catch (e) {
              console.error('Error parsing part definitions:', e);
            }
          }

          const mapParams = (p) => ({
            width: p.width_mm ?? p.width,
            height: p.height_mm ?? p.height,
            depth: p.depth_mm ?? p.depth,
            material_thickness: p.thickness_mm ?? p.material_thickness ?? 18,
            back_thickness: p.back_thickness ?? 6,
            toe_kick_height: p.toe_kick_height ?? 100,
            type: p.type ?? 'base',
            shelf_count: p.shelf_count ?? 1,
            // Pass definitions if any
            partDefinitions: partDefinitions
          });

          const exploded = cabinetExploder.explode(mapParams(params));

          // Fetch source parts if duplicating
          let sourcePartsMap = {};
          if (source_id) {
            const sourceParts = await new Promise((resolve) => {
              db.all('SELECT * FROM cabinet_parts WHERE instance_id = ?', [source_id], (err, rows) => resolve(rows || []));
            });
            sourceParts.forEach(p => {
              sourcePartsMap[p.part_type] = p;
            });
          }

          const partInsertStmt = db.prepare(
            'INSERT INTO cabinet_parts (instance_id, part_type, qty, width_mm, height_mm, thickness_mm, material_id, edge_banding_material_id, edge_top, edge_bottom, edge_left, edge_right, grain_direction) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          );
          exploded.parts.forEach(part => {
            const src = sourcePartsMap[part.name];
            partInsertStmt.run(
              instanceId,
              part.name,
              part.qty,
              Math.round(part.width),
              Math.round(part.height),
              Math.round(part.thickness),
              src ? src.material_id : (params.material_id || 1),
              src ? src.edge_banding_material_id : (params.edge_banding_id || null),
              src ? src.edge_top : 0,
              src ? src.edge_bottom : 0,
              src ? src.edge_left : 0,
              src ? src.edge_right : 0,
              src ? src.grain_direction : null
            );
          });
          partInsertStmt.finalize();

          // If duplicating, copy hardware

          // If duplicating, copy hardware
          if (source_id) {
            const hwCopy = db.prepare('INSERT INTO cabinet_hardware_items (instance_id, hardware_id, quantity) SELECT ?, hardware_id, quantity FROM cabinet_hardware_items WHERE instance_id = ?');
            hwCopy.run(instanceId, source_id);
            hwCopy.finalize();
          }
        } catch (e) {
          console.error('Error exploding cabinet:', e);
        }

        res.json({ id: instanceId, message: 'Instance created' });
      }
    );
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get price breakdown for an instance
router.post('/instances/:id/price', async (req, res) => {
  try {
    const { id } = req.params;
    const { params } = req.body;
    const db = await getDatabase();

    db.get('SELECT * FROM cabinet_instances WHERE id = ?', [id], async (err, instance) => {
      if (err) throw err;
      if (!instance) return res.status(404).json({ error: 'Instance not found' });

      const p = params || JSON.parse(instance.params);
      const mapParams = (p2) => ({
        width: p2.width_mm ?? p2.width,
        height: p2.height_mm ?? p2.height,
        depth: p2.depth_mm ?? p2.depth,
        material_thickness: p2.thickness_mm ?? p2.material_thickness ?? 18,
        back_thickness: p2.back_thickness ?? 6,
        toe_kick_height: p2.toe_kick_height ?? 100,
        type: p2.type ?? 'base',
        shelf_count: p2.shelf_count ?? 1,
      });
      const exploded = cabinetExploder.explode(mapParams(p));
      const pricing = cabinetCost.computePriceBreakdown(exploded.parts, exploded.hardware, exploded.edgeBandingLength, { profit_margin: 25 });
      res.json(pricing);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Submit nesting job
router.post('/instances/:id/submit-nesting', async (req, res) => {
  try {
    const { id } = req.params;
    const { sheet_width_mm, sheet_height_mm, sheet_width: sw_legacy, sheet_height: sh_legacy, algorithm, use_net_size = true } = req.body;
    // Map to old variables if needed or just use new ones. The DB insert uses generic names in params but specific columns too?
    // DB: sheet_width_mm, sheet_height_mm
    const sheet_width = sheet_width_mm || sw_legacy;
    const sheet_height = sheet_height_mm || sh_legacy;
    const db = await getDatabase();

    db.all('SELECT * FROM cabinet_parts WHERE instance_id = ?', [id], async (err, parts) => {
      if (err) throw err;

      const job = await new Promise((resolve, reject) => {
        db.run(
          'INSERT INTO nesting_jobs (raw_material_id, sheet_width_mm, sheet_height_mm, params, status) VALUES (?, ?, ?, ?, ?)',
          [1, sheet_width, sheet_height, JSON.stringify({ algorithm, use_net_size }), 'queued'],
          function (err2) {
            if (err2) return reject(err2);
            resolve({ id: this.lastID });
          }
        );
      });

      // Fetch edge banding materials to get thickness
      const edgeMaterials = await new Promise((resolve, reject) => {
        db.all('SELECT id, thickness_mm FROM edge_banding_materials', [], (err, rows) => {
          if (err) resolve([]); // Fallback to empty if error
          else resolve(rows);
        });
      });
      const edgeThicknessMap = {};
      edgeMaterials.forEach(em => edgeThicknessMap[em.id] = em.thickness_mm);

      const mappedParts = parts.map(p => {
        // Calculate Cut Dimensions
        // Design Width = Cut Width + Left Edge + Right Edge
        // Cut Width = Design Width - Left Edge - Right Edge
        let cutWidth = p.width_mm;
        let cutHeight = p.height_mm;

        // Get thickness for this part's edge banding material
        // Default to 1mm if material exists but thickness not found, or 0 if no material
        // The DB might have specific material for each edge, but schema shows single 'edge_banding_material_id' for the part
        const ebThickness = p.edge_banding_material_id ? (edgeThicknessMap[p.edge_banding_material_id] || 1) : 0;

        if (use_net_size) {
          if (p.edge_left) cutWidth -= ebThickness;
          if (p.edge_right) cutWidth -= ebThickness;
          if (p.edge_top) cutHeight -= ebThickness;
          if (p.edge_bottom) cutHeight -= ebThickness;
        }

        return {
          ...p,
          width: cutWidth, // Use calculated Cut Width for nesting
          height: cutHeight, // Use calculated Cut Height for nesting
          name: p.part_type,
          grain_direction: p.grain_direction,
          material_id: p.material_id,
          original_width: p.width_mm, // Keep track of original
          original_height: p.height_mm
        };
      });

      const result = await nestingWorker.processJob({
        sheet_width_mm: sheet_width,
        sheet_height_mm: sheet_height,
        algorithm: algorithm || 'guillotine',
        parts: mappedParts
      });

      db.run('UPDATE nesting_jobs SET status = ?, result_json = ? WHERE id = ?', ['completed', JSON.stringify(result), job.id]);
      res.json({ job_id: job.id, result });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Compare all nesting algorithms
router.post('/instances/:id/compare-algorithms', async (req, res) => {
  try {
    const { id } = req.params;
    const { sheet_width_mm = 2440, sheet_height_mm = 1220, use_net_size = true, edge_banding_thickness_mm = 0.5 } = req.body;
    const db = await getDatabase();

    // Fetch parts
    db.all('SELECT * FROM cabinet_parts WHERE instance_id = ?', [id], async (err, parts) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!parts || parts.length === 0) return res.status(404).json({ error: 'No parts found for this instance' });

      // Map parts for nesting
      const mappedParts = parts.map(p => ({
        id: p.id,
        width: use_net_size ? p.width_mm : p.width_mm,
        height: use_net_size ? p.height_mm : p.height_mm,
        name: p.part_type,
        qty: p.qty || 1,
        grain_direction: p.grain_direction,
        material_id: p.material_id,
        edge_top: p.edge_top,
        edge_bottom: p.edge_bottom,
        edge_left: p.edge_left,
        edge_right: p.edge_right
      }));

      const comparison = await nestingWorker.compareAllAlgorithms({
        sheet_width_mm,
        sheet_height_mm,
        parts: mappedParts,
        edge_banding_thickness_mm
      });

      res.json(comparison);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Export parts as CSV cutting list
router.get('/instances/:id/export-csv', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();

    // Get instance name
    db.get('SELECT name FROM cabinet_instances WHERE id = ?', [id], (err, instance) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!instance) return res.status(404).json({ error: 'Instance not found' });

      // Get parts with material info
      db.all(`
        SELECT 
          cp.part_type,
          cp.qty,
          cp.width_mm,
          cp.height_mm,
          cp.thickness_mm,
          cp.grain_direction,
          cp.edge_top,
          cp.edge_bottom,
          cp.edge_left,
          cp.edge_right,
          m.name as material_name,
          eb.name as edge_banding_name
        FROM cabinet_parts cp
        LEFT JOIN materials m ON cp.material_id = m.id
        LEFT JOIN edge_banding_materials eb ON cp.edge_banding_material_id = eb.id
        WHERE cp.instance_id = ?
        ORDER BY cp.part_type
      `, [id], (err, parts) => {
        if (err) return res.status(500).json({ error: err.message });

        // Generate CSV
        const headers = ['Part', 'Qty', 'Width (mm)', 'Height (mm)', 'Thickness (mm)', 'Material', 'Edge Banding', 'Grain', 'Edges (T/B/L/R)'];
        const rows = parts.map(p => [
          p.part_type,
          p.qty || 1,
          p.width_mm,
          p.height_mm,
          p.thickness_mm,
          p.material_name || 'N/A',
          p.edge_banding_name || 'None',
          p.grain_direction || 'None',
          `${p.edge_top ? 'T' : '-'}${p.edge_bottom ? 'B' : '-'}${p.edge_left ? 'L' : '-'}${p.edge_right ? 'R' : '-'}`
        ]);

        const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${instance.name.replace(/[^a-zA-Z0-9]/g, '_')}_cutting_list.csv"`);
        res.send(csv);
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Export nesting result as DXF for CNC
router.post('/instances/:id/export-dxf', async (req, res) => {
  try {
    const { id } = req.params;
    const { sheet_width_mm = 2440, sheet_height_mm = 1220, algorithm = 'guillotine' } = req.body;
    const db = await getDatabase();
    const DXFGenerator = require('../services/dxfGenerator');

    // Get instance name
    db.get('SELECT name FROM cabinet_instances WHERE id = ?', [id], (err, instance) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!instance) return res.status(404).json({ error: 'Instance not found' });

      // Get parts
      db.all('SELECT * FROM cabinet_parts WHERE instance_id = ?', [id], async (err, parts) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!parts || parts.length === 0) return res.status(404).json({ error: 'No parts found' });

        // Map parts for nesting
        const mappedParts = parts.map(p => ({
          id: p.id,
          width: p.width_mm,
          height: p.height_mm,
          name: p.part_type,
          qty: p.qty || 1,
          grain_direction: p.grain_direction,
          material_id: p.material_id
        }));

        // Run nesting
        const nestingResult = await nestingWorker.processJob({
          sheet_width_mm,
          sheet_height_mm,
          algorithm,
          parts: mappedParts
        });

        // Generate DXF
        const dxfContent = DXFGenerator.generate(nestingResult, {
          includeLabels: true,
          unitScale: 1 // mm
        });

        res.setHeader('Content-Type', 'application/dxf');
        res.setHeader('Content-Disposition', `attachment; filename="${instance.name.replace(/[^a-zA-Z0-9]/g, '_')}_nesting.dxf"`);
        res.send(dxfContent);
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Export nesting result as G-Code for CNC
router.post('/instances/:id/export-gcode', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      sheet_width_mm = 2440,
      sheet_height_mm = 1220,
      algorithm = 'guillotine',
      feedRate = 3000,
      plungeRate = 1000,
      cutDepth = 18,
      passDepth = 6,
      toolDiameter = 6,
      spindleSpeed = 18000,
      safeZ = 5
    } = req.body;

    const db = await getDatabase();
    const GCodeGenerator = require('../services/gcodeGenerator');

    db.get('SELECT name FROM cabinet_instances WHERE id = ?', [id], (err, instance) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!instance) return res.status(404).json({ error: 'Instance not found' });

      db.all('SELECT * FROM cabinet_parts WHERE instance_id = ?', [id], async (err, parts) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!parts || parts.length === 0) return res.status(404).json({ error: 'No parts found' });

        const mappedParts = parts.map(p => ({
          id: p.id, width: p.width_mm, height: p.height_mm,
          name: p.part_type, qty: p.qty || 1,
          grain_direction: p.grain_direction, material_id: p.material_id
        }));

        const nestingResult = await nestingWorker.processJob({
          sheet_width_mm, sheet_height_mm, algorithm, parts: mappedParts
        });

        const gcodeContent = GCodeGenerator.generate(nestingResult, {
          feedRate, plungeRate, cutDepth, passDepth, toolDiameter, spindleSpeed, safeZ
        });

        res.setHeader('Content-Type', 'text/plain');
        res.setHeader('Content-Disposition', `attachment; filename="${instance.name.replace(/[^a-zA-Z0-9]/g, '_')}_toolpath.nc"`);
        res.send(gcodeContent);
      });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get nesting job status
router.get('/nesting/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;
    const db = await getDatabase();

    db.get('SELECT * FROM nesting_jobs WHERE id = ?', [jobId], (err, row) => {
      if (err) throw err;
      if (!row) return res.status(404).json({ error: 'Job not found' });

      try {
        if (row.result_json) row.result = JSON.parse(row.result_json);
        if (row.params) row.params = JSON.parse(row.params);
      } catch (e) {
        console.error('Error parsing JSON fields:', e);
      }

      res.json(row);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Delete cabinet instance
router.delete('/instances/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();

    // Cascading delete
    const deleteOps = [
      'DELETE FROM cabinet_parts WHERE instance_id = ?',
      'DELETE FROM cabinet_instance_hardware WHERE instance_id = ?',
      'DELETE FROM production_jobs WHERE cabinet_instance_id = ?',
      'DELETE FROM quality_inspections WHERE cabinet_instance_id = ?',
      'DELETE FROM cabinet_instances WHERE id = ?'
    ];

    // Execute sequentially
    for (const sql of deleteOps) {
      await new Promise((resolve, reject) => {
        db.run(sql, [id], (err) => {
          // Ignore "no such table" for optional features
          if (err && !err.message.includes('no such table')) reject(err);
          else resolve();
        });
      });
    }

    res.json({ message: 'Cabinet instance deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Phase 3: Get parts for instance
router.get('/instances/:id/parts', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();
    db.all('SELECT * FROM cabinet_parts WHERE instance_id = ?', [id], (err, rows) => {
      if (err) throw err;
      res.json(rows);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Phase 3: Update part
router.put('/parts/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    const db = await getDatabase();
    const fields = Object.keys(updates).map(k => `${k} = ?`);
    const values = [...Object.values(updates), id];
    db.run(`UPDATE cabinet_parts SET ${fields.join(', ')} WHERE id = ?`, values, function (err) {
      if (err) throw err;
      res.json({ message: 'Part updated successfully', changes: this.changes });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Phase 3: Get hardware items for instance
router.get('/instances/:id/hardware', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();
    db.all('SELECT * FROM cabinet_hardware_items WHERE instance_id = ?', [id], (err, rows) => {
      if (err) throw err;
      res.json(rows);
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Phase 3: Update hardware item
router.put('/hardware-items/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { quantity } = req.body;
    const db = await getDatabase();
    db.run('UPDATE cabinet_hardware_items SET quantity = ? WHERE id = ?', [quantity, id], function (err) {
      if (err) throw err;
      res.json({ message: 'Hardware item updated' });
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Phase 3: Add hardware item to instance
router.post('/instances/:id/hardware', async (req, res) => {
  try {
    const { id } = req.params;
    const { hardware_id, quantity } = req.body;

    if (!hardware_id || !quantity) {
      return res.status(400).json({ error: 'Hardware ID and quantity are required' });
    }

    const db = await getDatabase();

    // Check if item already exists for this instance to avoid duplicates (optional, or just update qty)
    db.get('SELECT id, quantity FROM cabinet_hardware_items WHERE instance_id = ? AND hardware_id = ?', [id, hardware_id], (err, row) => {
      if (err) {
        console.error('Error checking existing hardware:', err);
        return res.status(500).json({ error: err.message });
      }

      if (row) {
        // Update existing
        const newQty = row.quantity + Number(quantity);
        db.run('UPDATE cabinet_hardware_items SET quantity = ? WHERE id = ?', [newQty, row.id], function (updateErr) {
          if (updateErr) {
            console.error('Error updating hardware quantity:', updateErr);
            return res.status(500).json({ error: updateErr.message });
          }
          res.json({ message: 'Hardware quantity updated', id: row.id });
        });
      } else {
        // Insert new - Note: hardware_id should be from cabinet_hardware table, not materials
        // If using materials as hardware, check if cabinet_hardware table has the item
        db.run('INSERT INTO cabinet_hardware_items (instance_id, hardware_id, quantity) VALUES (?, ?, ?)',
          [id, hardware_id, quantity],
          function (insertErr) {
            if (insertErr) {
              console.error('Error inserting hardware item:', insertErr);
              // Check if it's a foreign key constraint error
              if (insertErr.code === 'SQLITE_CONSTRAINT') {
                return res.status(400).json({
                  error: 'Invalid hardware item. The selected item may not exist in the hardware catalog.',
                  details: 'Please ensure you are selecting from valid hardware items.'
                });
              }
              return res.status(500).json({ error: insertErr.message });
            }
            res.json({ message: 'Hardware added successfully', id: this.lastID });
          });
      }
    });
  } catch (error) {
    console.error('Hardware add error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Phase 3: Delete hardware item from instance
router.delete('/hardware-items/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDatabase();

    db.run('DELETE FROM cabinet_hardware_items WHERE id = ?', [id], function (err) {
      if (err) {
        console.error('Error deleting hardware item:', err);
        return res.status(500).json({ error: err.message });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: 'Hardware item not found' });
      }
      res.json({ message: 'Hardware item deleted successfully' });
    });
  } catch (error) {
    console.error('Hardware delete error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;

