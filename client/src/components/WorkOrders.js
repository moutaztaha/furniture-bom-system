import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Input, Select, InputNumber, DatePicker, message, Statistic, Row, Col, Progress, Steps, Tooltip, Drawer, Timeline, Badge, Popconfirm, Divider, Alert, Typography } from 'antd';
import { PlusOutlined, ReloadOutlined, PlayCircleOutlined, CheckCircleOutlined, PauseCircleOutlined, CloseCircleOutlined, DeleteOutlined, EyeOutlined, ThunderboltOutlined, ClockCircleOutlined, ToolOutlined, SearchOutlined, FileTextOutlined, RocketOutlined, ExperimentOutlined } from '@ant-design/icons';
import api from '../services/api';
import dayjs from 'dayjs';
const {
  Option
} = Select;
const {
  TextArea
} = Input;
const {
  Title,
  Text
} = Typography;
const WorkOrders = () => {
  const {
    t
  } = useLocalization();

  const statusConfig = {
    PLANNED: {
      color: 'blue',
      icon: <ClockCircleOutlined />,
      label: t("auto.planned")
    },
    IN_PROGRESS: {
      color: 'processing',
      icon: <PlayCircleOutlined />,
      label: t("auto.in_progress")
    },
    COMPLETED: {
      color: 'success',
      icon: <CheckCircleOutlined />,
      label: t("auto.completed")
    },
    ON_HOLD: {
      color: 'warning',
      icon: <PauseCircleOutlined />,
      label: t("auto.on_hold")
    },
    CANCELLED: {
      color: 'error',
      icon: <CloseCircleOutlined />,
      label: t("auto.cancelled")
    }
  };
  const priorityConfig = {
    urgent: {
      color: 'red',
      label: t("auto._urgent")
    },
    high: {
      color: 'orange',
      label: t("auto._high")
    },
    medium: {
      color: 'blue',
      label: t("auto._medium")
    },
    low: {
      color: 'default',
      label: t("auto._low")
    }
  };
  const stageConfig = {
    PENDING: {
      color: 'default',
      label: t("auto.pending")
    },
    IN_PROGRESS: {
      color: 'processing',
      label: t("auto.in_progress")
    },
    COMPLETED: {
      color: 'success',
      label: t("auto.done")
    }
  };
  const [workOrders, setWorkOrders] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [createModal, setCreateModal] = useState(false);
  const [detailDrawer, setDetailDrawer] = useState(false);
  const [selectedWO, setSelectedWO] = useState(null);
  const [orders, setOrders] = useState([]);
  const [boms, setBoms] = useState([]);
  const [users, setUsers] = useState([]);
  const [machines, setMachines] = useState([]);
  const [filters, setFilters] = useState({});
  const [form] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.status) params.set('status', filters.status);
      if (filters.priority) params.set('priority', filters.priority);
      if (filters.search) params.set('search', filters.search);
      const [woRes, statsRes] = await Promise.all([api.get(`/work-orders?${params}`), api.get('/work-orders/stats')]);
      setWorkOrders(woRes.data);
      setStats(statsRes.data);
    } catch (err) {
      message.error('Failed to load work orders');
    }
    setLoading(false);
  }, [filters]);
  const fetchDropdowns = useCallback(async () => {
    try {
      const [ordersRes, bomsRes, usersRes] = await Promise.all([api.get('/orders').catch(() => ({
        data: []
      })), api.get('/boms').catch(() => ({
        data: []
      })), api.get('/auth/users').catch(() => ({
        data: []
      }))]);
      setOrders(Array.isArray(ordersRes.data) ? ordersRes.data : ordersRes.data?.orders || []);
      setBoms(Array.isArray(bomsRes.data) ? bomsRes.data : bomsRes.data?.models || []);
      setUsers(Array.isArray(usersRes.data) ? usersRes.data : []);
    } catch (_) { }
    try {
      const machRes = await api.get('/cost-centers/machines');
      setMachines(Array.isArray(machRes.data) ? machRes.data : []);
    } catch (_) { }
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    fetchDropdowns();
  }, [fetchDropdowns]);
  const handleCreate = async values => {
    try {
      await api.post('/work-orders', {
        ...values,
        scheduled_start: values.scheduled_start?.toISOString(),
        scheduled_end: values.scheduled_end?.toISOString()
      });
      message.success('Work order created');
      setCreateModal(false);
      form.resetFields();
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed to create');
    }
  };
  const handleCreateFromOrder = async orderId => {
    try {
      const res = await api.post(`/work-orders/from-order/${orderId}`);
      message.success(res.data.message);
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed to create from order');
    }
  };
  const handleStatusChange = async (woId, status) => {
    try {
      await api.put(`/work-orders/${woId}/status`, {
        status
      });
      message.success(`Status changed to ${status}`);
      fetchAll();
      if (selectedWO?.id === woId) viewDetail(woId);
    } catch (err) {
      message.error('Failed to update status');
    }
  };
  const handleStageStart = async stageId => {
    try {
      await api.put(`/work-orders/stages/${stageId}/start`);
      message.success('Stage started');
      if (selectedWO) viewDetail(selectedWO.id);
      fetchAll();
    } catch (err) {
      message.error('Failed to start stage');
    }
  };
  const handleStageComplete = async stageId => {
    try {
      const res = await api.put(`/work-orders/stages/${stageId}/complete`);
      message.success(`Stage completed (${res.data.actual_duration_min} min)`);
      if (selectedWO) viewDetail(selectedWO.id);
      fetchAll();
    } catch (err) {
      message.error('Failed to complete stage');
    }
  };
  const handleDelete = async id => {
    try {
      await api.delete(`/work-orders/${id}`);
      message.success('Work order deleted');
      fetchAll();
    } catch (err) {
      message.error('Failed to delete');
    }
  };
  const viewDetail = async id => {
    try {
      const res = await api.get(`/work-orders/${id}`);
      setSelectedWO(res.data);
      setDetailDrawer(true);
    } catch (err) {
      message.error('Failed to load detail');
    }
  };
  const columns = [{
    title: t("auto.wo"),
    dataIndex: 'wo_number',
    key: 'wo_number',
    width: 130,
    render: (text, record) => <Button type="link" onClick={() => viewDetail(record.id)} style={{
      fontWeight: 'bold',
      padding: 0
    }}>
      {text}
    </Button>
  }, {
    title: t("auto.priority"),
    dataIndex: 'priority',
    key: 'priority',
    width: 100,
    render: p => {
      const cfg = priorityConfig[p] || priorityConfig.medium;
      return <Tag color={cfg.color}>{cfg.label}</Tag>;
    },
    filters: Object.entries(priorityConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (value, record) => record.priority === value
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    width: 120,
    render: s => {
      const cfg = statusConfig[s] || statusConfig.PLANNED;
      return <Tag color={cfg.color} icon={cfg.icon}>{cfg.label}</Tag>;
    },
    filters: Object.entries(statusConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (value, record) => record.status === value
  }, {
    title: t("auto.order"),
    dataIndex: 'order_number',
    key: 'order_number',
    width: 110,
    render: (text, record) => text ? (
      <Text>{text}<br /><Text type="secondary" style={{ fontSize: 11 }}>{record.customer_name}</Text></Text>
    ) : '-'
  }, {
    title: t("auto.bom_product_1"),
    dataIndex: 'bom_name',
    key: 'bom_name',
    ellipsis: true,
    render: t => t || '-'
  }, {
    title: t("auto.qty"),
    dataIndex: 'quantity',
    key: 'quantity',
    width: 60,
    align: 'center'
  }, {
    title: t("auto.progress"),
    key: 'progress',
    width: 150,
    render: (_, record) => {
      const pct = record.total_stages > 0 ? Math.round(record.completed_stages / record.total_stages * 100) : 0;
      return <Progress percent={pct} size="small" status={record.status === 'COMPLETED' ? 'success' : 'active'} />;
    }
  }, {
    title: t("auto.assigned"),
    dataIndex: 'assigned_to_name',
    key: 'assigned_to_name',
    width: 120,
    render: t => t || '-'
  }, {
    title: t("auto.created"),
    dataIndex: 'created_at',
    key: 'created_at',
    width: 100,
    render: d => d ? dayjs(d).format('DD/MM/YY') : '-'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 180,
    fixed: 'right',
    render: (_, record) => {
      return <Space size="small">
        <Tooltip title={t("auto.view_details")}><Button icon={<EyeOutlined />} size="small" onClick={() => viewDetail(record.id)} /></Tooltip>
        {record.status === 'PLANNED' && <Tooltip title={t("auto.start")}><Button type="primary" icon={<PlayCircleOutlined />} size="small" onClick={() => handleStatusChange(record.id, 'IN_PROGRESS')} /></Tooltip>}
        {record.status === 'IN_PROGRESS' && <>
          <Tooltip title={t("auto.complete")}><Button icon={<CheckCircleOutlined />} size="small" style={{
            color: '#52c41a',
            borderColor: '#52c41a'
          }} onClick={() => handleStatusChange(record.id, 'COMPLETED')} /></Tooltip>
          <Tooltip title={t("auto.hold")}><Button icon={<PauseCircleOutlined />} size="small" onClick={() => handleStatusChange(record.id, 'ON_HOLD')} /></Tooltip>
        </>}
        {record.status === 'ON_HOLD' && <Tooltip title={t("auto.resume")}><Button type="primary" icon={<PlayCircleOutlined />} size="small" onClick={() => handleStatusChange(record.id, 'IN_PROGRESS')} /></Tooltip>}
        <Popconfirm title={t("auto.delete_this_work_order")} onConfirm={() => handleDelete(record.id)}>
          <Button danger icon={<DeleteOutlined />} size="small" />
        </Popconfirm>
      </Space>;
    }
  }];
  return <div style={{
    padding: 24
  }}>
    <Title level={3}>{t("auto._work_orders_production_tracki")}</Title>
    <Text type="secondary">{t("auto.manage_work_orders_track_produ")}</Text>

    {/* Stats Cards */}
    <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_wos")} value={stats.total || 0} prefix={<FileTextOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.planned")} value={stats.planned || 0} styles={{
        content: {
          color: '#1890ff'
        }
      }} prefix={<ClockCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.in_progress")} value={stats.in_progress || 0} styles={{
        content: {
          color: '#faad14'
        }
      }} prefix={<PlayCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.completed")} value={stats.completed || 0} styles={{
        content: {
          color: '#52c41a'
        }
      }} prefix={<CheckCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.on_hold")} value={stats.on_hold || 0} styles={{
        content: {
          color: '#ff4d4f'
        }
      }} prefix={<PauseCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_units")} value={stats.total_units || 0} prefix={<ExperimentOutlined />} /></Card></Col>
    </Row>

    {/* Toolbar */}
    <Card size="small" style={{
      marginBottom: 16
    }}>
      <Space wrap>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModal(true)}>{t("auto.new_work_order")}</Button>
        <Select placeholder={t("auto.from_sales_order")} style={{
          width: 250
        }} allowClear showSearch optionFilterProp="children" onChange={v => v && handleCreateFromOrder(v)}>
          {orders.filter(o => o.status !== 'CANCELLED').map(o => <Option key={o.id} value={o.id}>{o.order_number} — {o.customer_name}</Option>)}
        </Select>
        <Divider orientation="vertical" />
        <Input.Search placeholder={t("auto.search_wos")} style={{
          width: 200
        }} allowClear onSearch={v => setFilters(f => ({
          ...f,
          search: v
        }))} />
        <Select placeholder={t("auto.status")} style={{
          width: 140
        }} allowClear onChange={v => setFilters(f => ({
          ...f,
          status: v
        }))}>
          {Object.entries(statusConfig).map(([k, v]) => <Option key={k} value={k}>{v.label}</Option>)}
        </Select>
        <Select placeholder={t("auto.priority")} style={{
          width: 140
        }} allowClear onChange={v => setFilters(f => ({
          ...f,
          priority: v
        }))}>
          {Object.entries(priorityConfig).map(([k, v]) => <Option key={k} value={k}>{v.label}</Option>)}
        </Select>
        <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
      </Space>
    </Card>

    {/* Table */}
    <Table columns={columns} dataSource={workOrders} rowKey="id" loading={loading} scroll={{
      x: 1100
    }} pagination={{
      pageSize: 20,
      showSizeChanger: true,
      showTotal: t => `${t} work orders`
    }} size="small" />

    {/* Create Modal */}
    <Modal title={t("auto.create_work_order")} open={createModal} onCancel={() => setCreateModal(false)} onOk={() => form.submit()} width={600} okText={t("auto.create")}>
      <Form form={form} layout="vertical" onFinish={handleCreate} initialValues={{
        priority: 'medium',
        quantity: 1
      }}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="order_id" label={t("auto.sales_order_optional")}>
              <Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.link_to_order")}>
                {orders.map(o => <Option key={o.id} value={o.id}>{o.order_number} — {o.customer_name}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="bom_model_id" label={t("auto.bom_product")}>
              <Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.select_bom_1")}>
                {boms.map(b => <Option key={b.id} value={b.id}>{b.name}</Option>)}
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="quantity" label={t("auto.quantity")} rules={[{
              required: true
            }]}>
              <InputNumber min={1} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="priority" label={t("auto.priority")} rules={[{
              required: true
            }]}>
              <Select>
                {Object.entries(priorityConfig).map(([k, v]) => <Option key={k} value={k}>{v.label}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="assigned_to" label={t("auto.assigned_to")}>
              <Select allowClear placeholder={t("auto.worker")}>
                {users.map(u => <Option key={u.id} value={u.id}>{u.full_name || u.username}</Option>)}
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="scheduled_start" label={t("auto.scheduled_start")}>
              <DatePicker style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="scheduled_end" label={t("auto.scheduled_end")}>
              <DatePicker style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="notes" label={t("auto.notes")}>
          <TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>

    {/* Detail Drawer */}
    <Drawer title={selectedWO ? `Work Order: ${selectedWO.wo_number}` : ''} open={detailDrawer} onClose={() => {
      setDetailDrawer(false);
      setSelectedWO(null);
    }} size="large">
      {selectedWO && <>
        <Row gutter={16} style={{
          marginBottom: 16
        }}>
          <Col span={8}>
            <Statistic title={t("auto.status")} value=" " prefix={<Tag color={statusConfig[selectedWO.status]?.color} icon={statusConfig[selectedWO.status]?.icon}>
              {statusConfig[selectedWO.status]?.label}
            </Tag>} />
          </Col>
          <Col span={8}>
            <Statistic title={t("auto.priority")} value=" " prefix={<Tag color={priorityConfig[selectedWO.priority]?.color}>
              {priorityConfig[selectedWO.priority]?.label}
            </Tag>} />
          </Col>
          <Col span={8}>
            <Statistic title={t("auto.quantity")} value={selectedWO.quantity} />
          </Col>
        </Row>

        {selectedWO.order_number && <Alert type="info" showIcon style={{
          marginBottom: 16
        }} title={`Linked to Order: ${selectedWO.order_number}`} description={`Customer: ${selectedWO.customer_name || 'N/A'}`} />}

        {selectedWO.bom_name && <Alert type="success" showIcon icon={<ToolOutlined />} style={{
          marginBottom: 16
        }} title={`Product: ${selectedWO.bom_name}`} />}

        <Divider>{t("auto.production_stages")}</Divider>

        {selectedWO.stages && selectedWO.stages.length > 0 ? <>
          <Progress percent={Math.round(selectedWO.stages.filter(s => s.status === 'COMPLETED').length / selectedWO.stages.length * 100)} style={{
            marginBottom: 16
          }} status={selectedWO.status === 'COMPLETED' ? 'success' : 'active'} />
          <Steps direction="vertical" size="small" current={selectedWO.stages.findIndex(s => s.status === 'IN_PROGRESS')} items={selectedWO.stages.map(stage => {
            return {
              title: <Space>
                <Text strong>{stage.stage_name}</Text>
                <Tag color={stageConfig[stage.status]?.color}>{stageConfig[stage.status]?.label}</Tag>
                {stage.machine_name && <Tag><ToolOutlined /> {stage.machine_name}</Tag>}
              </Space>,
              description: <Space direction="vertical" size={4} style={{
                marginTop: 4
              }}>
                {stage.assigned_to_name && <Text type="secondary">👷 {stage.assigned_to_name}</Text>}
                {stage.started_at && <Text type="secondary">{t("auto.started")}{dayjs(stage.started_at).format('DD/MM HH:mm')}</Text>}
                {stage.completed_at && <Text type="secondary">{t("auto.done")}{dayjs(stage.completed_at).format('DD/MM HH:mm')} ({stage.actual_duration_min}{t("auto.min")}</Text>}
                <Space style={{
                  marginTop: 4
                }}>
                  {stage.status === 'PENDING' && <Button type="primary" size="small" icon={<PlayCircleOutlined />} onClick={() => handleStageStart(stage.id)}>{t("auto.start")}</Button>}
                  {stage.status === 'IN_PROGRESS' && <Button size="small" icon={<CheckCircleOutlined />} style={{
                    color: '#52c41a',
                    borderColor: '#52c41a'
                  }} onClick={() => handleStageComplete(stage.id)}>{t("auto.complete")}</Button>}
                </Space>
              </Space>,
              status: stage.status === 'COMPLETED' ? 'finish' : stage.status === 'IN_PROGRESS' ? 'process' : 'wait'
            };
          })} />
        </> : <Text type="secondary">{t("auto.no_stages_defined")}</Text>}

        <Divider />
        <Space>
          {selectedWO.status === 'PLANNED' && <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => handleStatusChange(selectedWO.id, 'IN_PROGRESS')}>{t("auto.start_work_order")}</Button>}
          {selectedWO.status === 'IN_PROGRESS' && <>
            <Button icon={<CheckCircleOutlined />} style={{
              color: '#52c41a',
              borderColor: '#52c41a'
            }} onClick={() => handleStatusChange(selectedWO.id, 'COMPLETED')}>{t("auto.complete")}</Button>
            <Button icon={<PauseCircleOutlined />} onClick={() => handleStatusChange(selectedWO.id, 'ON_HOLD')}>{t("auto.hold")}</Button>
          </>}
          {selectedWO.status === 'ON_HOLD' && <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => handleStatusChange(selectedWO.id, 'IN_PROGRESS')}>{t("auto.resume")}</Button>}
        </Space>

        {selectedWO.notes && <>
          <Divider />
          <Text type="secondary">{t("auto.notes_1")}{selectedWO.notes}</Text>
        </>}
      </>}
    </Drawer>
  </div>;
};
export default WorkOrders;