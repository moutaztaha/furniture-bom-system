const db = require('../database/db');

class AssemblyInstructionsService {
  
  static async createTemplate(templateData) {
    const { name, description, cabinet_type, estimated_time_minutes, difficulty_level, tools_required, materials_required } = templateData;
    
    try {
      const result = await db.run(`
        INSERT INTO assembly_instruction_templates 
        (name, description, cabinet_type, estimated_time_minutes, difficulty_level, tools_required, materials_required, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `, [name, description, cabinet_type, estimated_time_minutes, difficulty_level, JSON.stringify(tools_required), JSON.stringify(materials_required)]);
      
      return { id: result.lastID, ...templateData };
    } catch (error) {
      throw new Error(`Failed to create template: ${error.message}`);
    }
  }

  static async getTemplate(id) {
    try {
      const template = await db.get('SELECT * FROM assembly_instruction_templates WHERE id = ?', [id]);
      if (!template) return null;
      
      // Parse JSON fields
      template.tools_required = JSON.parse(template.tools_required || '[]');
      template.materials_required = JSON.parse(template.materials_required || '[]');
      
      // Get steps
      const steps = await db.all('SELECT * FROM assembly_instruction_steps WHERE template_id = ? ORDER BY step_order', [id]);
      template.steps = steps.map(step => ({
        ...step,
        tools_required: JSON.parse(step.tools_required || '[]'),
        materials_required: JSON.parse(step.materials_required || '[]'),
        safety_notes: JSON.parse(step.safety_notes || '[]'),
        quality_checkpoints: JSON.parse(step.quality_checkpoints || '[]')
      }));
      
      return template;
    } catch (error) {
      throw new Error(`Failed to get template: ${error.message}`);
    }
  }

  static async getTemplates(filters = {}) {
    try {
      let query = 'SELECT * FROM assembly_instruction_templates WHERE 1=1';
      const params = [];
      
      if (filters.cabinet_type) {
        query += ' AND cabinet_type = ?';
        params.push(filters.cabinet_type);
      }
      
      if (filters.difficulty_level) {
        query += ' AND difficulty_level = ?';
        params.push(filters.difficulty_level);
      }
      
      query += ' ORDER BY name';
      
      const templates = await db.all(query, params);
      return templates.map(template => ({
        ...template,
        tools_required: JSON.parse(template.tools_required || '[]'),
        materials_required: JSON.parse(template.materials_required || '[]')
      }));
    } catch (error) {
      throw new Error(`Failed to get templates: ${error.message}`);
    }
  }

  static async addStep(templateId, stepData) {
    const { step_order, title, description, image_url, video_url, tools_required, materials_required, safety_notes, quality_checkpoints, estimated_time_minutes } = stepData;
    
    try {
      const result = await db.run(`
        INSERT INTO assembly_instruction_steps 
        (template_id, step_order, title, description, image_url, video_url, tools_required, materials_required, safety_notes, quality_checkpoints, estimated_time_minutes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `, [
        templateId, step_order, title, description, image_url, video_url, 
        JSON.stringify(tools_required || []), 
        JSON.stringify(materials_required || []), 
        JSON.stringify(safety_notes || []), 
        JSON.stringify(quality_checkpoints || []), 
        estimated_time_minutes
      ]);
      
      return { id: result.lastID, template_id: templateId, ...stepData };
    } catch (error) {
      throw new Error(`Failed to add step: ${error.message}`);
    }
  }

  static async updateStep(stepId, stepData) {
    const { title, description, image_url, video_url, tools_required, materials_required, safety_notes, quality_checkpoints, estimated_time_minutes } = stepData;
    
    try {
      await db.run(`
        UPDATE assembly_instruction_steps 
        SET title = ?, description = ?, image_url = ?, video_url = ?, 
            tools_required = ?, materials_required = ?, safety_notes = ?, 
            quality_checkpoints = ?, estimated_time_minutes = ?
        WHERE id = ?
      `, [
        title, description, image_url, video_url, 
        JSON.stringify(tools_required || []), 
        JSON.stringify(materials_required || []), 
        JSON.stringify(safety_notes || []), 
        JSON.stringify(quality_checkpoints || []), 
        estimated_time_minutes, stepId
      ]);
      
      return { id: stepId, ...stepData };
    } catch (error) {
      throw new Error(`Failed to update step: ${error.message}`);
    }
  }

  static async deleteStep(stepId) {
    try {
      await db.run('DELETE FROM assembly_instruction_steps WHERE id = ?', [stepId]);
      return true;
    } catch (error) {
      throw new Error(`Failed to delete step: ${error.message}`);
    }
  }

  static async createInstance(cabinetInstanceId, templateId) {
    try {
      // Get template
      const template = await this.getTemplate(templateId);
      if (!template) throw new Error('Template not found');
      
      // Create instance
      const result = await db.run(`
        INSERT INTO assembly_instruction_instances 
        (cabinet_instance_id, template_id, status, started_at, created_at)
        VALUES (?, ?, 'not_started', datetime('now'), datetime('now'))
      `, [cabinetInstanceId, templateId]);
      
      const instanceId = result.lastID;
      
      // Create progress entries for each step
      for (const step of template.steps) {
        await db.run(`
          INSERT INTO assembly_instruction_progress 
          (instance_id, step_id, status, created_at)
          VALUES (?, ?, 'pending', datetime('now'))
        `, [instanceId, step.id]);
      }
      
      return { id: instanceId, cabinet_instance_id: cabinetInstanceId, template_id: templateId };
    } catch (error) {
      throw new Error(`Failed to create instance: ${error.message}`);
    }
  }

  static async getInstance(instanceId) {
    try {
      const instance = await db.get(`
        SELECT i.*, t.name as template_name, t.description as template_description,
               t.cabinet_type, t.difficulty_level, t.estimated_time_minutes as template_estimated_time
        FROM assembly_instruction_instances i
        JOIN assembly_instruction_templates t ON i.template_id = t.id
        WHERE i.id = ?
      `, [instanceId]);
      
      if (!instance) return null;
      
      // Get progress
      const progress = await db.all(`
        SELECT p.*, s.step_order, s.title, s.description, s.image_url, s.video_url,
               s.tools_required, s.materials_required, s.safety_notes, s.quality_checkpoints,
               s.estimated_time_minutes as step_estimated_time
        FROM assembly_instruction_progress p
        JOIN assembly_instruction_steps s ON p.step_id = s.id
        WHERE p.instance_id = ?
        ORDER BY s.step_order
      `, [instanceId]);
      
      instance.progress = progress.map(p => ({
        ...p,
        tools_required: JSON.parse(p.tools_required || '[]'),
        materials_required: JSON.parse(p.materials_required || '[]'),
        safety_notes: JSON.parse(p.safety_notes || '[]'),
        quality_checkpoints: JSON.parse(p.quality_checkpoints || '[]')
      }));
      
      return instance;
    } catch (error) {
      throw new Error(`Failed to get instance: ${error.message}`);
    }
  }

  static async updateStepProgress(instanceId, stepId, status, notes = null, completedBy = null) {
    try {
      const completedAt = status === 'completed' ? 'datetime("now")' : 'NULL';
      const completedByParam = completedBy || null;
      
      await db.run(`
        UPDATE assembly_instruction_progress 
        SET status = ?, notes = ?, completed_by = ?, completed_at = ${completedAt}, updated_at = datetime('now')
        WHERE instance_id = ? AND step_id = ?
      `, [status, notes, completedByParam, instanceId, stepId]);
      
      // Update instance status
      const progress = await db.all('SELECT status FROM assembly_instruction_progress WHERE instance_id = ?', [instanceId]);
      const completedSteps = progress.filter(p => p.status === 'completed').length;
      const totalSteps = progress.length;
      
      let instanceStatus = 'in_progress';
      if (completedSteps === totalSteps) {
        instanceStatus = 'completed';
      } else if (completedSteps === 0) {
        instanceStatus = 'not_started';
      }
      
      await db.run(`
        UPDATE assembly_instruction_instances 
        SET status = ?, completed_at = ${instanceStatus === 'completed' ? 'datetime("now")' : 'NULL'}, updated_at = datetime('now')
        WHERE id = ?
      `, [instanceStatus, instanceId]);
      
      return { instance_id: instanceId, step_id: stepId, status, completed_steps: completedSteps, total_steps: totalSteps };
    } catch (error) {
      throw new Error(`Failed to update step progress: ${error.message}`);
    }
  }

  static async addQualityCheckpoint(instanceId, stepId, checkpointData) {
    const { checkpoint_type, description, status, notes, inspector_name } = checkpointData;
    
    try {
      const result = await db.run(`
        INSERT INTO assembly_quality_checkpoints 
        (instance_id, step_id, checkpoint_type, description, status, notes, inspector_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `, [instanceId, stepId, checkpoint_type, description, status, notes, inspector_name]);
      
      return { id: result.lastID, instance_id: instanceId, step_id: stepId, ...checkpointData };
    } catch (error) {
      throw new Error(`Failed to add quality checkpoint: ${error.message}`);
    }
  }

  static async getQualityCheckpoints(instanceId, stepId = null) {
    try {
      let query = 'SELECT * FROM assembly_quality_checkpoints WHERE instance_id = ?';
      const params = [instanceId];
      
      if (stepId) {
        query += ' AND step_id = ?';
        params.push(stepId);
      }
      
      query += ' ORDER BY created_at DESC';
      
      return await db.all(query, params);
    } catch (error) {
      throw new Error(`Failed to get quality checkpoints: ${error.message}`);
    }
  }

  static async getAssemblyAnalytics(filters = {}) {
    try {
      let query = `
        SELECT 
          i.status,
          t.cabinet_type,
          t.difficulty_level,
          COUNT(*) as count,
          AVG(t.estimated_time_minutes) as avg_estimated_time,
          AVG(CASE WHEN i.status = 'completed' THEN 
            (julianday(i.completed_at) - julianday(i.started_at)) * 24 * 60 
            ELSE NULL END) as avg_actual_time
        FROM assembly_instruction_instances i
        JOIN assembly_instruction_templates t ON i.template_id = t.id
        WHERE 1=1
      `;
      
      const params = [];
      
      if (filters.start_date) {
        query += ' AND i.created_at >= ?';
        params.push(filters.start_date);
      }
      
      if (filters.end_date) {
        query += ' AND i.created_at <= ?';
        params.push(filters.end_date);
      }
      
      if (filters.cabinet_type) {
        query += ' AND t.cabinet_type = ?';
        params.push(filters.cabinet_type);
      }
      
      query += ' GROUP BY i.status, t.cabinet_type, t.difficulty_level';
      
      return await db.all(query, params);
    } catch (error) {
      throw new Error(`Failed to get assembly analytics: ${error.message}`);
    }
  }

  static async createDefaultTemplates() {
    try {
      // Base cabinet template
      const baseTemplate = await this.createTemplate({
        name: 'Base Cabinet Assembly',
        description: 'Standard base cabinet assembly instructions',
        cabinet_type: 'base',
        estimated_time_minutes: 45,
        difficulty_level: 'medium',
        tools_required: ['Screwdriver', 'Drill', 'Level', 'Measuring Tape', 'Clamps'],
        materials_required: ['Wood glue', 'Screws', 'Shelf pins']
      });

      // Add steps for base cabinet
      await this.addStep(baseTemplate.id, {
        step_order: 1,
        title: 'Prepare Cabinet Components',
        description: 'Lay out all cabinet parts and verify dimensions against cut list',
        image_url: '/images/step1_prepare_components.jpg',
        tools_required: ['Measuring Tape', 'Level'],
        materials_required: [],
        safety_notes: ['Wear safety glasses when handling panels'],
        quality_checkpoints: ['Verify all panels are present', 'Check dimensions accuracy'],
        estimated_time_minutes: 10
      });

      await this.addStep(baseTemplate.id, {
        step_order: 2,
        title: 'Assemble Cabinet Box',
        description: 'Apply wood glue to joints and screw together the cabinet box',
        image_url: '/images/step2_assemble_box.jpg',
        tools_required: ['Screwdriver', 'Drill', 'Clamps'],
        materials_required: ['Wood glue', 'Screws'],
        safety_notes: ['Use clamps to hold pieces steady', 'Pre-drill screw holes'],
        quality_checkpoints: ['Check for square corners', 'Ensure joints are tight'],
        estimated_time_minutes: 20
      });

      await this.addStep(baseTemplate.id, {
        step_order: 3,
        title: 'Install Shelf Pins',
        description: 'Insert shelf pins into pre-drilled holes',
        image_url: '/images/step3_install_pins.jpg',
        tools_required: [],
        materials_required: ['Shelf pins'],
        safety_notes: [],
        quality_checkpoints: ['Verify pin alignment', 'Check pin security'],
        estimated_time_minutes: 5
      });

      await this.addStep(baseTemplate.id, {
        step_order: 4,
        title: 'Final Assembly Check',
        description: 'Verify all components are properly assembled and cabinet is square',
        image_url: '/images/step4_final_check.jpg',
        tools_required: ['Level', 'Measuring Tape'],
        materials_required: [],
        safety_notes: [],
        quality_checkpoints: ['Check cabinet squareness', 'Verify all screws are tight', 'Test door alignment'],
        estimated_time_minutes: 10
      });

      // Wall cabinet template
      const wallTemplate = await this.createTemplate({
        name: 'Wall Cabinet Assembly',
        description: 'Standard wall cabinet assembly instructions',
        cabinet_type: 'wall',
        estimated_time_minutes: 35,
        difficulty_level: 'medium',
        tools_required: ['Screwdriver', 'Drill', 'Level', 'Measuring Tape', 'Clamps'],
        materials_required: ['Wood glue', 'Screws', 'Shelf pins']
      });

      // Add steps for wall cabinet (similar but adapted for wall mounting)
      await this.addStep(wallTemplate.id, {
        step_order: 1,
        title: 'Prepare Wall Cabinet Components',
        description: 'Lay out all cabinet parts and verify dimensions',
        image_url: '/images/wall_step1_prepare.jpg',
        tools_required: ['Measuring Tape', 'Level'],
        materials_required: [],
        safety_notes: ['Check wall mounting points'],
        quality_checkpoints: ['Verify mounting rail strength'],
        estimated_time_minutes: 8
      });

      await this.addStep(wallTemplate.id, {
        step_order: 2,
        title: 'Assemble Cabinet Box',
        description: 'Assemble the cabinet box with reinforced joints for wall mounting',
        image_url: '/images/wall_step2_assemble.jpg',
        tools_required: ['Screwdriver', 'Drill', 'Clamps'],
        materials_required: ['Wood glue', 'Screws'],
        safety_notes: ['Ensure joints are extra strong for wall mounting'],
        quality_checkpoints: ['Check joint strength', 'Verify mounting points'],
        estimated_time_minutes: 15
      });

      await this.addStep(wallTemplate.id, {
        step_order: 3,
        title: 'Install Mounting Hardware',
        description: 'Install wall mounting brackets and hardware',
        image_url: '/images/wall_step3_mounting.jpg',
        tools_required: ['Drill', 'Level'],
        materials_required: ['Mounting brackets', 'Wall anchors'],
        safety_notes: ['Use appropriate wall anchors for wall type'],
        quality_checkpoints: ['Verify bracket alignment', 'Check anchor security'],
        estimated_time_minutes: 12
      });

      return { baseTemplate, wallTemplate };
    } catch (error) {
      throw new Error(`Failed to create default templates: ${error.message}`);
    }
  }
}

module.exports = AssemblyInstructionsService;