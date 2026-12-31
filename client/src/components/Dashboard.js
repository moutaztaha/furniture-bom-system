import React, { useState, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useLocalization } from '../context/LocalizationContext';
import { Card, Row, Col, Statistic, Typography, Tag, Avatar, Select, Button, Space, Alert, Spin, message } from 'antd';
import { PlusOutlined, FileTextOutlined, ShoppingCartOutlined, DollarCircleOutlined, RiseOutlined, ClockCircleOutlined, DatabaseOutlined, DollarOutlined, BarChartOutlined, LineChartOutlined, PieChartOutlined, ArrowUpOutlined, ArrowDownOutlined, CheckCircleOutlined, SyncOutlined } from '@ant-design/icons';
import { materialsAPI, bomsAPI, ordersAPI, reportsAPI, healthAPI } from '../services/api';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const Dashboard = () => {
  const {
    actions
  } = useAppContext();
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(true);
  const [healthStatus, setHealthStatus] = useState(null);
  const [stats, setStats] = useState({
    materialsCount: 0,
    bomsCount: 0,
    ordersCount: 0,
    purchaseOrdersCount: 0
  });
  const [recentActivity, setRecentActivity] = useState([]);
  const [error, setError] = useState(null);
  const [analyticsData, setAnalyticsData] = useState({
    monthlyOrders: [],
    materialsCostTrend: [],
    bomsByCategory: [],
    topMaterials: []
  });
  const [analyticsTimeRange, setAnalyticsTimeRange] = useState('6months');

  // Lazy-loaded charts state and runtime registration
  const [chartsReady, setChartsReady] = useState(false);
  const [Charts, setCharts] = useState({
    Bar: null,
    Line: null,
    Pie: null
  });
  useEffect(() => {
    let mounted = true;
    Promise.all([import('chart.js'), import('react-chartjs-2')]).then(([chartJs, rcharts]) => {
      if (!mounted) return;
      const {
        Chart: ChartJS,
        CategoryScale,
        LinearScale,
        BarElement,
        LineElement,
        PointElement,
        ArcElement,
        Title,
        Tooltip,
        Legend,
        Filler
      } = chartJs;
      ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, ArcElement, Title, Tooltip, Legend, Filler);
      const {
        Bar,
        Line,
        Pie
      } = rcharts;
      setCharts({
        Bar,
        Line,
        Pie
      });
      setChartsReady(true);
    }).catch(err => {
      console.error('Failed to load chart libraries:', err);
      message.error('Failed to load charts');
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Load dashboard data
  const loadDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Check health status
      const healthResponse = await healthAPI.check();
      setHealthStatus(healthResponse.data);

      // Load statistics in parallel
      const [materialsRes, bomsRes, ordersRes, purchaseOrdersRes] = await Promise.all([materialsAPI.getAll().catch(() => ({
        data: []
      })), bomsAPI.getAll().catch(() => ({
        data: []
      })), ordersAPI.getAll().catch(() => ({
        data: []
      })), reportsAPI.getPurchaseOrders().catch(() => ({
        data: []
      }))]);

      // Extract data arrays from paginated responses
      const materialsData = Array.isArray(materialsRes.data) ? materialsRes.data : materialsRes.data?.data || [];
      const bomsData = Array.isArray(bomsRes.data) ? bomsRes.data : bomsRes.data?.data || [];
      const ordersData = Array.isArray(ordersRes.data) ? ordersRes.data : ordersRes.data?.data || [];
      const purchaseOrdersData = Array.isArray(purchaseOrdersRes.data) ? purchaseOrdersRes.data : purchaseOrdersRes.data?.data || [];

      // Use total from pagination if provided, otherwise fallback to current page length
      const materialsTotal = Array.isArray(materialsRes.data) ? materialsRes.data.length : materialsRes.data?.pagination?.total ?? materialsData.length;
      const bomsTotal = Array.isArray(bomsRes.data) ? bomsRes.data.length : bomsRes.data?.pagination?.total ?? bomsData.length;
      const ordersTotal = Array.isArray(ordersRes.data) ? ordersRes.data.length : ordersRes.data?.pagination?.total ?? ordersData.length;
      const purchaseOrdersTotal = Array.isArray(purchaseOrdersRes.data) ? purchaseOrdersRes.data.length : purchaseOrdersRes.data?.pagination?.total ?? purchaseOrdersData.length;
      setStats({
        materialsCount: materialsTotal,
        bomsCount: bomsTotal,
        ordersCount: ordersTotal,
        purchaseOrdersCount: purchaseOrdersTotal
      });

      // Generate recent activity from orders (most recent first)
      const recentOrders = ordersData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 5).map(order => ({
        id: order.id,
        title: `Order #${order.order_number || order.id}`,
        description: `${order.customer_name || 'Unknown Customer'} • ${new Date(order.created_at).toLocaleDateString()}`,
        status: order.status,
        type: 'order'
      }));
      setRecentActivity(recentOrders);

      // Generate analytics data
      generateAnalyticsData(materialsData, bomsData, ordersData, purchaseOrdersData);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
      setError('Failed to load dashboard data. Please check if the server is running.');
    } finally {
      setLoading(false);
    }
  };

  // Generate analytics data for charts
  const generateAnalyticsData = (materials, boms, orders, purchaseOrders) => {
    // Monthly orders trend (last 6 months)
    const monthlyOrdersData = generateMonthlyOrdersData(orders);

    // Materials cost trend
    const materialsCostData = generateMaterialsCostTrend(materials);

    // BOMs by category (if categories exist)
    const bomsCategoryData = generateBomsCategoryData(boms);

    // Top materials by usage/cost
    const topMaterialsData = generateTopMaterialsData(materials);
    setAnalyticsData({
      monthlyOrders: monthlyOrdersData,
      materialsCostTrend: materialsCostData,
      bomsByCategory: bomsCategoryData,
      topMaterials: topMaterialsData
    });
  };

  // Generate monthly orders data
  const generateMonthlyOrdersData = orders => {
    const months = [];
    const now = new Date();

    // Generate last 6 months
    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        month: date.toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric'
        }),
        orders: 0,
        value: 0
      });
    }

    // Count orders by month
    orders.forEach(order => {
      const orderDate = new Date(order.created_at);
      const monthKey = orderDate.toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric'
      });
      const monthData = months.find(m => m.month === monthKey);
      if (monthData) {
        monthData.orders += 1;
        monthData.value += order.total_cost || 0;
      }
    });
    return months;
  };

  // Generate materials cost trend
  const generateMaterialsCostTrend = materials => {
    const costRanges = [{
      range: '$0-10',
      min: 0,
      max: 10,
      count: 0
    }, {
      range: '$10-50',
      min: 10,
      max: 50,
      count: 0
    }, {
      range: '$50-100',
      min: 50,
      max: 100,
      count: 0
    }, {
      range: '$100-500',
      min: 100,
      max: 500,
      count: 0
    }, {
      range: '$500+',
      min: 500,
      max: Infinity,
      count: 0
    }];
    materials.forEach(material => {
      const cost = parseFloat(material.current_cost) || 0;
      const range = costRanges.find(r => cost >= r.min && cost < r.max);
      if (range) range.count++;
    });
    return costRanges;
  };

  // Generate BOMs category data
  const generateBomsCategoryData = boms => {
    const categories = {};
    boms.forEach(bom => {
      const category = bom.category || 'Uncategorized';
      categories[category] = (categories[category] || 0) + 1;
    });
    return Object.entries(categories).map(([name, count]) => ({
      name,
      count
    }));
  };

  // Generate top materials data
  const generateTopMaterialsData = materials => {
    return materials.sort((a, b) => (parseFloat(b.current_cost) || 0) - (parseFloat(a.current_cost) || 0)).slice(0, 5).map(material => ({
      name: material.name,
      cost: parseFloat(material.current_cost) || 0,
      unit: material.unit || 'pcs'
    }));
  };
  useEffect(() => {
    loadDashboardData();
  }, []);
  if (loading) {
    return <div style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      height: '80vh',
      flexDirection: 'column'
    }}>
      <Spin size="large" />
      <Text type="secondary" style={{
        marginTop: 16
      }}>{t('common.loading')}</Text>
    </div>;
  }
  return <div style={{
    padding: '24px',
    maxWidth: '1600px',
    margin: '0 auto'
  }}>
    {/* Header */}
    <div style={{
      marginBottom: '32px',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }}>
      <div>
        <Title level={2} style={{
          marginBottom: 0,
          fontWeight: 700
        }}>{t('dashboard.title')}</Title>
        <Text type="secondary">{t('dashboard.overview')}</Text>
      </div>
      <Space>
        <Button icon={<SyncOutlined />} onClick={loadDashboardData}>{t('common.refresh')}</Button>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => actions.setActiveTab('orders')}>{t('dashboard.newOrder')}</Button>
      </Space>
    </div>

    {/* Error Alert */}
    {error && <Alert title={t('dashboard.connectionError')} description={error} type="error" showIcon closable style={{
      marginBottom: '24px',
      borderRadius: '8px'
    }} action={<Button size="small" onClick={loadDashboardData}>{t('dashboard.retry')}</Button>} />}

    {/* Statistics Cards */}
    <Row gutter={[24, 24]} style={{
      marginBottom: '32px'
    }}>
      <Col xs={24} sm={12} lg={6}>
        <Card variant="borderless" hoverable>
          <Statistic title={t('dashboard.totalMaterials')} value={stats.materialsCount} prefix={<DatabaseOutlined style={{
            color: '#2563eb',
            background: '#eff6ff',
            padding: '8px',
            borderRadius: '8px'
          }} />} styles={{
            content: {
              fontWeight: 700,
              color: '#1e293b'
            }
          }} />
        </Card>
      </Col>

      <Col xs={24} sm={12} lg={6}>
        <Card variant="borderless" hoverable>
          <Statistic title={t('dashboard.activeBOMs')} value={stats.bomsCount} prefix={<FileTextOutlined style={{
            color: '#10b981',
            background: '#ecfdf5',
            padding: '8px',
            borderRadius: '8px'
          }} />} styles={{
            content: {
              fontWeight: 700,
              color: '#1e293b'
            }
          }} />
        </Card>
      </Col>

      <Col xs={24} sm={12} lg={6}>
        <Card variant="borderless" hoverable>
          <Statistic title={t('dashboard.totalOrders')} value={stats.ordersCount} prefix={<ShoppingCartOutlined style={{
            color: '#f59e0b',
            background: '#fffbeb',
            padding: '8px',
            borderRadius: '8px'
          }} />} styles={{
            content: {
              fontWeight: 700,
              color: '#1e293b'
            }
          }} />
        </Card>
      </Col>

      <Col xs={24} sm={12} lg={6}>
        <Card variant="borderless" hoverable>
          <Statistic title={t('dashboard.purchaseOrders')} value={stats.purchaseOrdersCount} prefix={<DollarOutlined style={{
            color: '#ef4444',
            background: '#fef2f2',
            padding: '8px',
            borderRadius: '8px'
          }} />} styles={{
            content: {
              fontWeight: 700,
              color: '#1e293b'
            }
          }} />
        </Card>
      </Col>
    </Row>

    {/* Analytics Charts Section */}
    <Row gutter={[24, 24]} style={{
      marginBottom: '32px'
    }}>
      {/* Monthly Orders Chart */}
      <Col xs={24} lg={16}>
        <Card variant="borderless" title={<Space><LineChartOutlined style={{
          color: '#2563eb'
        }} /> <Text strong>{t('dashboard.ordersTrend')}</Text></Space>} extra={<Select value={analyticsTimeRange} onChange={setAnalyticsTimeRange} size="small" style={{
          width: 120
        }}>
          <Option value="3months">{t('dashboard.months3')}</Option>
          <Option value="6months">{t('dashboard.months6')}</Option>
          <Option value="1year">{t('dashboard.year1')}</Option>
        </Select>} style={{
          height: '100%'
        }}>
          <div style={{
            height: '350px'
          }}>
            {analyticsData.monthlyOrders.length > 0 ? (
              <Charts.Line data={{
                labels: analyticsData.monthlyOrders.map(item => item.month),
                datasets: [{
                  label: t("auto.orders"),
                  data: analyticsData.monthlyOrders.map(item => item.orders),
                  borderColor: '#2563eb',
                  backgroundColor: 'rgba(37, 99, 235, 0.1)',
                  fill: true,
                  tension: 0.4,
                  pointRadius: 4,
                  pointHoverRadius: 6
                }]
              }} options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    display: false
                  }
                },
                scales: {
                  y: {
                    beginAtZero: true,
                    grid: {
                      borderDash: [2, 4]
                    }
                  },
                  x: {
                    grid: {
                      display: false
                    }
                  }
                }
              }} />
            ) : (
              <div style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                height: '100%'
              }}>
                <Spin />
              </div>
            )}
          </div>
        </Card>
      </Col>

      {/* Recent Activity */}
      <Col xs={24} lg={8}>
        <Card variant="borderless" title={<Space><ClockCircleOutlined style={{
          color: '#f59e0b'
        }} /> <Text strong>{t('dashboard.recentActivity')}</Text></Space>} style={{
          height: '100%'
        }}>
          <div style={{
            display: 'flex',
            flexDirection: 'column'
          }}>
            {recentActivity.map((item, index) => <div key={index} style={{
              display: 'flex',
              alignItems: 'flex-start',
              padding: '12px 0',
              borderBottom: index < recentActivity.length - 1 ? '1px solid #f0f0f0' : 'none'
            }}>
              <Avatar icon={<ShoppingCartOutlined />} style={{
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                marginRight: '16px',
                flexShrink: 0
              }} />
              <div style={{
                flex: 1
              }}>
                <Text strong style={{
                  display: 'block'
                }}>{item.title}</Text>
                <Space orientation="vertical" size={0} style={{
                  width: '100%'
                }}>
                  <Text type="secondary" style={{
                    fontSize: '12px'
                  }}>{item.description}</Text>
                  <div style={{
                    marginTop: 4
                  }}>
                    <Tag color={item.status === 'CONFIRMED' ? 'green' : 'blue'}>{item.status || 'PENDING'}</Tag>
                  </div>
                </Space>
              </div>
            </div>)}
            {recentActivity.length === 0 && <div style={{
              textAlign: 'center',
              padding: '24px',
              color: '#999'
            }}>{t('dashboard.noRecentActivity')}</div>}
          </div>
        </Card>
      </Col>
    </Row>

    <Row gutter={[24, 24]}>
      {/* Top Materials */}
      <Col xs={24} lg={12}>
        <Card variant="borderless" title={<Space><DollarCircleOutlined style={{
          color: '#10b981'
        }} /> <Text strong>{t('dashboard.topMaterialsByCost')}</Text></Space>}>
          <div style={{
            display: 'flex',
            flexDirection: 'column'
          }}>
            {analyticsData.topMaterials.map((item, index) => <div key={index} style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 0',
              borderBottom: index < analyticsData.topMaterials.length - 1 ? '1px solid #f0f0f0' : 'none'
            }}>
              <div style={{
                display: 'flex',
                alignItems: 'center'
              }}>
                <Avatar style={{
                  backgroundColor: index < 3 ? '#fef3c7' : '#f3f4f6',
                  color: index < 3 ? '#d97706' : '#6b7280',
                  marginRight: '16px',
                  flexShrink: 0
                }}>
                  {index + 1}
                </Avatar>
                <div>
                  <Text strong style={{
                    display: 'block'
                  }}>{item.name}</Text>
                  <Text type="secondary" style={{
                    fontSize: '12px'
                  }}>{item.unit}</Text>
                </div>
              </div>
              <Text strong>${item.cost.toFixed(2)}</Text>
            </div>)}
            {analyticsData.topMaterials.length === 0 && <div style={{
              textAlign: 'center',
              padding: '24px',
              color: '#999'
            }}>{t('common.noData')}</div>}
          </div>
        </Card>
      </Col>

      {/* BOMs by Category */}
      <Col xs={24} lg={12}>
        <Card variant="borderless" title={<Space><PieChartOutlined style={{
          color: '#8b5cf6'
        }} /> <Text strong>{t('dashboard.bomDistribution')}</Text></Space>}>
          <div style={{
            height: '300px',
            display: 'flex',
            justifyContent: 'center'
          }}>
            {analyticsData.bomsByCategory.length > 0 ? (
              <Charts.Pie data={{
                labels: analyticsData.bomsByCategory.map(item => item.name),
                datasets: [{
                  data: analyticsData.bomsByCategory.map(item => item.count),
                  backgroundColor: ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'],
                  borderWidth: 0
                }]
              }} options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    position: 'right'
                  }
                }
              }} />
            ) : (
              <div style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                height: '100%'
              }}>
                <Text type="secondary">{t('common.noData')}</Text>
              </div>
            )}
          </div>
        </Card>
      </Col>
    </Row>
  </div>;
};
export default Dashboard;