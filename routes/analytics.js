const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const analyticsEngine = require('../utils/analyticsEngine');
const { auditLogger } = require('../utils/auditLogger');
const { analyticsCache } = require('../middleware/cache');

// Simple test endpoint
router.get('/test', async (req, res) => {
  console.log('Analytics test endpoint hit');
  res.json({ success: true, message: 'Analytics route is working' });
});

// Get advanced analytics dashboard data
router.get('/dashboard', analyticsCache, async (req, res) => {
  try {
    console.log('Analytics dashboard request received');
    const { timeRange = '6months' } = req.query;
    console.log('Time range:', timeRange);

    // Fetch all required data
    console.log('Fetching data from database...');
    const [materials, boms, orders] = await Promise.all([
      new Promise(async (resolve, reject) => {
        try {
          console.log('Fetching materials...');
          const db = await getDatabase();
          db.all('SELECT * FROM materials', (err, rows) => {
            if (err) {
              console.error('Error fetching materials:', err);
              reject(err);
            } else {
              console.log('Materials fetched:', rows?.length || 0);
              resolve(rows || []);
            }
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      }),
      new Promise(async (resolve, reject) => {
        try {
          console.log('Fetching BOMs...');
          const db = await getDatabase();
          db.all('SELECT * FROM bom_models', (err, rows) => {
            if (err) {
              console.error('Error fetching BOMs:', err);
              reject(err);
            } else {
              console.log('BOMs fetched:', rows?.length || 0);
              resolve(rows || []);
            }
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      }),
      new Promise(async (resolve, reject) => {
        try {
          console.log('Fetching orders...');
          const db = await getDatabase();
          db.all('SELECT * FROM orders', (err, rows) => {
            if (err) {
              console.error('Error fetching orders:', err);
              reject(err);
            } else {
              console.log('Orders fetched:', rows?.length || 0);
              resolve(rows || []);
            }
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      })
    ]);

    console.log('Data fetched successfully, generating analytics...');
    
    // Generate analytics
    console.log('Analyzing cost trends...');
    const costTrends = analyticsEngine.analyzeCostTrends(materials, orders, timeRange);
    console.log('Cost trends generated');
    
    console.log('Generating predictive insights...');
    const predictiveInsights = analyticsEngine.generatePredictiveInsights(materials, boms, orders);
    console.log('Predictive insights generated');
    
    console.log('Calculating advanced KPIs...');
    const advancedKPIs = analyticsEngine.calculateAdvancedKPIs(materials, boms, orders);
    console.log('Advanced KPIs calculated');

    // Log analytics access
    console.log('Logging analytics access...');
    try {
      await auditLogger.log('VIEW', 'analytics', 'dashboard', {
      timeRange, 
      materialsCount: materials.length, 
      bomsCount: boms.length, 
      ordersCount: orders.length
    });
      console.log('Analytics access logged');
    } catch (logError) {
      console.error('Error logging analytics access:', logError);
    }

    console.log('Sending response...');
    res.json({
      success: true,
      data: {
        costTrends,
        predictiveInsights,
        advancedKPIs,
        metadata: {
          generatedAt: new Date().toISOString(),
          timeRange,
          dataPoints: {
            materials: materials.length,
            boms: boms.length,
            orders: orders.length
          }
        }
      }
    });

  } catch (error) {
    console.error('Error generating analytics dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate analytics dashboard',
      error: error.message
    });
  }
});

// Get cost trend analysis
router.get('/cost-trends', async (req, res) => {
  try {
    const { timeRange = '12months', category } = req.query;

    // Fetch materials and orders
    const [materials, orders] = await Promise.all([
      new Promise(async (resolve, reject) => {
        try {
          const query = category ? 
            'SELECT * FROM materials WHERE category = ?' : 
            'SELECT * FROM materials';
          const params = category ? [category] : [];
          
          const db = await getDatabase();
          db.all(query, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      }),
      new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          db.all('SELECT * FROM orders', (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      })
    ]);

    const costTrends = analyticsEngine.analyzeCostTrends(materials, orders, timeRange);

    await auditLogger.log('VIEW', 'analytics', 'cost-trends', {
      timeRange, 
      category, 
      materialsCount: materials.length
    });

    res.json({
      success: true,
      data: costTrends
    });

  } catch (error) {
    console.error('Error generating cost trends:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate cost trends',
      error: error.message
    });
  }
});

// Get predictive insights
router.get('/predictive-insights', async (req, res) => {
  try {
    // Fetch all required data
    const [materials, boms, orders] = await Promise.all([
      new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          db.all('SELECT * FROM materials', (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      }),
      new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          db.all('SELECT * FROM bom_models', (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      }),
      new Promise(async (resolve, reject) => {
        try {
          const db = await getDatabase();
          db.all('SELECT * FROM orders', (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
            db.close();
          });
        } catch (error) {
          reject(error);
        }
      })
    ]);

    const insights = analyticsEngine.generatePredictiveInsights(materials, boms, orders);

    await auditLogger.log('VIEW', 'analytics', 'predictive-insights', {
      materialsCount: materials.length, 
      bomsCount: boms.length, 
      ordersCount: orders.length
    });

    res.json({
      success: true,
      data: insights
    });

  } catch (error) {
    console.error('Error generating predictive insights:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate predictive insights',
      error: error.message
    });
  }
});

// Get advanced KPIs
router.get('/kpis', async (req, res) => {
  try {
    const { period = 'current' } = req.query;

    // Fetch all required data
    const [materials, boms, orders] = await Promise.all([
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM materials', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM bom_models', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM orders', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      })
    ]);

    const kpis = analyticsEngine.calculateAdvancedKPIs(materials, boms, orders);

    await auditLogger.log('VIEW', 'analytics', 'kpis', {
      period, 
      materialsCount: materials.length, 
      bomsCount: boms.length, 
      ordersCount: orders.length
    });

    res.json({
      success: true,
      data: kpis
    });

  } catch (error) {
    console.error('Error calculating KPIs:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to calculate KPIs',
      error: error.message
    });
  }
});

// Get inventory optimization recommendations
router.get('/inventory-optimization', async (req, res) => {
  try {
    // Fetch materials, boms, and orders
    const [materials, boms, orders] = await Promise.all([
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM materials', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM bom_models', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM orders', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      })
    ]);

    const insights = analyticsEngine.generatePredictiveInsights(materials, boms, orders);
    const optimization = insights.inventoryOptimization;

    await auditLogger.log('VIEW', 'analytics', 'inventory-optimization', {
      materialsCount: materials.length, 
      bomsCount: boms.length,
      ordersCount: orders.length
    });

    res.json({
      success: true,
      data: optimization
    });

  } catch (error) {
    console.error('Error generating inventory optimization:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate inventory optimization',
      error: error.message
    });
  }
});

// Get supply chain risk assessment
router.get('/risk-assessment', async (req, res) => {
  try {
    // Fetch materials, boms, and orders
    const [materials, boms, orders] = await Promise.all([
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM materials', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM bom_models', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM orders', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      })
    ]);

    const insights = analyticsEngine.generatePredictiveInsights(materials, boms, orders);
    const riskAssessment = insights.riskAssessment;

    await auditLogger.log('VIEW', 'analytics', 'risk-assessment', {
      materialsCount: materials.length, 
      bomsCount: boms.length, 
      ordersCount: orders.length
    });

    res.json({
      success: true,
      data: riskAssessment
    });

  } catch (error) {
    console.error('Error generating risk assessment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate risk assessment',
      error: error.message
    });
  }
});

// Get material performance analysis
router.get('/material-performance', async (req, res) => {
  try {
    const { materialId, timeRange = '6months' } = req.query;

    // Fetch material data
    const materialQuery = materialId ? 
      'SELECT * FROM materials WHERE id = ?' : 
      'SELECT * FROM materials';
    const materialParams = materialId ? [materialId] : [];

    const [materials, orders, boms] = await Promise.all([
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all(materialQuery, materialParams, (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM orders', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      }),
      new Promise(async (resolve, reject) => {
        const db = await getDatabase();
        db.all('SELECT * FROM bom_models', (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
          db.close();
        });
      })
    ]);

    // Analyze material performance
    const performance = materials.map(material => {
      const usage = analyticsEngine.calculateMaterialUsage(material, orders);
      const bomUsage = boms.filter(bom => {
        try {
          const items = JSON.parse(bom.items || '[]');
          return items.some(item => item.material_id === material.id);
        } catch {
          return false;
        }
      }).length;

      return {
        material: {
          id: material.id,
          name: material.name,
          currentCost: material.current_cost,
          quantity: material.quantity
        },
        usage: usage.avgMonthlyUsage,
        bomUsage,
        costEfficiency: material.current_cost > 0 ? usage.avgMonthlyUsage / material.current_cost : 0,
        trend: usage.trend
      };
    });

    await auditLogger.log('VIEW', 'analytics', 'material-performance', {
      materialId, 
      timeRange, 
      materialsAnalyzed: materials.length
    });

    res.json({
      success: true,
      data: {
        materials: performance,
        summary: {
          totalMaterials: materials.length,
          avgCostEfficiency: performance.reduce((sum, p) => sum + p.costEfficiency, 0) / performance.length,
          timeRange
        }
      }
    });

  } catch (error) {
    console.error('Error analyzing material performance:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to analyze material performance',
      error: error.message
    });
  }
});

// Clear analytics cache
router.post('/clear-cache', async (req, res) => {
  try {
    analyticsEngine.cache.clear();

    await auditLogger.log('VIEW', 'analytics', 'cache-clear', {
      clearedAt: new Date().toISOString()
    });

    res.json({
      success: true,
      message: 'Analytics cache cleared successfully'
    });

  } catch (error) {
    console.error('Error clearing analytics cache:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to clear analytics cache',
      error: error.message
    });
  }
});

module.exports = router;

