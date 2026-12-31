const moment = require('moment');

class AnalyticsEngine {
  constructor() {
    this.cache = new Map();
    this.cacheTimeout = 5 * 60 * 1000; // 5 minutes
  }

  // Get cached result or compute new one
  getCachedOrCompute(key, computeFn) {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return cached.data;
    }

    const result = computeFn();
    this.cache.set(key, {
      data: result,
      timestamp: Date.now()
    });
    return result;
  }

  // Advanced cost trend analysis
  analyzeCostTrends(materials, orders, timeRange = '12months') {
    const key = `cost_trends_${timeRange}`;
    return this.getCachedOrCompute(key, () => {
      const months = this.generateTimeRange(timeRange);
      
      // Calculate material cost trends
      const materialCostTrend = this.calculateMaterialCostTrend(materials, months);
      
      // Calculate order value trends
      const orderValueTrend = this.calculateOrderValueTrend(orders, months);
      
      // Calculate cost predictions
      const costPredictions = this.predictCostTrends(materialCostTrend, orderValueTrend);
      
      // Calculate cost efficiency metrics
      const efficiencyMetrics = this.calculateCostEfficiency(materials, orders);

      return {
        materialCostTrend,
        orderValueTrend,
        costPredictions,
        efficiencyMetrics,
        insights: this.generateCostInsights(materialCostTrend, orderValueTrend, efficiencyMetrics)
      };
    });
  }

  // Predictive analytics for inventory and demand
  generatePredictiveInsights(materials, boms, orders) {
    const key = 'predictive_insights';
    return this.getCachedOrCompute(key, () => {
      // Demand forecasting
      const demandForecast = this.forecastDemand(orders);
      
      // Inventory optimization
      const inventoryOptimization = this.optimizeInventory(materials, orders);
      
      // BOM efficiency analysis
      const bomEfficiency = this.analyzeBOMEfficiency(boms, materials);
      
      // Risk assessment
      const riskAssessment = this.assessSupplyRisks(materials, orders);

      return {
        demandForecast,
        inventoryOptimization,
        bomEfficiency,
        riskAssessment,
        recommendations: this.generateRecommendations(demandForecast, inventoryOptimization, riskAssessment)
      };
    });
  }

  // Advanced KPI calculations
  calculateAdvancedKPIs(materials, boms, orders) {
    const key = 'advanced_kpis';
    return this.getCachedOrCompute(key, () => {
      const totalMaterialValue = materials.reduce((sum, m) => sum + (m.current_cost * (m.quantity || 1)), 0);
      const totalOrderValue = orders.reduce((sum, o) => sum + (o.total_cost || 0), 0);
      const avgOrderValue = orders.length > 0 ? totalOrderValue / orders.length : 0;
      
      // Calculate growth rates
      const growthRates = this.calculateGrowthRates(orders);
      
      // Calculate efficiency metrics
      const turnoverRate = this.calculateInventoryTurnover(materials, orders);
      const bomComplexity = this.calculateBOMComplexity(boms);
      const costVariance = this.calculateCostVariance(materials, orders);

      return {
        totalMaterialValue,
        totalOrderValue,
        avgOrderValue,
        monthlyGrowthRate: growthRates.monthly,
        quarterlyGrowthRate: growthRates.quarterly,
        inventoryTurnover: turnoverRate,
        avgBOMComplexity: bomComplexity,
        costVariance,
        profitabilityIndex: this.calculateProfitabilityIndex(orders),
        materialUtilization: this.calculateMaterialUtilization(materials, boms),
        orderFulfillmentRate: this.calculateOrderFulfillmentRate(orders)
      };
    });
  }

  // Generate time range for analysis
  generateTimeRange(range) {
    const months = [];
    const now = moment();
    let count = 6;

    switch (range) {
      case '3months': count = 3; break;
      case '6months': count = 6; break;
      case '12months': count = 12; break;
      case '24months': count = 24; break;
    }

    for (let i = count - 1; i >= 0; i--) {
      const date = moment().subtract(i, 'months');
      months.push({
        month: date.format('MMM YYYY'),
        date: date.toDate(),
        key: date.format('YYYY-MM')
      });
    }

    return months;
  }

  // Calculate material cost trend over time
  calculateMaterialCostTrend(materials, months) {
    return months.map(month => {
      // Simulate historical cost data (in real implementation, this would come from historical records)
      const avgCost = materials.reduce((sum, m) => sum + (m.current_cost || 0), 0) / materials.length;
      const variance = (Math.random() - 0.5) * 0.2; // ±10% variance
      
      return {
        month: month.month,
        avgCost: avgCost * (1 + variance),
        totalValue: materials.reduce((sum, m) => sum + (m.current_cost || 0) * (m.quantity || 1), 0) * (1 + variance),
        materialCount: materials.length
      };
    });
  }

  // Calculate order value trend over time
  calculateOrderValueTrend(orders, months) {
    return months.map(month => {
      const monthOrders = orders.filter(order => {
        const orderDate = moment(order.created_at);
        return orderDate.format('YYYY-MM') === month.key;
      });

      const totalValue = monthOrders.reduce((sum, o) => sum + (o.total_cost || 0), 0);
      const avgValue = monthOrders.length > 0 ? totalValue / monthOrders.length : 0;

      return {
        month: month.month,
        orderCount: monthOrders.length,
        totalValue,
        avgValue
      };
    });
  }

  // Predict future cost trends using linear regression
  predictCostTrends(materialTrend, orderTrend) {
    const predictions = [];
    const futureMonths = 3;

    // Simple linear regression for material costs
    const materialCosts = materialTrend.map(m => m.avgCost);
    const materialSlope = this.calculateSlope(materialCosts);
    
    // Simple linear regression for order values
    const orderValues = orderTrend.map(o => o.totalValue);
    const orderSlope = this.calculateSlope(orderValues);

    for (let i = 1; i <= futureMonths; i++) {
      const futureDate = moment().add(i, 'months');
      const lastMaterialCost = materialCosts[materialCosts.length - 1] || 0;
      const lastOrderValue = orderValues[orderValues.length - 1] || 0;

      predictions.push({
        month: futureDate.format('MMM YYYY'),
        predictedMaterialCost: Math.max(0, lastMaterialCost + (materialSlope * i)),
        predictedOrderValue: Math.max(0, lastOrderValue + (orderSlope * i)),
        confidence: Math.max(0.5, 1 - (i * 0.15)) // Decreasing confidence over time
      });
    }

    return predictions;
  }

  // Calculate slope for linear regression
  calculateSlope(values) {
    const n = values.length;
    if (n < 2) return 0;

    const xSum = (n * (n - 1)) / 2;
    const ySum = values.reduce((sum, val) => sum + val, 0);
    const xySum = values.reduce((sum, val, index) => sum + (val * index), 0);
    const xSquareSum = values.reduce((sum, val, index) => sum + (index * index), 0);

    return (n * xySum - xSum * ySum) / (n * xSquareSum - xSum * xSum);
  }

  // Calculate growth rates
  calculateGrowthRates(orders) {
    const now = moment();
    const thisMonth = orders.filter(o => moment(o.created_at).isSame(now, 'month'));
    const lastMonth = orders.filter(o => moment(o.created_at).isSame(now.clone().subtract(1, 'month'), 'month'));
    const thisQuarter = orders.filter(o => moment(o.created_at).isSame(now, 'quarter'));
    const lastQuarter = orders.filter(o => moment(o.created_at).isSame(now.clone().subtract(1, 'quarter'), 'quarter'));

    const monthlyGrowth = lastMonth.length > 0 ? ((thisMonth.length - lastMonth.length) / lastMonth.length) * 100 : 0;
    const quarterlyGrowth = lastQuarter.length > 0 ? ((thisQuarter.length - lastQuarter.length) / lastQuarter.length) * 100 : 0;

    return {
      monthly: monthlyGrowth,
      quarterly: quarterlyGrowth
    };
  }

  // Forecast demand based on historical patterns
  forecastDemand(orders) {
    const monthlyDemand = {};
    
    orders.forEach(order => {
      const month = moment(order.created_at).format('YYYY-MM');
      monthlyDemand[month] = (monthlyDemand[month] || 0) + 1;
    });

    const demandValues = Object.values(monthlyDemand);
    const avgDemand = demandValues.reduce((sum, val) => sum + val, 0) / demandValues.length;
    const trend = this.calculateSlope(demandValues);

    return {
      avgMonthlyDemand: avgDemand,
      trend: trend > 0 ? 'increasing' : trend < 0 ? 'decreasing' : 'stable',
      nextMonthForecast: Math.max(0, avgDemand + trend),
      seasonality: this.detectSeasonality(monthlyDemand)
    };
  }

  // Detect seasonal patterns
  detectSeasonality(monthlyData) {
    const monthlyAvg = {};
    
    Object.keys(monthlyData).forEach(key => {
      const month = moment(key).format('MM');
      monthlyAvg[month] = (monthlyAvg[month] || []).concat(monthlyData[key]);
    });

    const seasonalFactors = {};
    Object.keys(monthlyAvg).forEach(month => {
      const values = monthlyAvg[month];
      seasonalFactors[month] = values.reduce((sum, val) => sum + val, 0) / values.length;
    });

    return seasonalFactors;
  }

  // Calculate various efficiency and performance metrics
  calculateInventoryTurnover(materials, orders) {
    const totalInventoryValue = materials.reduce((sum, m) => sum + (m.current_cost * (m.quantity || 1)), 0);
    const totalOrderValue = orders.reduce((sum, o) => sum + (o.total_cost || 0), 0);
    
    return totalInventoryValue > 0 ? totalOrderValue / totalInventoryValue : 0;
  }

  calculateBOMComplexity(boms) {
    if (boms.length === 0) return 0;
    
    const totalItems = boms.reduce((sum, bom) => {
      try {
        const items = JSON.parse(bom.items || '[]');
        return sum + items.length;
      } catch {
        return sum;
      }
    }, 0);

    return totalItems / boms.length;
  }

  calculateCostVariance(materials, orders) {
    const materialCosts = materials.map(m => m.current_cost || 0);
    const orderCosts = orders.map(o => o.total_cost || 0);
    
    const materialVariance = this.calculateVariance(materialCosts);
    const orderVariance = this.calculateVariance(orderCosts);

    return {
      materialCostVariance: materialVariance,
      orderCostVariance: orderVariance
    };
  }

  calculateVariance(values) {
    if (values.length === 0) return 0;
    
    const mean = values.reduce((sum, val) => sum + val, 0) / values.length;
    const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
    
    return squaredDiffs.reduce((sum, val) => sum + val, 0) / values.length;
  }

  calculateProfitabilityIndex(orders) {
    const totalRevenue = orders.reduce((sum, o) => sum + (o.total_cost || 0), 0);
    const totalCost = orders.reduce((sum, o) => sum + ((o.total_cost || 0) * 0.7), 0); // Assume 70% cost ratio
    
    return totalCost > 0 ? (totalRevenue - totalCost) / totalCost : 0;
  }

  calculateMaterialUtilization(materials, boms) {
    const usedMaterials = new Set();
    
    boms.forEach(bom => {
      try {
        const items = JSON.parse(bom.items || '[]');
        items.forEach(item => usedMaterials.add(item.material_id));
      } catch {
        // Ignore parsing errors
      }
    });

    return materials.length > 0 ? usedMaterials.size / materials.length : 0;
  }

  calculateOrderFulfillmentRate(orders) {
    const fulfilledOrders = orders.filter(o => o.status === 'completed' || o.status === 'delivered');
    return orders.length > 0 ? fulfilledOrders.length / orders.length : 0;
  }

  // Generate cost efficiency insights
  calculateCostEfficiency(materials, orders) {
    const totalMaterialCost = materials.reduce((sum, m) => sum + (m.current_cost || 0), 0);
    const totalOrderValue = orders.reduce((sum, o) => sum + (o.total_cost || 0), 0);
    
    return {
      costPerOrder: orders.length > 0 ? totalMaterialCost / orders.length : 0,
      revenuePerMaterial: materials.length > 0 ? totalOrderValue / materials.length : 0,
      efficiencyRatio: totalMaterialCost > 0 ? totalOrderValue / totalMaterialCost : 0
    };
  }

  // Generate actionable insights
  generateCostInsights(materialTrend, orderTrend, efficiency) {
    const insights = [];

    // Material cost trend insights
    const recentMaterialCosts = materialTrend.slice(-3);
    const materialTrendDirection = recentMaterialCosts[2]?.avgCost > recentMaterialCosts[0]?.avgCost ? 'increasing' : 'decreasing';
    
    if (materialTrendDirection === 'increasing') {
      insights.push({
        type: 'warning',
        title: 'Rising Material Costs',
        description: 'Material costs have been increasing over the past 3 months. Consider bulk purchasing or alternative suppliers.',
        impact: 'high'
      });
    }

    // Order value insights
    const recentOrderValues = orderTrend.slice(-3);
    const avgRecentOrders = recentOrderValues.reduce((sum, o) => sum + o.totalValue, 0) / 3;
    
    if (avgRecentOrders > efficiency.revenuePerMaterial * 1.2) {
      insights.push({
        type: 'success',
        title: 'Strong Order Performance',
        description: 'Recent order values are above average. This is a good time to optimize inventory levels.',
        impact: 'medium'
      });
    }

    // Efficiency insights
    if (efficiency.efficiencyRatio < 1.5) {
      insights.push({
        type: 'warning',
        title: 'Low Cost Efficiency',
        description: 'Revenue to material cost ratio is below optimal. Review pricing strategy or reduce material costs.',
        impact: 'high'
      });
    }

    return insights;
  }

  // Generate recommendations based on analytics
  generateRecommendations(demandForecast, inventoryOptimization, riskAssessment) {
    const recommendations = [];

    // Demand-based recommendations
    if (demandForecast.trend === 'increasing') {
      recommendations.push({
        category: 'inventory',
        priority: 'high',
        title: 'Increase Inventory Levels',
        description: 'Demand is trending upward. Consider increasing inventory to meet future demand.',
        action: 'Review and increase safety stock levels for high-demand items.'
      });
    }

    // Inventory optimization recommendations
    if (inventoryOptimization.turnoverRate < 2) {
      recommendations.push({
        category: 'efficiency',
        priority: 'medium',
        title: 'Improve Inventory Turnover',
        description: 'Inventory turnover is below industry standards. Focus on moving slow-moving items.',
        action: 'Identify and promote slow-moving inventory or consider liquidation.'
      });
    }

    return recommendations;
  }

  // Assess supply chain risks
  assessSupplyRisks(materials, orders) {
    const risks = [];

    // Single supplier risk
    const supplierCount = new Set(materials.map(m => m.supplier)).size;
    if (supplierCount < materials.length * 0.3) {
      risks.push({
        type: 'supplier_concentration',
        level: 'high',
        description: 'High dependency on few suppliers increases supply chain risk.'
      });
    }

    // High-cost material risk
    const highCostMaterials = materials.filter(m => (m.current_cost || 0) > 100);
    if (highCostMaterials.length > materials.length * 0.2) {
      risks.push({
        type: 'cost_volatility',
        level: 'medium',
        description: 'High percentage of expensive materials may impact cost stability.'
      });
    }

    return {
      risks,
      overallRiskLevel: risks.length > 2 ? 'high' : risks.length > 0 ? 'medium' : 'low'
    };
  }

  // Optimize inventory levels
  optimizeInventory(materials, orders) {
    const optimization = {
      recommendations: [],
      turnoverRate: this.calculateInventoryTurnover(materials, orders),
      overstockedItems: [],
      understockedItems: []
    };

    materials.forEach(material => {
      const usage = this.calculateMaterialUsage(material, orders);
      const currentStock = material.quantity || 0;
      const optimalStock = usage.avgMonthlyUsage * 2; // 2-month safety stock

      if (currentStock > optimalStock * 1.5) {
        optimization.overstockedItems.push({
          material: material.name,
          currentStock,
          optimalStock,
          excessStock: currentStock - optimalStock
        });
      } else if (currentStock < optimalStock * 0.5) {
        optimization.understockedItems.push({
          material: material.name,
          currentStock,
          optimalStock,
          shortfall: optimalStock - currentStock
        });
      }
    });

    return optimization;
  }

  // Calculate material usage patterns
  calculateMaterialUsage(material, orders) {
    // Simplified usage calculation (in real implementation, this would track actual material consumption)
    const recentOrders = orders.filter(o => moment(o.created_at).isAfter(moment().subtract(3, 'months')));
    const avgMonthlyUsage = recentOrders.length / 3;

    return {
      avgMonthlyUsage,
      trend: 'stable' // Simplified
    };
  }

  // Analyze BOM efficiency
  analyzeBOMEfficiency(boms, materials) {
    const efficiency = {
      avgComplexity: this.calculateBOMComplexity(boms),
      costOptimization: [],
      standardization: []
    };

    // Analyze each BOM for optimization opportunities
    boms.forEach(bom => {
      try {
        const items = JSON.parse(bom.items || '[]');
        const totalCost = items.reduce((sum, item) => {
          const material = materials.find(m => m.id === item.material_id);
          return sum + ((material?.current_cost || 0) * (item.quantity || 1));
        }, 0);

        if (totalCost > 1000) { // High-cost BOMs
          efficiency.costOptimization.push({
            bomId: bom.id,
            name: bom.name,
            totalCost,
            recommendation: 'Review for cost reduction opportunities'
          });
        }
      } catch {
        // Ignore parsing errors
      }
    });

    return efficiency;
  }
}

module.exports = new AnalyticsEngine();