import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Input, Select, InputNumber, message, Statistic, Row, Col, Popconfirm, Typography, DatePicker } from 'antd';
import { PlusOutlined, ReloadOutlined, CheckCircleOutlined, DeleteOutlined, WarningOutlined, ClockCircleOutlined, DollarOutlined, PlayCircleOutlined } from '@ant-design/icons';
import api from '../services/api';
import dayjs from 'dayjs';
const {
  Option
} = Select;
const {
  TextArea
} = Input;
const ISSUE_TYPES = ['DAMAGED', 'DEFECTIVE', 'MISSING_PARTS', 'ASSEMBLY', 'OTHER'];
const {
  Title,
  Text
} = Typography;
const EQUAL_SIGNS = '================================';
const WarrantyClaims = () => {
  const {
    t
  } = useLocalization();

  const statusConfig = {
    OPEN: {
      color: 'error',
      label: t("auto._open")
    },
    IN_PROGRESS: {
      color: 'processing',
      label: t("auto._in_progress")
    },
    RESOLVED: {
      color: 'success',
      label: t("auto._resolved")
    },
    CLOSED: {
      color: 'default',
      label: t("auto._closed")
    }
  };
  const [claims, setClaims] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [createModal, setCreateModal] = useState(false);
  const [resolveModal, setResolveModal] = useState(null);
  const [orders, setOrders] = useState([]);
  const [form] = Form.useForm();
  const [resolveForm] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([api.get('/warranty'), api.get('/warranty/stats')]);
      setClaims(cRes.data);
      setStats(sRes.data);
    } catch (_) {
      message.error('Failed');
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    api.get('/orders').then(r => setOrders(Array.isArray(r.data) ? r.data : r.data?.orders || [])).catch(() => { });
  }, []);
  const handleCreate = async values => {
    try {
      const order = orders.find(o => o.id === values.order_id);
      await api.post('/warranty', {
        ...values,
        customer_name: order?.customer_name || '',
        received_date: values.received_date?.format('YYYY-MM-DD')
      });
      message.success('Claim created');
      setCreateModal(false);
      form.resetFields();
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed');
    }
  };
  const handleResolve = async values => {
    try {
      await api.put(`/warranty/${resolveModal}/resolve`, values);
      message.success('Resolved');
      setResolveModal(null);
      resolveForm.resetFields();
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const handleStatus = async (id, status) => {
    try {
      await api.put(`/warranty/${id}/status`, {
        status
      });
      message.success(`Status: ${status}`);
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const handleDelete = async id => {
    try {
      await api.delete(`/warranty/${id}`);
      message.success('Deleted');
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const columns = [{
    title: t("auto.claim"),
    dataIndex: 'claim_number',
    key: 'num',
    width: 120,
    render: t => <Text strong>{t}</Text>
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    width: 120,
    render: s => <Tag color={statusConfig[s]?.color}>{statusConfig[s]?.label || s}</Tag>,
    filters: Object.entries(statusConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (v, r) => r.status === v
  }, {
    title: t("auto.order"),
    dataIndex: 'order_number',
    key: 'order',
    width: 100,
    render: t => t || '-'
  }, {
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer',
    width: 130,
    ellipsis: true
  }, {
    title: t("auto.product"),
    dataIndex: 'product_name',
    key: 'product',
    width: 130,
    ellipsis: true
  }, {
    title: t("auto.issue_type"),
    dataIndex: 'issue_type',
    key: 'issue',
    width: 130
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'desc',
    ellipsis: true
  }, {
    title: t("auto.received"),
    dataIndex: 'received_date',
    key: 'date',
    width: 100,
    render: d => d ? dayjs(d).format('DD/MM/YY') : '-'
  }, {
    title: t("auto.resolution"),
    dataIndex: 'resolution',
    key: 'res',
    width: 100,
    render: t => t ? <Tag color="success">{t}</Tag> : '-'
  }, {
    title: t("auto.cost"),
    dataIndex: 'cost',
    key: 'cost',
    width: 80,
    render: v => v > 0 ? Number(v).toFixed(2) : '-'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 180,
    fixed: 'right',
    render: (_, r) => {
      return <Space size="small">
        {r.status === 'OPEN' && <Button size="small" icon={<PlayCircleOutlined />} onClick={() => handleStatus(r.id, 'IN_PROGRESS')}>{t("auto.start")}</Button>}
        {(r.status === 'OPEN' || r.status === 'IN_PROGRESS') && <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => setResolveModal(r.id)}>{t("auto.resolve")}</Button>}
        <Popconfirm title={t("auto.delete_1")} onConfirm={() => handleDelete(r.id)}>
          <Button danger size="small" icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }];
  return <div style={{
    padding: 24
  }}>
    <Title level={3}>{t("auto._warranty_returns")}</Title>
    <Text type="secondary">{t("auto.track_customer_warranty_claims")}</Text>
    <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_claims")} value={stats.total || 0} prefix={<WarningOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.open")} value={stats.open_claims || 0} styles={{
        content: {
          color: '#ff4d4f'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.in_progress")} value={stats.in_progress || 0} styles={{
        content: {
          color: '#1890ff'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.resolved")} value={stats.resolved || 0} styles={{
        content: {
          color: '#52c41a'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.avg_resolution")} value={`${stats.avg_resolution_days || 0}d`} prefix={<ClockCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.warranty_cost")} value={Number(stats.total_cost || 0).toFixed(0)} prefix={<DollarOutlined />} /></Card></Col>
    </Row>
    <Space style={{
      marginBottom: 16
    }}>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModal(true)}>{t("auto.new_claim")}</Button>
      <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
    </Space>
    <Table columns={columns} dataSource={claims} rowKey="id" loading={loading} size="small" scroll={{
      x: 1300
    }} pagination={{
      pageSize: 15
    }} />

    {/* Create */}
    <Modal title={t("auto.new_warranty_claim")} open={createModal} onCancel={() => {
      setCreateModal(false);
      form.resetFields();
    }} onOk={() => form.submit()} width={550} okText={t("auto.create")}>
      <Form form={form} layout="vertical" onFinish={handleCreate} initialValues={{
        priority: 'medium'
      }}>
        <Form.Item name="order_id" label={t("auto.order_1")}><Select allowClear showSearch optionFilterProp="children">{orders.map(o => <Option key={o.id} value={o.id}>{o.order_number} — {o.customer_name}</Option>)}</Select></Form.Item>
        <Form.Item name="product_name" label={t("auto.product")} rules={[{
          required: true
        }]}><Input placeholder={t("auto.which_product_has_the_issue")} /></Form.Item>
        <Form.Item name="issue_type" label={t("auto.issue_type")} rules={[{
          required: true
        }]}>
          <Select placeholder={t("auto.select_issue_type")}>{ISSUE_TYPES.map(t => <Option key={t} value={t}>{t}</Option>)}</Select>
        </Form.Item>
        <Form.Item name="description" label={t("auto.description")} rules={[{
          required: true
        }]}><TextArea rows={3} placeholder={t("auto.describe_the_issue")} /></Form.Item>
        <Row gutter={16}>
          <Col span={12}><Form.Item name="priority" label={t("auto.priority")}><Select><Option value="low">{t("auto.low")}</Option><Option value="medium">{t("auto.medium")}</Option><Option value="high">{t("auto.high")}</Option><Option value="urgent">{t("auto.urgent")}</Option></Select></Form.Item></Col>
          <Col span={12}><Form.Item name="received_date" label={t("auto.received_date")}><DatePicker style={{
            width: '100%'
          }} /></Form.Item></Col>
        </Row>
      </Form>
    </Modal>

    {/* Resolve */}
    <Modal title={t("auto.resolve_claim")} open={!!resolveModal} onCancel={() => {
      setResolveModal(null);
      resolveForm.resetFields();
    }} onOk={() => resolveForm.submit()} okText={t("auto.resolve")}>
      <Form form={resolveForm} layout="vertical" onFinish={handleResolve}>
        <Form.Item name="resolution" label={t("auto.resolution")} rules={[{
          required: true
        }]}>
          <Select><Option value="REPAIRED">{t("auto._repaired")}</Option><Option value="REPLACED">{t("auto._replaced")}</Option><Option value="REFUNDED">{t("auto._refunded")}</Option><Option value="REJECTED">{t("auto._rejected")}</Option></Select>
        </Form.Item>
        <Form.Item name="cost" label={t("auto.resolution_cost")}><InputNumber min={0} style={{
          width: '100%'
        }} /></Form.Item>
        <Form.Item name="resolution_notes" label={t("auto.notes")}><TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default WarrantyClaims;