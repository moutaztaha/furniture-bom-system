import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Input, Select, InputNumber, message, Statistic, Row, Col, Popconfirm, Typography, DatePicker, Tabs } from 'antd';
import { PlusOutlined, ReloadOutlined, ToolOutlined, CheckCircleOutlined, DeleteOutlined, PlayCircleOutlined, WarningOutlined, ClockCircleOutlined, SettingOutlined, DollarOutlined } from '@ant-design/icons';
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
const Maintenance = () => {
  const {
    t
  } = useLocalization();

  const typeConfig = {
    PREVENTIVE: {
      color: 'blue',
      label: t("auto._preventive")
    },
    CORRECTIVE: {
      color: 'orange',
      label: t("auto._corrective")
    },
    BREAKDOWN: {
      color: 'red',
      label: t("auto._breakdown")
    }
  };
  const statusConfig = {
    PLANNED: {
      color: 'default',
      label: t("auto.planned")
    },
    IN_PROGRESS: {
      color: 'processing',
      label: t("auto.in_progress")
    },
    COMPLETED: {
      color: 'success',
      label: t("auto.completed")
    },
    CANCELLED: {
      color: 'error',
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
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [createModal, setCreateModal] = useState(false);
  const [completeModal, setCompleteModal] = useState(null);
  const [machines, setMachines] = useState([]);
  const [form] = Form.useForm();
  const [completeForm] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, sRes] = await Promise.all([api.get('/maintenance'), api.get('/maintenance/stats')]);
      setOrders(mRes.data);
      setStats(sRes.data);
    } catch (_) {
      message.error('Failed to load');
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    api.get('/cost-centers/machines').then(r => setMachines(Array.isArray(r.data) ? r.data : [])).catch(() => { });
  }, []);
  const handleCreate = async values => {
    try {
      await api.post('/maintenance', {
        ...values,
        scheduled_date: values.scheduled_date?.format('YYYY-MM-DD')
      });
      message.success('Maintenance order created');
      setCreateModal(false);
      form.resetFields();
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed');
    }
  };
  const handleStatus = async (id, status) => {
    try {
      await api.put(`/maintenance/${id}/status`, {
        status
      });
      message.success(`Status: ${status}`);
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const handleComplete = async values => {
    try {
      await api.put(`/maintenance/${completeModal}/status`, {
        status: 'COMPLETED',
        ...values
      });
      message.success('Maintenance completed');
      setCompleteModal(null);
      completeForm.resetFields();
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const handleDelete = async id => {
    try {
      await api.delete(`/maintenance/${id}`);
      message.success('Deleted');
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const columns = [{
    title: t("auto.mo"),
    dataIndex: 'mo_number',
    key: 'num',
    width: 120,
    render: t => <Text strong>{t}</Text>
  }, {
    title: t("auto.type"),
    dataIndex: 'maintenance_type',
    key: 'type',
    width: 130,
    render: t => <Tag color={typeConfig[t]?.color}>{typeConfig[t]?.label || t}</Tag>,
    filters: Object.entries(typeConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (v, r) => r.maintenance_type === v
  }, {
    title: t("auto.priority"),
    dataIndex: 'priority',
    key: 'priority',
    width: 100,
    render: p => <Tag color={priorityConfig[p]?.color}>{priorityConfig[p]?.label || p}</Tag>
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    width: 110,
    render: s => <Tag color={statusConfig[s]?.color}>{statusConfig[s]?.label || s}</Tag>,
    filters: Object.entries(statusConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (v, r) => r.status === v
  }, {
    title: t("auto.machine"),
    key: 'machine',
    width: 150,
    render: (_, r) => r.machine_name ? (
      <><Text>{r.machine_name}</Text><br /><Text type="secondary" style={{ fontSize: 11 }}>{r.machine_code}</Text></>
    ) : '-'
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'desc',
    ellipsis: true
  }, {
    title: t("auto.assigned"),
    dataIndex: 'assigned_to',
    key: 'assigned',
    width: 110,
    render: t => t || '-'
  }, {
    title: t("auto.scheduled"),
    dataIndex: 'scheduled_date',
    key: 'date',
    width: 100,
    render: d => d ? dayjs(d).format('DD/MM/YY') : '-'
  }, {
    title: t("auto.downtime"),
    dataIndex: 'downtime_minutes',
    key: 'down',
    width: 80,
    align: 'center',
    render: v => v ? `${v} min` : '-'
  }, {
    title: t("auto.cost"),
    dataIndex: 'cost',
    key: 'cost',
    width: 80,
    render: v => v > 0 ? Number(v).toFixed(2) : '-'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 160,
    fixed: 'right',
    render: (_, r) => {
      return <Space size="small">
        {r.status === 'PLANNED' && <Button size="small" type="primary" icon={<PlayCircleOutlined />} onClick={() => handleStatus(r.id, 'IN_PROGRESS')}>{t("auto.start")}</Button>}
        {r.status === 'IN_PROGRESS' && <Button size="small" icon={<CheckCircleOutlined />} style={{
          color: '#52c41a',
          borderColor: '#52c41a'
        }} onClick={() => setCompleteModal(r.id)}>{t("auto.complete")}</Button>}
        <Popconfirm title={t("auto.delete_1")} onConfirm={() => handleDelete(r.id)}>
          <Button danger size="small" icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }];
  const totalDowntime = stats.total_downtime || 0;
  return <div style={{
    padding: 24
  }}>
    <Title level={3}>{t("auto._maintenance_management")}</Title>
    <Text type="secondary">{t("auto.schedule_preventive_maintenanc")}</Text>
    <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_mos")} value={stats.total || 0} prefix={<ToolOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.planned")} value={stats.planned || 0} styles={{
        content: {
          color: '#1890ff'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.in_progress")} value={stats.in_progress || 0} styles={{
        content: {
          color: '#faad14'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.breakdowns")} value={stats.breakdowns || 0} styles={{
        content: {
          color: '#ff4d4f'
        }
      }} prefix={<WarningOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.downtime")} value={`${Math.round(totalDowntime / 60)}h`} styles={{
        content: {
          color: totalDowntime > 480 ? '#ff4d4f' : '#52c41a'
        }
      }} prefix={<ClockCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_cost")} value={Number(stats.total_cost || 0).toFixed(0)} prefix={<DollarOutlined />} /></Card></Col>
    </Row>
    <Space style={{
      marginBottom: 16
    }}>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModal(true)}>{t("auto.new_maintenance_order")}</Button>
      <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
    </Space>
    <Table columns={columns} dataSource={orders} rowKey="id" loading={loading} size="small" scroll={{
      x: 1200
    }} pagination={{
      pageSize: 15
    }} />

    {/* Create Modal */}
    <Modal title={t("auto.new_maintenance_order")} open={createModal} onCancel={() => {
      setCreateModal(false);
      form.resetFields();
    }} onOk={() => form.submit()} width={550} okText={t("auto.create")}>
      <Form form={form} layout="vertical" onFinish={handleCreate} initialValues={{
        maintenance_type: 'PREVENTIVE',
        priority: 'medium'
      }}>
        <Form.Item name="machine_id" label={t("auto.machine")} rules={[{
          required: true,
          message: t("auto.select_machine_1")
        }]}>
          <Select showSearch optionFilterProp="children" placeholder={t("auto.select_machine")}>{machines.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.code})</Option>)}</Select>
        </Form.Item>
        <Row gutter={16}>
          <Col span={12}><Form.Item name="maintenance_type" label={t("auto.type")}><Select>
            {Object.entries(typeConfig).map(([k, v]) => <Option key={k} value={k}>{v.label}</Option>)}
          </Select></Form.Item></Col>
          <Col span={12}><Form.Item name="priority" label={t("auto.priority")}><Select>
            {Object.entries(priorityConfig).map(([k, v]) => <Option key={k} value={k}>{v.label}</Option>)}
          </Select></Form.Item></Col>
        </Row>
        <Form.Item name="description" label={t("auto.description")} rules={[{
          required: true
        }]}>
          <TextArea rows={2} placeholder={t("auto.describe_maintenance_needed")} />
        </Form.Item>
        <Row gutter={16}>
          <Col span={12}><Form.Item name="assigned_to" label={t("auto.assigned_to")}><Input placeholder={t("auto.technician_name")} /></Form.Item></Col>
          <Col span={12}><Form.Item name="scheduled_date" label={t("auto.scheduled_date")}><DatePicker style={{
            width: '100%'
          }} /></Form.Item></Col>
        </Row>
        <Form.Item name="notes" label={t("auto.notes")}><TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>

    {/* Complete Modal */}
    <Modal title={t("auto.complete_maintenance")} open={!!completeModal} onCancel={() => {
      setCompleteModal(null);
      completeForm.resetFields();
    }} onOk={() => completeForm.submit()} okText={t("auto.complete")}>
      <Form form={completeForm} layout="vertical" onFinish={handleComplete}>
        <Form.Item name="downtime_minutes" label={t("auto.total_downtime_minutes")}>
          <InputNumber min={0} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item name="cost" label={t("auto.maintenance_cost")}>
          <InputNumber min={0} style={{
            width: '100%'
          }} />
        </Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default Maintenance;