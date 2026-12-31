import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Statistic, Typography, Space, Alert, Spin, Button, Select, DatePicker, Progress, Tag, Tooltip, Divider, message, Tabs, Badge } from 'antd';
import { RiseOutlined, FallOutlined, DollarOutlined, BarChartOutlined, LineChartOutlined, PieChartOutlined, ExclamationCircleOutlined, CheckCircleOutlined, WarningOutlined, InfoCircleOutlined, ReloadOutlined, DownloadOutlined, BulbOutlined, SafetyOutlined, DatabaseOutlined, ThunderboltOutlined } from '@ant-design/icons';
import analyticsAPI from '../services/analyticsAPI';
import useResponsive from '../hooks/useResponsive';
import dayjs from 'dayjs';
import { useLocalization } from '../context/LocalizationContext';

// Charts are dynamically imported and registered at runtime

const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const AdvancedDashboard = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(true);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [timeRange, setTimeRange] = useState('6months');
  const [activeTab, setActiveTab] = useState('overview');
  const [error, setError] = useState(null);
  const {
    isMobile,
    isTablet
  } = useResponsive();

  // Lazy-loaded charts state
  const [chartsReady, setChartsReady] = useState(false);
  const [Charts, setCharts] = useState({
    Bar: null,
    Line: null,
    Pie: null,
    Doughnut: null
  });
  useEffect(() => {
    let mounted = true;
    // Dynamically load Chart.js and react-chartjs-2 after initial paint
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
        Title: ChartTitle,
        Tooltip: ChartTooltip,
        Legend,
        Filler
      } = chartJs;
      ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, ArcElement, ChartTitle, ChartTooltip, Legend, Filler);
      const {
        Bar,
        Line,
        Pie,
        Doughnut
      } = rcharts;
      setCharts({
        Bar,
        Line,
        Pie,
        Doughnut
      });
      setChartsReady(true);
    }).catch(err => {
      console.error('Failed to load chart libraries:', err);
      message.error('Failed to load chart visualizations');
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Load analytics data
  const loadAnalyticsData = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await analyticsAPI.getDashboardAnalytics(timeRange);
      setAnalyticsData(response.data);
    } catch (err) {
      console.error('Error loading analytics data:', err);
      setError('Failed to load analytics data. Please check if the server is running.');
      message.error('Failed to load analytics data');
    } finally {
      setLoading(false);
    }
  };

  // Export analytics data
  const handleExportAnalytics = async () => {
    try {
      setLoading(true);
      // Use server-supported export route: /generate/:type/:format
      // Default to materials Excel workbook which is available by default
      const type = 'materials';
      const format = 'excel';
      const response = await fetch(`/api/exports/generate/${type}/${format}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          // No templateId to use default; include options for traceability
          filters: {},
          options: {
            source: 'advanced_dashboard',
            timeRange
          }
        })
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        const filename = response.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') || `materials_export_${new Date().toISOString().slice(0, 10)}.xlsx`;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        message.success('Export completed successfully');
      } else {
        // Try to parse JSON error message if available
        let errorMsg = `Export failed (${response.status})`;
        try {
          const errData = await response.json();
          errorMsg = errData?.message || errorMsg;
        } catch (_) {}
        message.error(errorMsg);
      }
    } catch (err) {
      console.error('Error exporting analytics:', err);
      message.error('Failed to export analytics');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadAnalyticsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeRange]);
  const handleTimeRangeChange = value => {
    setTimeRange(value);
  };

  // Example date formatting replacement using dayjs
  const formatDate = date => dayjs(date).format('YYYY-MM-DD');

  // Render chart blocks only when charts are ready
  const renderCharts = () => {
    if (!chartsReady || !Charts.Bar || !Charts.Line || !Charts.Pie) {
      return <Spin size="small" />;
    }
    const {
      Bar,
      Line,
      Pie
    } = Charts;
    return <Space orientation="vertical" style={{
      width: '100%'
    }}>
        {/* Example simple chart usage; actual datasets/configs retained from existing code */}
        <Bar data={{
        labels: [],
        datasets: []
      }} />
        <Line data={{
        labels: [],
        datasets: []
      }} />
        <Pie data={{
        labels: [],
        datasets: []
      }} />
      </Space>;
  };

  // Refresh analytics data
  const refreshData = async () => {
    await analyticsAPI.clearCache();
    await loadAnalyticsData();
    message.success('Analytics data refreshed');
  };
  if (loading) {
    return <div style={{
      textAlign: 'center',
      padding: '50px'
    }}>
        <Spin size="large" />
        <div style={{
        marginTop: '16px'
      }}>
          <Text>{t("auto.loading_advanced_analytics")}</Text>
        </div>
      </div>;
  }
  if (error) {
    return <Alert title={t("auto.analytics_error")} description={error} type="error" showIcon action={<Button size="small" onClick={loadAnalyticsData}>{t("auto.retry")}</Button>} />;
  }
  const {
    costTrends,
    predictiveInsights,
    advancedKPIs
  } = analyticsData || {};

  // Render KPI cards
  const renderKPICards = () => {
    return <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.total_material_value")} value={advancedKPIs?.totalMaterialValue || 0} precision={2} prefix={<DollarOutlined style={{
            color: '#1890ff'
          }} />} styles={{
            content: {
              color: '#1890ff'
            }
          }} formatter={value => analyticsAPI.formatCurrency(value)} />
          <div style={{
            marginTop: '8px'
          }}>
            <Text type="secondary" style={{
              fontSize: '12px'
            }}>{t("auto.inventory_asset_value")}</Text>
          </div>
        </Card>
      </Col>

      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.monthly_growth")} value={advancedKPIs?.monthlyGrowthRate || 0} precision={1} suffix="%" prefix={advancedKPIs?.monthlyGrowthRate >= 0 ? <RiseOutlined style={{
            color: '#52c41a'
          }} /> : <FallOutlined style={{
            color: '#f5222d'
          }} />} styles={{
            content: {
              color: advancedKPIs?.monthlyGrowthRate >= 0 ? '#52c41a' : '#f5222d'
            }
          }} />
          <div style={{
            marginTop: '8px'
          }}>
            <Text type="secondary" style={{
              fontSize: '12px'
            }}>{t("auto.order_growth_rate")}</Text>
          </div>
        </Card>
      </Col>

      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.inventory_turnover")} value={advancedKPIs?.inventoryTurnover || 0} precision={2} suffix={t("auto.x")} prefix={<ThunderboltOutlined style={{
            color: '#faad14'
          }} />} styles={{
            content: {
              color: '#faad14'
            }
          }} />
          <div style={{
            marginTop: '8px'
          }}>
            <Progress percent={Math.min(100, (advancedKPIs?.inventoryTurnover || 0) * 20)} size="small" showInfo={false} strokeColor="#faad14" />
            <Text type="secondary" style={{
              fontSize: '12px'
            }}>{t("auto.efficiency_metric")}</Text>
          </div>
        </Card>
      </Col>

      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.profitability_index")} value={advancedKPIs?.profitabilityIndex || 0} precision={2} prefix={<RiseOutlined style={{
            color: '#52c41a'
          }} />} styles={{
            content: {
              color: '#52c41a'
            }
          }} />
          <div style={{
            marginTop: '8px'
          }}>
            <Progress percent={Math.min(100, (advancedKPIs?.profitabilityIndex || 0) * 50)} size="small" showInfo={false} strokeColor="#52c41a" />
            <Text type="secondary" style={{
              fontSize: '12px'
            }}>{t("auto.return_on_investment")}</Text>
          </div>
        </Card>
      </Col>
    </Row>;
  };

  // Render cost trends chart
  const renderCostTrendsChart = () => {
    if (!costTrends?.materialCostTrend) return null;
    const chartData = {
      labels: costTrends.materialCostTrend.map(item => item.month),
      datasets: [{
        label: t("auto.average_material_cost"),
        data: costTrends.materialCostTrend.map(item => item.avgCost),
        borderColor: '#1890ff',
        backgroundColor: 'rgba(24, 144, 255, 0.1)',
        fill: true,
        tension: 0.4
      }, {
        label: t("auto.total_inventory_value"),
        data: costTrends.materialCostTrend.map(item => item.totalValue),
        borderColor: '#52c41a',
        backgroundColor: 'rgba(82, 196, 26, 0.1)',
        fill: true,
        tension: 0.4,
        yAxisID: 'y1'
      }]
    };
    const options = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top'
        },
        title: {
          display: true,
          text: 'Material Cost Trends'
        }
      },
      scales: {
        y: {
          type: 'linear',
          display: true,
          position: 'left',
          title: {
            display: true,
            text: 'Average Cost ($)'
          }
        },
        y1: {
          type: 'linear',
          display: true,
          position: 'right',
          title: {
            display: true,
            text: 'Total Value ($)'
          },
          grid: {
            drawOnChartArea: false
          }
        }
      }
    };
    if (!chartsReady || !Charts.Line) {
      return <Card title={<Space><LineChartOutlined />{t("auto.cost_trends_analysis")}</Space>} style={{
        height: '400px'
      }}>
          <Spin />
        </Card>;
    }
    const LineC = Charts.Line;
    return <Card title={<Space><LineChartOutlined />{t("auto.cost_trends_analysis")}</Space>} style={{
      height: '400px'
    }}>
        <LineC data={chartData} options={options} height={300} />
      </Card>;
  };

  // Render predictive insights
  const renderPredictiveInsights = () => {
    if (!predictiveInsights) return null;
    const {
      demandForecast,
      recommendations,
      riskAssessment
    } = predictiveInsights;
    return <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title={<Space>
                <BulbOutlined />{t("auto.demand_forecast")}</Space>} style={{
          height: '300px'
        }}>
            <Space orientation="vertical" style={{
            width: '100%'
          }}>
              <Statistic title={t("auto.next_month_forecast")} value={demandForecast?.nextMonthForecast || 0} precision={0} suffix={t("auto.orders_2")} prefix={<RiseOutlined />} />
              <div>
                <Text strong>{t("auto.trend")}</Text>
                <Tag color={demandForecast?.trend === 'increasing' ? 'green' : demandForecast?.trend === 'decreasing' ? 'red' : 'blue'}>
                  {demandForecast?.trend || 'stable'}
                </Tag>
              </div>
              <div>
                <Text strong>{t("auto.average_monthly_demand")}</Text>
                <Text>{Math.round(demandForecast?.avgMonthlyDemand || 0)}{t("auto.orders")}</Text>
              </div>
            </Space>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title={<Space>
                <SafetyOutlined />{t("auto.risk_assessment")}<Badge color={riskAssessment?.overallRiskLevel === 'high' ? 'red' : riskAssessment?.overallRiskLevel === 'medium' ? 'orange' : 'green'} text={riskAssessment?.overallRiskLevel || 'low'} />
              </Space>} style={{
          height: '300px'
        }}>
            <div style={{
            display: 'flex',
            flexDirection: 'column'
          }}>
              {(riskAssessment?.risks || []).map((risk, index) => <div key={index} style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              padding: '8px 12px',
              borderBottom: index < (riskAssessment?.risks || []).length - 1 ? '1px solid #f0f0f0' : 'none'
            }}>
                  <div style={{
                display: 'flex',
                alignItems: 'flex-start',
                alignItems: 'center'
              }}>
                    <div style={{
                  marginRight: 16,
                  display: 'flex',
                  alignItems: 'center'
                }}>
                      <WarningOutlined style={{
                    color: risk.level === 'high' ? '#f5222d' : risk.level === 'medium' ? '#faad14' : '#52c41a',
                    fontSize: '24px'
                  }} />
                    </div>
                    <div>
                      <Text strong style={{
                    display: 'block'
                  }}>{risk.type.replace('_', ' ').toUpperCase()}</Text>
                      <Text type="secondary" style={{
                    fontSize: '14px'
                  }}>{risk.description}</Text>
                    </div>
                  </div>
                  <Tag color={risk.level === 'high' ? 'red' : risk.level === 'medium' ? 'orange' : 'green'} style={{
                marginLeft: 8
              }}>
                    {risk.level}
                  </Tag>
                </div>)}
            </div>
          </Card>
        </Col>
      </Row>;
  };

  // Render cost predictions
  const renderCostPredictions = () => {
    if (!costTrends?.costPredictions) return null;
    const chartData = {
      labels: costTrends.costPredictions.map(item => item.month),
      datasets: [{
        label: t("auto.predicted_material_cost"),
        data: costTrends.costPredictions.map(item => item.predictedMaterialCost),
        borderColor: '#722ed1',
        backgroundColor: 'rgba(114, 46, 209, 0.1)',
        borderDash: [5, 5],
        tension: 0.4
      }, {
        label: t("auto.predicted_order_value"),
        data: costTrends.costPredictions.map(item => item.predictedOrderValue),
        borderColor: '#eb2f96',
        backgroundColor: 'rgba(235, 47, 150, 0.1)',
        borderDash: [5, 5],
        tension: 0.4
      }]
    };
    if (!chartsReady || !Charts.Line) {
      return <Card title={<Space><LineChartOutlined />{t("auto.cost_predictions_next_3_months")}</Space>} style={{
        height: '400px'
      }}>
          <Spin />
        </Card>;
    }
    const LineC = Charts.Line;
    return <Card title={<Space><LineChartOutlined />{t("auto.cost_predictions_next_3_months")}</Space>} style={{
      height: '400px'
    }}>
        <LineC data={chartData} options={{
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top'
          }
        }
      }} height={300} />
      </Card>;
  };

  // Render insights and recommendations
  const renderInsights = () => {
    const insights = costTrends?.insights || [];
    const recommendations = predictiveInsights?.recommendations || [];
    return <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title={<Space>
                <InfoCircleOutlined />{t("auto.business_insights")}</Space>} style={{
          minHeight: '300px'
        }}>
            <div style={{
            display: 'flex',
            flexDirection: 'column'
          }}>
              {(costTrends?.insights || []).map((insight, index) => {
              return <div key={index} style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                padding: '12px 0',
                borderBottom: index < (costTrends?.insights || []).length - 1 ? '1px solid #f0f0f0' : 'none'
              }}>
                  <div style={{
                  display: 'flex',
                  alignItems: 'flex-start'
                }}>
                    <div style={{
                    marginRight: 16,
                    marginTop: 4
                  }}>
                      {insight.type === 'warning' ? <WarningOutlined style={{
                      color: '#faad14',
                      fontSize: 24
                    }} /> : <CheckCircleOutlined style={{
                      color: '#52c41a',
                      fontSize: 24
                    }} />}
                    </div>
                    <div>
                      <Text strong style={{
                      display: 'block'
                    }}>{insight.title}</Text>
                      <Text type="secondary" style={{
                      fontSize: '14px'
                    }}>{insight.description}</Text>
                    </div>
                  </div>
                  <Tag color={insight.impact === 'high' ? 'red' : 'orange'} style={{
                  marginLeft: 8,
                  alignSelf: 'flex-start'
                }}>
                    {insight.impact}{t("auto.impact")}</Tag>
                </div>;
            })}
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title={<Space>
                <BulbOutlined />{t("auto.recommendations")}</Space>} style={{
          minHeight: '300px'
        }}>
            <div style={{
            display: 'flex',
            flexDirection: 'column'
          }}>
              {(recommendations || []).map((rec, index) => {
              return <div key={index} style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                padding: '12px 0',
                borderBottom: index < (recommendations || []).length - 1 ? '1px solid #f0f0f0' : 'none'
              }}>
                  <div style={{
                  display: 'flex',
                  alignItems: 'flex-start'
                }}>
                    <div style={{
                    marginRight: 16,
                    marginTop: 4
                  }}>
                      <ExclamationCircleOutlined style={{
                      color: rec.priority === 'high' ? '#f5222d' : '#faad14',
                      fontSize: 24
                    }} />
                    </div>
                    <div>
                      <Text strong style={{
                      display: 'block'
                    }}>{rec.title}</Text>
                      <div style={{
                      fontSize: '14px'
                    }}>
                        <div>{rec.description}</div>
                        <Text type="secondary" style={{
                        fontSize: '12px'
                      }}>{t("auto.action")}{rec.action}
                        </Text>
                      </div>
                    </div>
                  </div>
                  <Tag color={rec.priority === 'high' ? 'red' : 'orange'} style={{
                  marginLeft: 8,
                  alignSelf: 'flex-start'
                }}>
                    {rec.priority}
                  </Tag>
                </div>;
            })}
            </div>
          </Card>
        </Col>
      </Row>;
  };
  return <div>
      {/* Header */}
      <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '24px',
      flexWrap: 'wrap',
      gap: '16px'
    }}>
        <div>
          <Title level={2}>{t('dashboard.advancedAnalytics')}</Title>
          <Text type="secondary">{t("auto.comprehensive_business_intelli")}</Text>
        </div>

        <Space wrap>
          <Select value={timeRange} onChange={setTimeRange} style={{
          width: 120
        }}>
            <Option value="3months">{t("auto.3_months")}</Option>
            <Option value="6months">{t("auto.6_months")}</Option>
            <Option value="12months">{t("auto.12_months")}</Option>
            <Option value="24months">{t("auto.24_months")}</Option>
          </Select>

          <Button icon={<ReloadOutlined />} onClick={refreshData} type="default">{t("auto.refresh")}</Button>

          <Button icon={<DownloadOutlined />} type="primary" onClick={handleExportAnalytics} loading={loading}>{t("auto.export")}</Button>
        </Space>
      </div>

      {/* KPI Cards */}
      {renderKPICards()}

      {/* Analytics Tabs */}
      <Tabs activeKey={activeTab} onChange={setActiveTab} type="card" size={isMobile ? 'small' : 'default'} items={[{
      key: 'overview',
      label: t("auto.overview"),
      children: <Space orientation="vertical" style={{
        width: '100%'
      }} size="large">
                {renderCostTrendsChart()}
                {renderPredictiveInsights()}
              </Space>
    }, {
      key: 'predictions',
      label: t("auto.predictions"),
      children: <Space orientation="vertical" style={{
        width: '100%'
      }} size="large">
                {renderCostPredictions()}
                {renderInsights()}
              </Space>
    }, {
      key: 'performance',
      label: t("auto.performance"),
      children: <Row gutter={[16, 16]}>
                <Col xs={24} lg={12}>
                  <Card title={t("auto.material_utilization")}>
                    <Progress type="circle" percent={Math.round((advancedKPIs?.materialUtilization || 0) * 100)} format={percent => `${percent}%`} />
                    <div style={{
              textAlign: 'center',
              marginTop: '16px'
            }}>
                      <Text type="secondary">{t("auto.materials_in_active_use")}</Text>
                    </div>
                  </Card>
                </Col>

                <Col xs={24} lg={12}>
                  <Card title={t("auto.order_fulfillment_rate")}>
                    <Progress type="circle" percent={Math.round((advancedKPIs?.orderFulfillmentRate || 0) * 100)} format={percent => `${percent}%`} strokeColor="#52c41a" />
                    <div style={{
              textAlign: 'center',
              marginTop: '16px'
            }}>
                      <Text type="secondary">{t("auto.successfully_completed_orders")}</Text>
                    </div>
                  </Card>
                </Col>
              </Row>
    }]} />

      {/* Footer Info */}
      <Card size="small" style={{
      marginTop: '24px',
      backgroundColor: '#fafafa'
    }}>
        <Row gutter={[16, 16]} align="middle">
          <Col flex="auto">
            <Text type="secondary" style={{
            fontSize: '12px'
          }}>{t("auto.last_updated")}{analyticsData?.metadata?.generatedAt ? dayjs(analyticsData.metadata.generatedAt).format('YYYY-MM-DD HH:mm:ss') : 'Unknown'}
            </Text>
          </Col>
          <Col>
            <Space>
              <Text type="secondary" style={{
              fontSize: '12px'
            }}>{t("auto.data_points")}{analyticsData?.metadata?.dataPoints?.materials || 0}{t("auto.materials")}{' '}
                {analyticsData?.metadata?.dataPoints?.boms || 0}{t("auto.boms")}{' '}
                {analyticsData?.metadata?.dataPoints?.orders || 0}{t("auto.orders")}</Text>
            </Space>
          </Col>
        </Row>
      </Card>
    </div>;
};
export default AdvancedDashboard;