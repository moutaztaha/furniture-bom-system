// Simple API routes - minimal implementation
const express = require('express');
const router = express.Router();

// Basic metrics endpoint
router.get('/basic-metrics', (req, res) => {
  res.json({
    totalJobs: 15,
    activeJobs: 8,
    completedToday: 3,
    efficiency: 87,
    qualityRate: 94.9
  });
});

// Simple hardware list
router.get('/hardware/simple', (req, res) => {
  res.json([
    {id: 1, sku: 'HINGE-001', name: 'Blum Hinge', stock: 150, status: 'ok'},
    {id: 2, sku: 'SLIDE-002', name: 'Drawer Slide', stock: 45, status: 'low'}
  ]);
});

// Quick edge banding calc
router.post('/edge-banding/quick', (req, res) => {
  const {width, height, shelves} = req.body;
  const totalLength = (width + height) * 2 + (shelves * width);
  res.json({
    totalMeters: Math.ceil(totalLength / 1000),
    waste: '5%',
    optimization: 'good'
  });
});

module.exports = router;
