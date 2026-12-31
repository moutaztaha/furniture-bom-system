import React, { useState, useEffect, useCallback } from 'react';
import { Table, Card, DatePicker, Select, Input, Button, Space, Tag, Tooltip, Modal, Descriptions, Row, Col, Statistic, message, Drawer, Typography, Divider, Badge } from 'antd';
import { SearchOutlined, ReloadOutlined, DownloadOutlined, EyeOutlined, FilterOutlined, BarChartOutlined, UserOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { useAppContext } from '../context/AppContext';
import { useLocalization } from '../context/LocalizationContext';
const {
  RangePicker
} = DatePicker;
const {
  Option
} = Select;
const {
  Search
} = Input;
const {
  Title,
  Text
} = Typography;

// Event type colors for tags
const EVENT_COLORS = {
  CREATE: 'green',
  UPDATE: 'blue',
  DELETE: 'red',
  VIEW: 'default',
  EXPORT: 'orange',
  IMPORT: 'purple',
  SEARCH: 'cyan',
  LOGIN: 'gold',
  LOGOUT: 'gray',
  ERROR: 'red'
};

// Entity type colors
const ENTITY_COLORS = {
  material: 'blue',
  bom: 'green',
  order: 'orange',
  category: 'purple',
  subcategory: 'cyan',
  bundle: 'magenta',
  user: 'gold',
  report: 'lime'
};
const AuditLogs = () => {
  const {
    t
  } = useLocalization();
  const {
    state,
    dispatch
  } = useAppContext();
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statsLoading, setStatsLoading] = useState(false);
  const [selectedLog, setSelectedLog] = useState(null);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [statsVisible, setStatsVisible] = useState(false);
  const [filters, setFilters] = useState({
    dateRange: null,
    entityType: null,
    event: null,
    userId: null,
    entityId: null
  });
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 50,
    total: 0
  });

  // Available filter options
  const [eventTypes, setEventTypes] = useState([]);
  const [entityTypes, setEntityTypes] = useState([]);

  // Load available event and entity types
  useEffect(() => {
    const loadFilterOptions = async () => {
      try {
        const response = await fetch('/api/audit/events');
        const data = await response.json();
        setEventTypes(data.events || []);
        setEntityTypes(data.entities || []);
      } catch (error) {
        console.error('Error loading filter options:', error);
      }
    };
    loadFilterOptions();
  }, []);

  // Load audit logs
  const loadAuditLogs = useCallback(async (page = 1, pageSize = 50) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: pageSize.toString(),
        offset: ((page - 1) * pageSize).toString()
      });

      // Add filters to params
      if (filters.dateRange && filters.dateRange.length === 2) {
        params.append('startDate', filters.dateRange[0].toISOString());
        params.append('endDate', filters.dateRange[1].toISOString());
      }
      if (filters.entityType) params.append('entityType', filters.entityType);
      if (filters.event) params.append('event', filters.event);
      if (filters.userId) params.append('userId', filters.userId);
      if (filters.entityId) params.append('entityId', filters.entityId);
      const response = await fetch(`/api/audit/logs?${params}`);
      const data = await response.json();
      setLogs(data.logs || []);
      setPagination(prev => ({
        ...prev,
        current: page,
        pageSize,
        total: data.logs?.length || 0
      }));
    } catch (error) {
      console.error('Error loading audit logs:', error);
      message.error('Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  // Load audit statistics
  const loadAuditStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.dateRange && filters.dateRange.length === 2) {
        params.append('startDate', filters.dateRange[0].toISOString());
        params.append('endDate', filters.dateRange[1].toISOString());
      }
      if (filters.entityType) params.append('entityType', filters.entityType);
      if (filters.userId) params.append('userId', filters.userId);
      const response = await fetch(`/api/audit/stats?${params}`);
      const data = await response.json();
      setStats(data.stats);
    } catch (error) {
      console.error('Error loading audit stats:', error);
      message.error('Failed to load audit statistics');
    } finally {
      setStatsLoading(false);
    }
  }, [filters]);

  // Initial load
  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  // Handle filter changes
  const handleFilterChange = (key, value) => {
    setFilters(prev => ({
      ...prev,
      [key]: value
    }));
  };

  // Apply filters
  const applyFilters = () => {
    loadAuditLogs(1, pagination.pageSize);
  };

  // Clear filters
  const clearFilters = () => {
    setFilters({
      dateRange: null,
      entityType: null,
      event: null,
      userId: null,
      entityId: null
    });
  };

  // Handle table pagination
  const handleTableChange = paginationInfo => {
    loadAuditLogs(paginationInfo.current, paginationInfo.pageSize);
  };

  // Show log details
  const showLogDetails = log => {
    setSelectedLog(log);
    setDetailsVisible(true);
  };

  // Export audit logs
  const exportLogs = async (format = 'json') => {
    try {
      const exportFilters = {
        ...filters
      };
      if (exportFilters.dateRange && exportFilters.dateRange.length === 2) {
        exportFilters.startDate = exportFilters.dateRange[0].toISOString();
        exportFilters.endDate = exportFilters.dateRange[1].toISOString();
        delete exportFilters.dateRange;
      }
      const response = await fetch('/api/audit/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          format,
          filters: exportFilters
        })
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audit-logs-${new Date().toISOString().split('T')[0]}.${format}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        message.success(`Audit logs exported as ${format.toUpperCase()}`);
      } else {
        throw new Error('Export failed');
      }
    } catch (error) {
      console.error('Error exporting audit logs:', error);
      message.error('Failed to export audit logs');
    }
  };

  // Table columns
  const columns = [{
    title: t('audit.timestamp'),
    dataIndex: 'timestamp',
    key: 'timestamp',
    width: 180,
    render: timestamp => <Tooltip title={new Date(timestamp).toLocaleString()}>
      <Text code>{new Date(timestamp).toLocaleString()}</Text>
    </Tooltip>,
    sorter: (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
  }, {
    title: t('audit.event'),
    dataIndex: 'event',
    key: 'event',
    width: 100,
    render: event => <Tag color={EVENT_COLORS[event] || 'default'}>
      {event}
    </Tag>,
    filters: eventTypes.map(event => ({
      text: event,
      value: event
    })),
    onFilter: (value, record) => record.event === value
  }, {
    title: t('audit.entity'),
    key: 'entity',
    width: 150,
    render: (_, record) => {
      return <Space orientation="vertical" size="small">
        <Tag color={ENTITY_COLORS[record.entityType] || 'default'}>
          {record.entityType}
        </Tag>
        {record.entityId && <Text type="secondary" style={{
          fontSize: '12px'
        }}>{t("auto.id")}{record.entityId}
        </Text>}
      </Space>;
    }
  }, {
    title: t('audit.user'),
    key: 'user',
    width: 120,
    render: (_, record) => <Space>
      <UserOutlined />
      <Text>{record.userId || 'System'}</Text>
    </Space>
  }, {
    title: t('audit.ipAddress'),
    dataIndex: 'userIP',
    key: 'userIP',
    width: 120,
    render: ip => ip ? <Text code>{ip}</Text> : <Text type="secondary">-</Text>
  }, {
    title: t('audit.details'),
    key: 'details',
    width: 200,
    render: (_, record) => {
      return <Space>
        {record.details?.action && <Tag>{record.details.action}</Tag>}
        {record.details?.changes && Object.keys(record.details.changes).length > 0 && <Badge count={Object.keys(record.details.changes).length} size="small">
          <Tag>{t("auto.changes")}</Tag>
        </Badge>}
      </Space>;
    }
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 80,
    render: (_, record) => <Button type="text" icon={<EyeOutlined />} onClick={() => showLogDetails(record)} size="small" />
  }];
  return <div style={{
    padding: '24px'
  }}>
    <Card>
      <Row gutter={[16, 16]} align="middle">
        <Col>
          <Title level={3} style={{
            margin: 0
          }}>
            {t('audit.title')}
          </Title>
        </Col>
        <Col flex="auto" />
        <Col>
          <Space>
            <Button icon={<BarChartOutlined />} onClick={() => {
              loadAuditStats();
              setStatsVisible(true);
            }}>{t("auto.statistics")}</Button>
            <Button icon={<DownloadOutlined />} onClick={() => exportLogs('json')}>{t("auto.export_json")}</Button>
            <Button icon={<DownloadOutlined />} onClick={() => exportLogs('csv')}>{t("auto.export_csv")}</Button>
            <Button icon={<ReloadOutlined />} onClick={() => loadAuditLogs(pagination.current, pagination.pageSize)}>{t("auto.refresh")}</Button>
          </Space>
        </Col>
      </Row>

      <Divider />

      {/* Filters */}
      <Row gutter={[16, 16]} style={{
        marginBottom: 16
      }}>
        <Col span={6}>
          <RangePicker placeholder={['Start Date', 'End Date']} value={filters.dateRange} onChange={dates => handleFilterChange('dateRange', dates)} style={{
            width: '100%'
          }} />
        </Col>
        <Col span={4}>
          <Select placeholder={t("auto.entity_type")} value={filters.entityType} onChange={value => handleFilterChange('entityType', value)} style={{
            width: '100%'
          }} allowClear>
            {entityTypes.map(type => <Option key={type} value={type}>
              {type}
            </Option>)}
          </Select>
        </Col>
        <Col span={4}>
          <Select placeholder={t("auto.event_type")} value={filters.event} onChange={value => handleFilterChange('event', value)} style={{
            width: '100%'
          }} allowClear>
            {eventTypes.map(event => <Option key={event} value={event}>
              {event}
            </Option>)}
          </Select>
        </Col>
        <Col span={4}>
          <Input placeholder={t("auto.user_id")} value={filters.userId} onChange={e => handleFilterChange('userId', e.target.value)} />
        </Col>
        <Col span={4}>
          <Input placeholder={t("auto.entity_id")} value={filters.entityId} onChange={e => handleFilterChange('entityId', e.target.value)} />
        </Col>
        <Col span={2}>
          <Space>
            <Button type="primary" icon={<FilterOutlined />} onClick={applyFilters}>{t("auto.filter")}</Button>
            <Button onClick={clearFilters}>{t("auto.clear")}</Button>
          </Space>
        </Col>
      </Row>

      {/* Audit Logs Table */}
      <Table columns={columns} dataSource={logs.map((log, index) => ({
        ...log,
        _uniqueId: `${Date.now()}-${Math.random()}-${index}`
      }))} loading={loading} pagination={{
        ...pagination,
        showSizeChanger: true,
        showQuickJumper: true,
        showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} logs`
      }} onChange={handleTableChange} rowKey={record => record._uniqueId} size="small" scroll={{
        x: 1200
      }} />
    </Card>

    {/* Log Details Modal */}
    <Modal title={t("auto.audit_log_details")} open={detailsVisible} onCancel={() => setDetailsVisible(false)} footer={null} width={800}>
      {selectedLog && <Descriptions bordered column={1}>
        <Descriptions.Item label={t("auto.timestamp")}>
          <Space>
            <ClockCircleOutlined />
            {new Date(selectedLog.timestamp).toLocaleString()}
          </Space>
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.event")}>
          <Tag color={EVENT_COLORS[selectedLog.event] || 'default'}>
            {selectedLog.event}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.entity_type")}>
          <Tag color={ENTITY_COLORS[selectedLog.entityType] || 'default'}>
            {selectedLog.entityType}
          </Tag>
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.entity_id")}>
          {selectedLog.entityId || 'N/A'}
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.user_id")}>
          {selectedLog.userId || 'System'}
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.ip_address")}>
          {selectedLog.userIP || 'N/A'}
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.session_id")}>
          {selectedLog.sessionId || 'N/A'}
        </Descriptions.Item>
        <Descriptions.Item label={t("auto.details")}>
          <pre style={{
            background: '#f5f5f5',
            padding: '8px',
            borderRadius: '4px',
            fontSize: '12px',
            maxHeight: '300px',
            overflow: 'auto'
          }}>
            {JSON.stringify(selectedLog.details, null, 2)}
          </pre>
        </Descriptions.Item>
      </Descriptions>}
    </Modal>

    {/* Statistics Drawer */}
    <Drawer title={t("auto.audit_statistics")} placement="right" onClose={() => setStatsVisible(false)} open={statsVisible} size="large">
      {stats && <Space orientation="vertical" size="large" style={{
        width: '100%'
      }}>
        <Card>
          <Statistic title={t("auto.total_events")} value={stats.totalEvents} prefix={<BarChartOutlined />} />
        </Card>

        <Card title={t("auto.events_by_type")}>
          <Space orientation="vertical" style={{
            width: '100%'
          }}>
            {Object.entries(stats.eventsByType || {}).map(([event, count]) => <Row key={event} justify="space-between">
              <Col>
                <Tag color={EVENT_COLORS[event] || 'default'}>
                  {event}
                </Tag>
              </Col>
              <Col>
                <Badge count={count} />
              </Col>
            </Row>)}
          </Space>
        </Card>

        <Card title={t("auto.entities_by_type")}>
          <Space orientation="vertical" style={{
            width: '100%'
          }}>
            {Object.entries(stats.entitiesByType || {}).map(([entity, count]) => <Row key={entity} justify="space-between">
              <Col>
                <Tag color={ENTITY_COLORS[entity] || 'default'}>
                  {entity}
                </Tag>
              </Col>
              <Col>
                <Badge count={count} />
              </Col>
            </Row>)}
          </Space>
        </Card>

        <Card title={t("auto.recent_activity")}>
          <Space orientation="vertical" style={{
            width: '100%'
          }}>
            {(stats.recentActivity || []).slice(0, 5).map((log, index) => <div key={index} style={{
              padding: '8px',
              background: '#f9f9f9',
              borderRadius: '4px',
              fontSize: '12px'
            }}>
              <Space>
                <Tag color={EVENT_COLORS[log.event] || 'default'} size="small">
                  {log.event}
                </Tag>
                <Text type="secondary">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </Text>
              </Space>
              <div>
                <Text>{log.entityType} {log.entityId && `#${log.entityId}`}</Text>
              </div>
            </div>)}
          </Space>
        </Card>
      </Space>}
    </Drawer>
  </div>;
};
export default AuditLogs;