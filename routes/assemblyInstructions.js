const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const {
  generateAssemblyInstructions,
  generateAssemblyPDF,
  STEP_TEMPLATES,
  CABINET_TEMPLATES
} = require('../services/assemblyInstructionsGenerator');

// Get assembly templates
router.get('/templates', async (req, res) => {
  try {
    const db = await getDatabase();
    const templates = await db.all('SELECT * FROM assembly_instruction_templates ORDER BY template_name');
    res.json(templates);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get template steps
router.get('/templates/:id/steps', async (req, res) => {
  try {
    const db = await getDatabase();
    const steps = await db.all('SELECT * FROM assembly_steps WHERE template_id = ? ORDER BY step_number', [req.params.id]);
    res.json(steps);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get available step templates (predefined)
router.get('/step-templates', (req, res) => {
  res.json(STEP_TEMPLATES);
});

// Get cabinet type templates
router.get('/cabinet-templates', (req, res) => {
  res.json(CABINET_TEMPLATES);
});

// Auto-generate assembly instructions for cabinet
router.get('/cabinet/:id/auto-generate', async (req, res) => {
  try {
    const cabinetId = req.params.id;
    const database = await getDatabase();

    // Get cabinet instance details
    const cabinet = await new Promise((resolve, reject) => {
      database.get(
        'SELECT * FROM cabinet_instances WHERE id = ?',
        [cabinetId],
        (err, row) => err ? reject(err) : resolve(row)
      );
    });

    if (!cabinet) {
      return res.status(404).json({ error: 'Cabinet not found' });
    }

    // Get parts for this cabinet
    const parts = await new Promise((resolve, reject) => {
      database.all(
        `SELECT cp.*, m.name as material_name 
         FROM cabinet_parts cp 
         LEFT JOIN materials m ON cp.material_id = m.id 
         WHERE cp.instance_id = ?`,
        [cabinetId],
        (err, rows) => err ? reject(err) : resolve(rows || [])
      );
    });

    // Get hardware for this cabinet (fault-tolerant)
    let hardware = [];
    try {
      hardware = await new Promise((resolve, reject) => {
        database.all(
          `SELECT ch.*, chi.quantity 
           FROM cabinet_hardware_items chi 
           JOIN cabinet_hardware ch ON chi.hardware_id = ch.id 
           WHERE chi.instance_id = ?`,
          [cabinetId],
          (err, rows) => err ? resolve([]) : resolve(rows || [])
        );
      });
    } catch (e) {
      console.log('Hardware query skipped:', e.message);
    }

    // Generate instructions
    const instructions = generateAssemblyInstructions(
      {
        id: cabinet.id,
        name: cabinet.name,
        width: cabinet.width_mm,
        height: cabinet.height_mm,
        depth: cabinet.depth_mm,
        hasDrawers: cabinet.drawer_count > 0
      },
      parts,
      hardware
    );

    res.json(instructions);
  } catch (error) {
    console.error('Auto-generate error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Download assembly instructions as PDF
router.get('/cabinet/:id/pdf', async (req, res) => {
  try {
    const cabinetId = req.params.id;
    const database = await getDatabase();

    // Get cabinet instance details
    const cabinet = await new Promise((resolve, reject) => {
      database.get(
        'SELECT * FROM cabinet_instances WHERE id = ?',
        [cabinetId],
        (err, row) => err ? reject(err) : resolve(row)
      );
    });

    if (!cabinet) {
      return res.status(404).json({ error: 'Cabinet not found' });
    }

    // Get parts
    const parts = await new Promise((resolve, reject) => {
      database.all(
        `SELECT cp.*, m.name as material_name 
         FROM cabinet_parts cp 
         LEFT JOIN materials m ON cp.material_id = m.id 
         WHERE cp.instance_id = ?`,
        [cabinetId],
        (err, rows) => err ? reject(err) : resolve(rows || [])
      );
    });

    // Get hardware
    let hardware = [];
    try {
      hardware = await new Promise((resolve) => {
        database.all(
          `SELECT ch.*, chi.quantity 
           FROM cabinet_hardware_items chi 
           JOIN cabinet_hardware ch ON chi.hardware_id = ch.id 
           WHERE chi.instance_id = ?`,
          [cabinetId],
          (err, rows) => resolve(rows || [])
        );
      });
    } catch (e) { /* fallback to empty */ }

    // Generate instructions
    const instructions = generateAssemblyInstructions(
      {
        id: cabinet.id,
        name: cabinet.name,
        width: cabinet.width_mm,
        height: cabinet.height_mm,
        depth: cabinet.depth_mm,
        hasDrawers: cabinet.drawer_count > 0
      },
      parts,
      hardware
    );

    // Generate PDF
    const doc = generateAssemblyPDF(instructions);
    const pdfBuffer = Buffer.from(doc.output('arraybuffer'));

    // Set headers for download
    const safeName = (cabinet.name || 'Cabinet').replace(/[^a-zA-Z0-9]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}_Assembly_Instructions.pdf"`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('PDF generation error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Generate instructions from template (existing functionality)
router.post('/cabinet/:id/generate', async (req, res) => {
  try {
    const cabinetId = req.params.id;
    const { template_id } = req.body;

    // Get cabinet details
    const cabinet = await db.get('SELECT * FROM cabinet_instances WHERE id = ?', [cabinetId]);
    if (!cabinet) {
      return res.status(404).json({ error: 'Cabinet not found' });
    }

    // Get template and steps
    const template = await db.get('SELECT * FROM assembly_instruction_templates WHERE id = ?', [template_id]);
    const steps = await db.all('SELECT * FROM assembly_steps WHERE template_id = ? ORDER BY step_number', [template_id]);

    res.json({
      cabinet: {
        id: cabinet.id,
        name: cabinet.name,
        width: cabinet.width_mm,
        height: cabinet.height_mm,
        depth: cabinet.depth_mm
      },
      template: {
        name: template.template_name,
        estimated_time: template.estimated_time_minutes,
        difficulty: template.difficulty_level,
        tools: JSON.parse(template.tools_required || '[]'),
        safety_notes: template.safety_notes
      },
      steps: steps.map(step => ({
        number: step.step_number,
        title: step.step_title,
        description: step.step_description,
        type: step.step_type,
        estimated_time: step.estimated_time_minutes,
        parts: step.parts_required ? JSON.parse(step.parts_required) : [],
        hardware: step.hardware_required ? JSON.parse(step.hardware_required) : [],
        tools: step.tools_required ? JSON.parse(step.tools_required) : []
      }))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Preview instructions as HTML (for web viewing)
router.get('/cabinet/:id/preview', async (req, res) => {
  try {
    const cabinetId = req.params.id;
    const database = await getDatabase();

    const cabinet = await new Promise((resolve, reject) => {
      database.get(
        'SELECT * FROM cabinet_instances WHERE id = ?',
        [cabinetId],
        (err, row) => err ? reject(err) : resolve(row)
      );
    });

    if (!cabinet) {
      return res.status(404).json({ error: 'Cabinet not found' });
    }

    const parts = await new Promise((resolve, reject) => {
      database.all(
        'SELECT * FROM cabinet_parts WHERE instance_id = ?',
        [cabinetId],
        (err, rows) => err ? reject(err) : resolve(rows || [])
      );
    });

    let hardware = [];
    try {
      hardware = await new Promise((resolve) => {
        database.all(
          `SELECT ch.*, chi.quantity 
           FROM cabinet_hardware_items chi 
           JOIN cabinet_hardware ch ON chi.hardware_id = ch.id 
           WHERE chi.instance_id = ?`,
          [cabinetId],
          (err, rows) => resolve(rows || [])
        );
      });
    } catch (e) { /* fallback to empty */ }

    const instructions = generateAssemblyInstructions(
      {
        id: cabinet.id,
        name: cabinet.name,
        width: cabinet.width_mm,
        height: cabinet.height_mm,
        depth: cabinet.depth_mm,
        hasDrawers: cabinet.drawer_count > 0
      },
      parts,
      hardware
    );

    // Return formatted JSON for frontend rendering
    res.json({
      ...instructions,
      format: 'preview'
    });
  } catch (error) {
    console.error('Preview error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
