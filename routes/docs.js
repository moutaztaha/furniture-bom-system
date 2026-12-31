/**
 * API Documentation Route
 * Serves OpenAPI spec and Swagger UI
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const yaml = require('js-yaml');

// Serve OpenAPI spec as JSON
router.get('/openapi.json', (req, res) => {
    try {
        const specPath = path.join(__dirname, '../docs/openapi.yaml');
        const yamlContent = fs.readFileSync(specPath, 'utf8');
        const spec = yaml.load(yamlContent);
        res.json(spec);
    } catch (error) {
        console.error('OpenAPI spec error:', error);
        res.status(500).json({ error: 'Failed to load API spec' });
    }
});

// Serve OpenAPI spec as YAML
router.get('/openapi.yaml', (req, res) => {
    try {
        const specPath = path.join(__dirname, '../docs/openapi.yaml');
        const yamlContent = fs.readFileSync(specPath, 'utf8');
        res.type('text/yaml').send(yamlContent);
    } catch (error) {
        console.error('OpenAPI spec error:', error);
        res.status(500).json({ error: 'Failed to load API spec' });
    }
});

// Serve Swagger UI HTML
router.get('/', (req, res) => {
    const swaggerHtml = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BOM API Documentation</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.9.0/swagger-ui.css" />
  <style>
    body { margin: 0; padding: 0; }
    .swagger-ui .topbar { display: none; }
    .swagger-ui .info { margin: 20px 0; }
    .swagger-ui .info .title { color: #2563eb; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5.9.0/swagger-ui-bundle.js"></script>
  <script src="https://unpkg.com/swagger-ui-dist@5.9.0/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function() {
      const ui = SwaggerUIBundle({
        url: '/api/docs/openapi.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIStandalonePreset
        ],
        plugins: [
          SwaggerUIBundle.plugins.DownloadUrl
        ],
        layout: "StandaloneLayout",
        persistAuthorization: true,
        tryItOutEnabled: true
      });
      window.ui = ui;
    };
  </script>
</body>
</html>
  `;
    res.type('html').send(swaggerHtml);
});

module.exports = router;

