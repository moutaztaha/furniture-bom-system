const db = require('../database/db');
const fs = require('fs');

const template = JSON.parse(fs.readFileSync('./tmp_template.json','utf8'));
const stmt = db.prepare(`INSERT INTO cabinet_templates (name, description, owner_id, params_schema, render_glb_path)
                         VALUES (?,?,1,?,NULL)`);
stmt.run(template.name, template.description, JSON.stringify(template.params_schema), function(err){
  if (err) return console.error(err);
  console.log('✔ template inserted id =', this.lastID);
  process.exit(0);
});
stmt.finalize();