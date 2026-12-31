import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Input, Select, InputNumber, message, Statistic, Row, Col, Popconfirm, Typography, DatePicker } from 'antd';
import { PlusOutlined, ReloadOutlined, CarOutlined, CheckCircleOutlined, DeleteOutlined, SendOutlined, InboxOutlined } from '@ant-design/icons';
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
const DeliveryNotes = () => {
  const {
    t
  } = useLocalization();

  const statusConfig = {
    PENDING: {
      color: 'default',
      label: t("auto._pending")
    },
    PACKED: {
      color: 'blue',
      label: t("auto._packed")
    },
    LOADED: {
      color: 'cyan',
      label: t("auto._loaded")
    },
    IN_TRANSIT: {
      color: 'processing',
      label: t("auto._in_transit")
    },
    DELIVERED: {
      color: 'success',
      label: t("auto._delivered")
    },
    CANCELLED: {
      color: 'error',
      label: t("auto._cancelled")
    }
  };
  const [deliveries, setDeliveries] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [createModal, setCreateModal] = useState(false);
  const [orders, setOrders] = useState([]);
  const [form] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, sRes] = await Promise.all([api.get('/delivery'), api.get('/delivery/stats')]);
      setDeliveries(dRes.data);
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
    api.get('/orders').then(r => setOrders(Array.isArray(r.data) ? r.data : r.data?.orders || [])).catch(() => { });
  }, []);
  const handleCreate = async values => {
    try {
      const order = orders.find(o => o.id === values.order_id);
      await api.post('/delivery', {
        ...values,
        customer_name: order?.customer_name || values.customer_name || '',
        delivery_date: values.delivery_date?.format('YYYY-MM-DD')
      });
      message.success('Delivery note created');
      setCreateModal(false);
      form.resetFields();
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed');
    }
  };
  const handleStatus = async (id, status) => {
    try {
      await api.put(`/delivery/${id}/status`, {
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
      await api.delete(`/delivery/${id}`);
      message.success('Deleted');
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const columns = [{
    title: t("auto.dn"),
    dataIndex: 'delivery_number',
    key: 'num',
    width: 130,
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
    width: 110,
    render: t => t || '-'
  }, {
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer',
    ellipsis: true
  }, {
    title: t("auto.driver"),
    dataIndex: 'driver_name',
    key: 'driver',
    width: 120,
    render: t => t || '-'
  }, {
    title: t("auto.delivery_date"),
    dataIndex: 'delivery_date',
    key: 'date',
    width: 110,
    render: d => d ? dayjs(d).format('DD/MM/YY') : '-'
  }, {
    title: t("auto.items"),
    dataIndex: 'total_items',
    key: 'items',
    width: 60,
    align: 'center'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 220,
    fixed: 'right',
    render: (_, r) => {
      return <Space size="small">
        {r.status === 'PENDING' && <Button size="small" icon={<InboxOutlined />} onClick={() => handleStatus(r.id, 'PACKED')}>{t("auto.pack")}</Button>}
        {r.status === 'PACKED' && <Button size="small" icon={<CarOutlined />} onClick={() => handleStatus(r.id, 'IN_TRANSIT')}>{t("auto.ship")}</Button>}
        {r.status === 'IN_TRANSIT' && <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => handleStatus(r.id, 'DELIVERED')}>{t("auto.delivered")}</Button>}
        <Popconfirm title={t("auto.delete_1")} onConfirm={() => handleDelete(r.id)}>
          <Button danger size="small" icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }];
  return <div style={{
    padding: 24
  }}>
    <Title level={3}>{t("auto._delivery_notes")}</Title>
    <Text type="secondary">{t("auto.create_delivery_notes_from_ord")}</Text>
    <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
      <Col xs={12} sm={6}><Card size="small"><Statistic title={t("auto.total")} value={stats.total || 0} /></Card></Col>
      <Col xs={12} sm={6}><Card size="small"><Statistic title={t("auto.pending")} value={stats.pending || 0} styles={{
        content: {
          color: '#faad14'
        }
      }} /></Card></Col>
      <Col xs={12} sm={6}><Card size="small"><Statistic title={t("auto.in_transit")} value={stats.in_transit || 0} styles={{
        content: {
          color: '#1890ff'
        }
      }} /></Card></Col>
      <Col xs={12} sm={6}><Card size="small"><Statistic title={t("auto.delivered")} value={stats.delivered || 0} styles={{
        content: {
          color: '#52c41a'
        }
      }} /></Card></Col>
    </Row>
    <Space style={{
      marginBottom: 16
    }}>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModal(true)}>{t("auto.new_delivery_note")}</Button>
      <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
    </Space>
    <Table columns={columns} dataSource={deliveries} rowKey="id" loading={loading} size="small" scroll={{
      x: 900
    }} pagination={{
      pageSize: 15
    }} />

    <Modal title={t("auto.new_delivery_note")} open={createModal} onCancel={() => {
      setCreateModal(false);
      form.resetFields();
    }} onOk={() => form.submit()} width={550} okText={t("auto.create")}>
      <Form form={form} layout="vertical" onFinish={handleCreate}>
        <Form.Item name="order_id" label={t("auto.sales_order")}><Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.link_to_order")}>{orders.map(o => <Option key={o.id} value={o.id}>{o.order_number} — {o.customer_name}</Option>)}</Select></Form.Item>
        <Row gutter={16}>
          <Col span={12}><Form.Item name="delivery_date" label={t("auto.delivery_date")}><DatePicker style={{
            width: '100%'
          }} /></Form.Item></Col>
          <Col span={12}><Form.Item name="total_items" label={t("auto.total_items")}><InputNumber min={0} style={{
            width: '100%'
          }} /></Form.Item></Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}><Form.Item name="driver_name" label={t("auto.driver")}><Input placeholder={t("auto.driver_name")} /></Form.Item></Col>
          <Col span={12}><Form.Item name="vehicle_info" label={t("auto.vehicle")}><Input placeholder={t("auto.vehicle_info")} /></Form.Item></Col>
        </Row>
        <Form.Item name="delivery_address" label={t("auto.address")}><TextArea rows={2} placeholder={t("auto.delivery_address")} /></Form.Item>
        <Form.Item name="contact_phone" label={t("auto.contact_phone")}><Input placeholder={t("auto.phone_number")} /></Form.Item>
        <Form.Item name="notes" label={t("auto.notes")}><TextArea rows={2} /></Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default DeliveryNotes;