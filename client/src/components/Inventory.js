import React, { useState, useEffect } from 'react';
import api from '../services/api';
import useSavedView from '../hooks/useSavedView';
import { Card, Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, Popconfirm, message, Row, Col, Statistic, Progress, Tooltip, Tabs, Alert } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ExclamationCircleOutlined, WarningOutlined, CheckCircleOutlined, HistoryOutlined, BellOutlined, DashboardOutlined, ShopOutlined, ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';
import { inventoryValidationRules } from '../utils/validation';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
// Removed deprecated TabPane destructuring
const {
  Option
} = Select;
function Inventory() {
  const {
    t
  } = useLocalization();
  const [inventory, setInventory] = useState([]);
  const [movements, setMovements] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [dashboardData, setDashboardData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeTab, setActiveTab] = useState('1');

  // Modal states
  const [movementModalVisible, setMovementModalVisible] = useState(false);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  // Form instances
  const [movementForm] = Form.useForm();
  const [updateForm] = Form.useForm();
  useEffect(() => {
    fetchInventory();
    fetchDashboardData();
    if (activeTab === '2') fetchMovements();
    if (activeTab === '3') fetchAlerts();
  }, [activeTab]);
  const fetchInventory = async () => {
    try {
      const {
        data
      } = await api.get('/inventory');
      setInventory(data);
    } catch (err) {
      setError('Failed to load inventory: ' + err.message);
    } finally {
      setLoading(false);
    }
  };
  const fetchMovements = async () => {
    try {
      const {
        data
      } = await api.get('/inventory/movements', {
        params: {
          limit: 50
        }
      });
      setMovements(data);
    } catch (err) {
      setError('Failed to load movements: ' + err.message);
    }
  };
  const fetchAlerts = async () => {
    try {
      const {
        data
      } = await api.get('/inventory/alerts');
      setAlerts(data);
    } catch (err) {
      setError('Failed to load alerts: ' + err.message);
    }
  };
  const fetchDashboardData = async () => {
    try {
      const {
        data
      } = await api.get('/inventory/dashboard');
      setDashboardData(data);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    }
  };
  const handleMovementSubmit = async values => {
    try {
      const {
        data: result
      } = await api.post('/inventory/movements', values);
      message.success(`Movement recorded successfully. New stock level: ${result.new_stock_level}`);
      setMovementModalVisible(false);
      movementForm.resetFields();
      fetchInventory();
      fetchMovements();
    } catch (err) {
      message.error(err.message);
    }
  };
  const handleUpdateSubmit = async values => {
    try {
      await api.put(`/inventory/material/${selectedItem.material_id}`, values);
      message.success('Inventory updated successfully');
      setUpdateModalVisible(false);
      updateForm.resetFields();
      setSelectedItem(null);
      fetchInventory();
    } catch (err) {
      message.error(err.message);
    }
  };
  const handleUpdateInventory = item => {
    setSelectedItem(item);
    updateForm.setFieldsValue({
      current_stock: item.current_stock || '',
      minimum_stock: item.minimum_stock || '',
      reorder_point: item.reorder_point || '',
      maximum_stock: item.maximum_stock || '',
      location: item.location || ''
    });
    setUpdateModalVisible(true);
  };
  const handleUpdateAlert = async (alertId, status) => {
    try {
      await api.put(`/inventory/alerts/${alertId}`, {
        status
      });
      message.success('Alert updated successfully');
      fetchAlerts();
    } catch (err) {
      message.error(err.message);
    }
  };
  const getStockStatusColor = status => {
    switch (status) {
      case 'CRITICAL':
        return 'red';
      case 'LOW':
        return 'orange';
      default:
        return 'green';
    }
  };
  const getStockProgress = (current, max) => {
    if (!max || max === 0) return 0;
    return Math.min(current / max * 100, 100);
  };
  const inventoryColumns = [{
    title: t('common.material'),
    dataIndex: 'material_name',
    key: 'material_name',
    render: (text, record) => <div>
      <Text strong>{text}</Text>
      <br />
      <Text type="secondary">{record.unit}</Text>
    </div>
  }, {
    title: t('common.category'),
    dataIndex: 'category',
    key: 'category'
  }, {
    title: t('inventory.currentStock'),
    dataIndex: 'current_stock',
    key: 'current_stock',
    render: stock => stock || 0
  }, {
    title: t('inventory.stockLevel'),
    key: 'stock_level',
    render: (_, record) => <div style={{
      width: '100%'
    }}>
      <Progress percent={getStockProgress(record.current_stock, record.maximum_stock)} status={record.stock_status === 'CRITICAL' ? 'exception' : 'normal'} size="small" />
      <Text type="secondary">
        {record.current_stock || 0} / {record.maximum_stock || 'N/A'}
      </Text>
    </div>
  }, {
    title: t('materials.reorderPoint'),
    dataIndex: 'reorder_point',
    key: 'reorder_point',
    render: point => point || 'N/A'
  }, {
    title: t('inventory.location'),
    dataIndex: 'location',
    key: 'location',
    render: location => location || 'N/A'
  }, {
    title: t('common.status'),
    key: 'status',
    render: (_, record) => {
      return <Space>
        <Tag color={getStockStatusColor(record.stock_status)}>
          {record.stock_status}
        </Tag>
        {record.active_alerts > 0 && <Tag color="orange">
          {record.active_alerts}{t("auto.alerts")}</Tag>}
      </Space>;
    }
  }, {
    title: t('common.actions'),
    key: 'actions',
    render: (_, record) => <Button type="link" icon={<EditOutlined />} onClick={() => handleUpdateInventory(record)}>
      {t('common.update')}
    </Button>
  }];
  const movementColumns = [{
    title: t('common.date'),
    dataIndex: 'movement_date',
    key: 'movement_date',
    render: date => new Date(date).toLocaleString()
  }, {
    title: t('common.material'),
    dataIndex: 'material_name',
    key: 'material_name'
  }, {
    title: t('common.type'),
    dataIndex: 'movement_type',
    key: 'movement_type',
    render: type => <Tag color={type === 'IN' ? 'green' : 'red'} icon={type === 'IN' ? <ArrowUpOutlined /> : <ArrowDownOutlined />}>
      {type}
    </Tag>
  }, {
    title: t('common.quantity'),
    key: 'quantity',
    render: (_, record) => {
      const qty = Number(record.quantity) || 0;
      const unit = record.unit;
      if (qty === 0) return `0 ${unit}`;
      const sign = record.movement_type === 'IN' ? '+' : '-';
      return `${sign}${qty} ${unit}`;
    }
  }, {
    title: t('common.reference'),
    key: 'reference',
    render: (_, record) => record.reference_type && record.reference_id ? `${record.reference_type} #${record.reference_id}` : 'Manual'
  }, {
    title: t('common.notes'),
    dataIndex: 'notes',
    key: 'notes',
    render: notes => notes || '-'
  }];
  const alertColumns = [{
    title: t('common.date'),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleString()
  }, {
    title: t('common.material'),
    dataIndex: 'material_name',
    key: 'material_name'
  }, {
    title: t('inventory.alertType'),
    dataIndex: 'alert_type',
    key: 'alert_type',
    render: type => <Tag color={type === 'OUT_OF_STOCK' ? 'red' : 'orange'}>
      {type}
    </Tag>
  }, {
    title: t('inventory.currentStock'),
    key: 'current_stock',
    render: (_, record) => `${record.current_stock} ${record.unit}`
  }, {
    title: t('materials.reorderPoint'),
    key: 'reorder_point',
    render: (_, record) => `${record.reorder_point} ${record.unit}`
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    render: status => <Tag color={status === 'ACTIVE' ? 'red' : 'default'}>
      {status}
    </Tag>
  }, {
    title: t('common.actions'),
    key: 'actions',
    render: (_, record) => record.status === 'ACTIVE' ? (
      <Button size="small" onClick={() => handleUpdateAlert(record.id, 'RESOLVED')}>
        {t('inventory.markResolved')}
      </Button>
    ) : '-'
  }];
  const {
    view,
    save
  } = useSavedView('inventory_view');
  useEffect(() => {
    if (view && view.activeTab) setActiveTab(view.activeTab);
  }, [view]);
  useEffect(() => {
    save({
      activeTab
    });
  }, [activeTab, save]);
  if (loading) {
    return <div>{t("auto.loading_inventory")}</div>;
  }
  return <div style={{
    padding: '24px'
  }}>
    {error && <Alert title={error} type="error" closable onClose={() => setError('')} style={{
      marginBottom: 16
    }} />}

    {success && <Alert title={success} type="success" closable onClose={() => setSuccess('')} style={{
      marginBottom: 16
    }} />}{t("auto._existing_code")}{/* Tabs: refactored to AntD items API */}
    <Tabs activeKey={activeTab} onChange={setActiveTab} items={[{
      key: '1',
      label: <span><DashboardOutlined />{t("auto.inventory_overview")}</span>,
      children: <div>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 24
        }}>
          <Title level={2}>{t("auto.inventory_management")}</Title>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setMovementModalVisible(true)}>{t("auto.record_movement")}</Button>
        </div>

        <Row gutter={[16, 16]} style={{
          marginBottom: 24
        }}>
          <Col xs={24} sm={12} md={6}>
            <Card>
              <Statistic title={t("auto.total_materials")} value={dashboardData.totalMaterials?.count || 0} prefix={<ShopOutlined />} />
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card>
              <Statistic title={t("auto.low_stock_items")} value={dashboardData.lowStockItems?.count || 0} prefix={<WarningOutlined />} styles={{
                content: {
                  color: '#faad14'
                }
              }} />
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card>
              <Statistic title={t("auto.critical_stock")} value={dashboardData.criticalStockItems?.count || 0} prefix={<ExclamationCircleOutlined />} styles={{
                content: {
                  color: '#ff4d4f'
                }
              }} />
            </Card>
          </Col>
          <Col xs={24} sm={12} md={6}>
            <Card>
              <Statistic title={t("auto.active_alerts")} value={dashboardData.activeAlerts?.count || 0} prefix={<BellOutlined />} styles={{
                content: {
                  color: '#1890ff'
                }
              }} />
            </Card>
          </Col>
        </Row>

        <Table columns={inventoryColumns} dataSource={inventory} rowKey="material_id" pagination={{
          pageSize: 10
        }} scroll={{
          y: 480
        }} />
      </div>
    }, {
      key: '2',
      label: <span><HistoryOutlined />{t("auto.stock_movements")}</span>,
      children: <div>
        <Title level={3}>{t("auto.stock_movements_history")}</Title>
        <Table columns={movementColumns} dataSource={movements} rowKey="id" pagination={{
          pageSize: 10
        }} scroll={{
          y: 320
        }} />
      </div>
    }, {
      key: '3',
      label: <span><BellOutlined />{t("auto.reorder_alerts")}</span>,
      children: <div>
        <Title level={3}>{t("auto.reorder_alerts")}</Title>
        <Table columns={alertColumns} dataSource={alerts} rowKey="id" pagination={{
          pageSize: 10
        }} scroll={{
          y: 320
        }} />
      </div>
    }]} />

    {/* Record Movement Modal */}
    <Modal title={t("auto.record_stock_movement")} open={movementModalVisible} onCancel={() => {
      setMovementModalVisible(false);
      movementForm.resetFields();
    }} footer={null}>
      <Form form={movementForm} layout="vertical" onFinish={handleMovementSubmit}>
        <Form.Item name="material_id" label={t("auto.material")} rules={[{
          required: true,
          message: t("auto.please_select_a_material")
        }]}>
          <Select placeholder={t("auto.select_material")}>
            {inventory.map(item => {
              return <Option key={item.material_id} value={item.material_id}>
                {item.material_name}{t("auto._current")}{item.current_stock} {item.unit})
              </Option>;
            })}
          </Select>
        </Form.Item>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="movement_type" label={t("auto.movement_type")} initialValue="IN">
              <Select>
                <Option value="IN">{t("auto.stock_in")}</Option>
                <Option value="OUT">{t("auto.stock_out")}</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="quantity" label={t("auto.quantity")} rules={[{
              required: true,
              message: t("auto.please_enter_quantity")
            }, {
              type: 'number',
              min: 0.01,
              message: t("auto.quantity_must_be_positive")
            }]}>
              <InputNumber style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="reference_type" label={t("auto.reference_type")}>
              <Input placeholder={t("auto.e_g_purchase_order_production")} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="reference_id" label={t("auto.reference_id")}>
              <Input placeholder={t("auto.e_g_po_001")} />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item name="notes" label={t("auto.notes")}>
          <Input.TextArea rows={2} />
        </Form.Item>

        <Form.Item>
          <Space>
            <Button onClick={() => {
              setMovementModalVisible(false);
              movementForm.resetFields();
            }}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">{t("auto.record_movement")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* Update Inventory Modal */}
    <Modal title={`Update Inventory - ${selectedItem?.material_name}`} open={updateModalVisible} onCancel={() => {
      setUpdateModalVisible(false);
      updateForm.resetFields();
      setSelectedItem(null);
    }} footer={null}>
      <Form form={updateForm} layout="vertical" onFinish={handleUpdateSubmit}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="current_stock" label={t("auto.current_stock")} rules={[{
              type: 'number',
              min: 0,
              message: t("auto.must_be_non_negative")
            }]}>
              <InputNumber style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="minimum_stock" label={t("auto.minimum_stock")} rules={[{
              type: 'number',
              min: 0,
              message: t("auto.must_be_non_negative")
            }]}>
              <InputNumber style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="reorder_point" label={t("auto.reorder_point")} rules={[{
              type: 'number',
              min: 0,
              message: t("auto.must_be_non_negative")
            }]}>
              <InputNumber style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="maximum_stock" label={t("auto.maximum_stock")} rules={[{
              type: 'number',
              min: 0,
              message: t("auto.must_be_non_negative")
            }]}>
              <InputNumber style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item name="location" label={t("auto.location")}>
          <Input placeholder={t("auto.e_g_warehouse_a_shelf_b_3")} />
        </Form.Item>

        <Form.Item>
          <Space>
            <Button onClick={() => {
              setUpdateModalVisible(false);
              updateForm.resetFields();
              setSelectedItem(null);
            }}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">{t("auto.update_inventory")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  </div>;
}
export default Inventory;