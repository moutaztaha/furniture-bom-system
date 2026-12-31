import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Card, Typography, Row, Col, Button, Tag, Progress, Alert, message, Modal, Table, Tooltip, Space, Statistic, Spin } from 'antd';
import { ReloadOutlined, ClearOutlined, DashboardOutlined, HddOutlined, DatabaseOutlined, LineChartOutlined, DeleteOutlined } from '@ant-design/icons';
import { apiService } from '../services/apiService';
const {
  Title,
  Text
} = Typography;
const PerformanceMonitor = () => {
  const {
    t
  } = useLocalization();
  const [cacheStats, setCacheStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [clearDialog, setClearDialog] = useState(false);
  const [performanceMetrics, setPerformanceMetrics] = useState({
    responseTime: 0,
    memoryUsage: 0,
    activeConnections: 0
  });
  const fetchCacheStats = async () => {
    setLoading(true);
    try {
      const startTime = Date.now();
      // Add timeout to avoid hanging requests
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await apiService.request('/cache/stats', {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const endTime = Date.now();
      setCacheStats(response.data);
      setPerformanceMetrics(prev => ({
        ...prev,
        responseTime: endTime - startTime
      }));
      message.success('Cache statistics updated');
    } catch (error) {
      console.error('Error fetching cache stats:', error);
      message.error('Failed to fetch cache statistics');
    } finally {
      setLoading(false);
    }
  };
  const clearAllCaches = async () => {
    setLoading(true);
    try {
      await apiService.post('/cache/clear');
      message.success('All caches cleared successfully');
      fetchCacheStats();
    } catch (error) {
      console.error('Error clearing caches:', error);
      message.error('Failed to clear caches');
    } finally {
      setLoading(false);
      setClearDialog(false);
    }
  };
  const invalidateSpecificCache = async cacheType => {
    setLoading(true);
    try {
      await apiService.post(`/cache/invalidate/${cacheType}`);
      message.success(`${cacheType} cache cleared successfully`);
      fetchCacheStats();
    } catch (error) {
      console.error(`Error clearing ${cacheType} cache:`, error);
      message.error(`Failed to clear ${cacheType} cache`);
    } finally {
      setLoading(false);
    }
  };
  const formatHitRate = hitRate => {
    return `${(hitRate * 100).toFixed(1)}%`;
  };
  const getHitRateStatus = hitRate => {
    if (hitRate >= 0.8) return 'success';
    if (hitRate >= 0.6) return 'warning';
    return 'exception';
  };
  const getHitRateColor = hitRate => {
    if (hitRate >= 0.8) return 'success';
    if (hitRate >= 0.6) return 'warning';
    return 'error';
  };
  useEffect(() => {
    // Only fetch when tab is visible to reduce background load
    const shouldFetch = () => document.visibilityState === 'visible';
    if (shouldFetch()) {
      fetchCacheStats();
    }

    // Auto-refresh every 30 seconds when visible
    const interval = setInterval(() => {
      if (shouldFetch()) {
        fetchCacheStats();
      }
    }, 30000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchCacheStats();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);
  const CacheStatsCard = ({
    title,
    stats,
    icon,
    color
  }) => {
    return <Card style={{
      height: '100%'
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        marginBottom: '16px'
      }}>
        {icon}
        <Title level={4} style={{
          margin: '0 0 0 8px'
        }}>
          {title}
        </Title>
      </div>

      <Row gutter={[16, 16]}>
        <Col span={12}>
          <Statistic title={t("auto.keys")} value={stats.keys} />
        </Col>
        <Col span={12}>
          <div>
            <Text type="secondary">{t("auto.hit_rate")}</Text>
            <div style={{
              marginTop: '4px'
            }}>
              <Tag color={getHitRateColor(stats.hitRate)}>
                {formatHitRate(stats.hitRate)}
              </Tag>
            </div>
          </div>
        </Col>
        <Col span={24}>
          <div>
            <Text type="secondary">{t("auto.cache_efficiency")}</Text>
            <Progress percent={stats.hitRate * 100} status={getHitRateStatus(stats.hitRate)} showInfo={false} style={{
              marginTop: '4px'
            }} />
          </div>
        </Col>
        <Col span={12}>
          <Text type="secondary">{t("auto.hits")}{stats.hits}</Text>
        </Col>
        <Col span={12}>
          <Text type="secondary">{t("auto.misses")}{stats.misses}</Text>
        </Col>
      </Row>
    </Card>;
  };
  const cacheManagementColumns = [{
    title: t("auto.cache_type"),
    dataIndex: 'type',
    key: 'type'
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => <Tooltip title={t("auto.clear_type_cache", { type: record.type })}>
      <Button type="text" icon={<DeleteOutlined />} onClick={() => invalidateSpecificCache(record.type.toLowerCase())} loading={loading} danger />
    </Tooltip>
  }];
  const cacheManagementData = [{
    key: 'materials',
    type: t("auto.materials"),
    description: t("auto.material_data_categories_and_s")
  }, {
    key: 'inventory',
    type: t("auto.inventory"),
    description: t("auto.stock_levels_movements_and_ale")
  }, {
    key: 'analytics',
    type: t("auto.analytics"),
    description: t("auto.dashboard_data_and_reports")
  }, {
    key: 'suppliers',
    type: t("auto.suppliers"),
    description: t("auto.supplier_information_and_prici")
  }];
  if (loading && !cacheStats) {
    return <div style={{
      textAlign: 'center',
      padding: '50px'
    }}>
      <Spin size="large" />
      <div style={{
        marginTop: 16
      }}>{t("auto.loading_performance_data")}</div>
    </div>;
  }
  return <div style={{
    padding: '24px'
  }}>
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '24px'
    }}>
      <Title level={2}>{t("auto.performance_monitor")}</Title>
      <Space>
        <Button icon={<ReloadOutlined />} onClick={fetchCacheStats} loading={loading}>{t("auto.refresh")}</Button>
        <Button type="primary" danger icon={<ClearOutlined />} onClick={() => setClearDialog(true)} loading={loading}>{t("auto.clear_all_caches")}</Button>
      </Space>
    </div>

    {/* Performance Metrics */}
    <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
      <Col xs={24} md={8}>
        <Card>
          <div style={{
            display: 'flex',
            alignItems: 'center'
          }}>
            <DashboardOutlined style={{
              fontSize: '24px',
              color: '#1890ff'
            }} />
            <div style={{
              marginLeft: '8px'
            }}>
              <Statistic title={t("auto.response_time")} value={performanceMetrics.responseTime} suffix={t("auto.ms")} />
            </div>
          </div>
        </Card>
      </Col>
      <Col xs={24} md={8}>
        <Card>
          <div style={{
            display: 'flex',
            alignItems: 'center'
          }}>
            <HddOutlined style={{
              fontSize: '24px',
              color: '#722ed1'
            }} />
            <div style={{
              marginLeft: '8px'
            }}>
              <Statistic title={t("auto.memory_usage")} value={performanceMetrics.memoryUsage} suffix={t("auto.mb")} />
            </div>
          </div>
        </Card>
      </Col>
      <Col xs={24} md={8}>
        <Card>
          <div style={{
            display: 'flex',
            alignItems: 'center'
          }}>
            <LineChartOutlined style={{
              fontSize: '24px',
              color: '#52c41a'
            }} />
            <div style={{
              marginLeft: '8px'
            }}>
              <div>
                <Text type="secondary">{t("auto.cache_status")}</Text>
                <div style={{
                  marginTop: '4px'
                }}>
                  <Tag color={cacheStats ? "success" : "default"}>
                    {cacheStats ? t("auto._active") : t("auto._loading")}
                  </Tag>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </Col>
    </Row>

    {/* Cache Statistics */}
    {cacheStats && <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
      <Col xs={24} md={8}>
        <CacheStatsCard title={t("auto.short_term_cache")} stats={cacheStats.shortCache} icon={<DatabaseOutlined style={{
          fontSize: '20px',
          color: '#1890ff'
        }} />} color="primary" />
      </Col>
      <Col xs={24} md={8}>
        <CacheStatsCard title={t("auto.medium_term_cache")} stats={cacheStats.mediumCache} icon={<DatabaseOutlined style={{
          fontSize: '20px',
          color: '#722ed1'
        }} />} color="secondary" />
      </Col>
      <Col xs={24} md={8}>
        <CacheStatsCard title={t("auto.long_term_cache")} stats={cacheStats.longCache} icon={<DatabaseOutlined style={{
          fontSize: '20px',
          color: '#52c41a'
        }} />} color="success" />
      </Col>
    </Row>}

    {/* Cache Management Actions */}
    <Card title={t("auto.cache_management")}>
      <Table columns={cacheManagementColumns} dataSource={cacheManagementData} pagination={false} />
    </Card>

    {/* Clear All Confirmation Modal */}
    <Modal title={t("auto.clear_all_caches")} open={clearDialog} onCancel={() => setClearDialog(false)} footer={[<Button key="cancel" onClick={() => setClearDialog(false)}>{t("auto.cancel")}</Button>, <Button key="clear" type="primary" danger onClick={clearAllCaches} loading={loading}>{t("auto.clear_all")}</Button>]}>
      <Alert title={t("auto.warning")} description={t("auto.this_will_clear_all_cached_dat")} type="warning" showIcon style={{
        marginBottom: '16px'
      }} />
      <Text>{t("auto.are_you_sure_you_want_to_clear")}</Text>
    </Modal>
  </div>;
};
export default PerformanceMonitor;