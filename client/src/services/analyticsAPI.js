import axios from 'axios';

// Resolve API base URL
const RAW_API_BASE_URL = (process.env.REACT_APP_API_URL || 'http://localhost:3001/api');
const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');

class AnalyticsAPI {
  constructor() {
    this.baseURL = `${API_BASE_URL}/analytics`;
  }

  // Get comprehensive dashboard analytics
  async getDashboardAnalytics(timeRange = '6months') {
    try {
      const response = await axios.get(`${this.baseURL}/dashboard`, {
        params: { timeRange }
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching dashboard analytics:', error);
      throw error;
    }
  }

  // Get cost trend analysis
  async getCostTrends(timeRange = '12months', category = null) {
    try {
      const params = { timeRange };
      if (category) params.category = category;
      
      const response = await axios.get(`${this.baseURL}/cost-trends`, { params });
      return response.data;
    } catch (error) {
      console.error('Error fetching cost trends:', error);
      throw error;
    }
  }

  // Get predictive insights
  async getPredictiveInsights() {
    try {
      const response = await axios.get(`${this.baseURL}/predictive-insights`);
      return response.data;
    } catch (error) {
      console.error('Error fetching predictive insights:', error);
      throw error;
    }
  }

  // Get advanced KPIs
  async getAdvancedKPIs(period = 'current') {
    try {
      const response = await axios.get(`${this.baseURL}/kpis`, {
        params: { period }
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching advanced KPIs:', error);
      throw error;
    }
  }

  // Get inventory optimization recommendations
  async getInventoryOptimization() {
    try {
      const response = await axios.get(`${this.baseURL}/inventory-optimization`);
      return response.data;
    } catch (error) {
      console.error('Error fetching inventory optimization:', error);
      throw error;
    }
  }

  // Get supply chain risk assessment
  async getRiskAssessment() {
    try {
      const response = await axios.get(`${this.baseURL}/risk-assessment`);
      return response.data;
    } catch (error) {
      console.error('Error fetching risk assessment:', error);
      throw error;
    }
  }

  // Get material performance analysis
  async getMaterialPerformance(materialId = null, timeRange = '6months') {
    try {
      const params = { timeRange };
      if (materialId) params.materialId = materialId;
      
      const response = await axios.get(`${this.baseURL}/material-performance`, { params });
      return response.data;
    } catch (error) {
      console.error('Error fetching material performance:', error);
      throw error;
    }
  }

  // Clear analytics cache
  async clearCache() {
    try {
      const response = await axios.post(`${this.baseURL}/clear-cache`);
      return response.data;
    } catch (error) {
      console.error('Error clearing analytics cache:', error);
      throw error;
    }
  }

  // Helper method to format analytics data for charts
  formatChartData(data, type) {
    switch (type) {
      case 'line':
        return {
          labels: data.map(item => item.month || item.label),
          datasets: [{
            label: 'Value',
            data: data.map(item => item.value || item.count),
            borderColor: '#1890ff',
            backgroundColor: 'rgba(24, 144, 255, 0.1)',
            tension: 0.4
          }]
        };

      case 'bar':
        return {
          labels: data.map(item => item.label || item.name),
          datasets: [{
            label: 'Count',
            data: data.map(item => item.count || item.value),
            backgroundColor: [
              '#1890ff', '#52c41a', '#faad14', '#f5222d', '#722ed1',
              '#13c2c2', '#eb2f96', '#fa8c16', '#a0d911', '#2f54eb'
            ]
          }]
        };

      case 'pie':
        return {
          labels: data.map(item => item.name || item.label),
          datasets: [{
            data: data.map(item => item.count || item.value),
            backgroundColor: [
              '#1890ff', '#52c41a', '#faad14', '#f5222d', '#722ed1',
              '#13c2c2', '#eb2f96', '#fa8c16', '#a0d911', '#2f54eb'
            ]
          }]
        };

      default:
        return data;
    }
  }

  // Helper method to calculate percentage change
  calculatePercentageChange(current, previous) {
    if (!previous || previous === 0) return 0;
    return ((current - previous) / previous) * 100;
  }

  // Helper method to format currency
  formatCurrency(amount, currency = 'EGP') {
    const map = { 'L.E': 'EGP' };
    const iso = map[currency] || currency || 'EGP';
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: iso
      }).format(amount);
    } catch (_) {
      // Fallback: show with custom label
      const label = currency || 'L.E';
      return `${label} ${Number(amount || 0).toFixed(2)}`;
    }
  }

  // Helper method to format percentage
  formatPercentage(value, decimals = 1) {
    return `${value.toFixed(decimals)}%`;
  }

  // Helper method to determine trend direction
  getTrendDirection(current, previous) {
    if (current > previous) return 'up';
    if (current < previous) return 'down';
    return 'stable';
  }

  // Helper method to get trend color
  getTrendColor(direction, inverse = false) {
    const colors = {
      up: inverse ? '#f5222d' : '#52c41a',
      down: inverse ? '#52c41a' : '#f5222d',
      stable: '#faad14'
    };
    return colors[direction] || '#666';
  }

  // Helper method to format large numbers
  formatLargeNumber(num) {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + 'K';
    }
    return num.toString();
  }

  // Helper method to get insight severity color
  getInsightSeverityColor(severity) {
    const colors = {
      high: '#f5222d',
      medium: '#faad14',
      low: '#52c41a',
      info: '#1890ff'
    };
    return colors[severity] || '#666';
  }

  // Helper method to get risk level color
  getRiskLevelColor(level) {
    const colors = {
      high: '#f5222d',
      medium: '#faad14',
      low: '#52c41a'
    };
    return colors[level] || '#666';
  }
}

export default new AnalyticsAPI();
