import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Input, Select, InputNumber, message, Statistic, Row, Col, Drawer, Divider, Popconfirm, Typography, DatePicker, Alert } from 'antd';
import { PlusOutlined, ReloadOutlined, CheckCircleOutlined, SendOutlined, DeleteOutlined, EyeOutlined, DollarOutlined, SwapOutlined, FileTextOutlined, PercentageOutlined, MinusCircleOutlined } from '@ant-design/icons';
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
const Quotations = () => {
  const {
    t
  } = useLocalization();

  const statusConfig = {
    DRAFT: {
      color: 'default',
      label: t("auto.draft")
    },
    SENT: {
      color: 'processing',
      label: t("auto.sent")
    },
    ACCEPTED: {
      color: 'success',
      label: t("auto.accepted")
    },
    REJECTED: {
      color: 'error',
      label: t("auto.rejected")
    },
    EXPIRED: {
      color: 'warning',
      label: t("auto.expired")
    },
    CONVERTED: {
      color: 'cyan',
      label: t("auto.converted")
    }
  };
  const [quotes, setQuotes] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [createModal, setCreateModal] = useState(false);
  const [detailDrawer, setDetailDrawer] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [boms, setBoms] = useState([]);
  const [items, setItems] = useState([{
    description: '',
    quantity: 1,
    selling_price: 0,
    unit_cost: 0,
    bom_model_id: null
  }]);
  const [form] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, sRes] = await Promise.all([api.get('/quotations'), api.get('/quotations/stats')]);
      setQuotes(qRes.data);
      setStats(sRes.data);
    } catch (err) {
      message.error('Failed to load quotes');
    }
    setLoading(false);
  }, []);
  const fetchDropdowns = useCallback(async () => {
    try {
      const [cRes, bRes] = await Promise.all([api.get('/customers').catch(() => ({
        data: []
      })), api.get('/boms').catch(() => ({
        data: []
      }))]);
      setCustomers(Array.isArray(cRes.data) ? cRes.data : cRes.data?.customers || []);
      setBoms(Array.isArray(bRes.data) ? bRes.data : bRes.data?.models || []);
    } catch (_) { }
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    fetchDropdowns();
  }, [fetchDropdowns]);
  const handleBomSelect = async (bomId, idx) => {
    try {
      const res = await api.get(`/quotations/bom-cost/${bomId}`);
      const bom = boms.find(b => b.id === bomId);
      setItems(prev => prev.map((item, i) => i === idx ? {
        ...item,
        bom_model_id: bomId,
        description: bom?.name || item.description,
        unit_cost: Math.round(res.data.total_cost * 100) / 100,
        selling_price: item.selling_price || Math.round(res.data.total_cost * 1.3 * 100) / 100 // 30% default margin
      } : item));
    } catch (_) {
      message.warning('Could not fetch BOM cost');
    }
  };
  const handleCreate = async values => {
    try {
      const customer = customers.find(c => c.id === values.customer_id);
      await api.post('/quotations', {
        ...values,
        customer_name: customer?.name || values.customer_name || '',
        valid_until: values.valid_until?.format('YYYY-MM-DD'),
        items
      });
      message.success('Quotation created');
      setCreateModal(false);
      form.resetFields();
      setItems([{
        description: '',
        quantity: 1,
        selling_price: 0,
        unit_cost: 0,
        bom_model_id: null
      }]);
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed');
    }
  };
  const handleStatus = async (id, status) => {
    try {
      await api.put(`/quotations/${id}/status`, {
        status
      });
      message.success(`Status: ${status}`);
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const handleConvert = async id => {
    try {
      const res = await api.post(`/quotations/${id}/convert-to-order`);
      message.success(`Converted → ${res.data.order_number}`);
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed');
    }
  };
  const handleDelete = async id => {
    try {
      await api.delete(`/quotations/${id}`);
      message.success('Deleted');
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const viewDetail = async id => {
    try {
      const res = await api.get(`/quotations/${id}`);
      setDetailDrawer(res.data);
    } catch (_) {
      message.error('Failed');
    }
  };
  const addItem = () => setItems(prev => [...prev, {
    description: '',
    quantity: 1,
    selling_price: 0,
    unit_cost: 0,
    bom_model_id: null
  }]);
  const removeItem = idx => setItems(prev => prev.filter((_, i) => i !== idx));
  const updateItem = (idx, field, value) => setItems(prev => prev.map((item, i) => i === idx ? {
    ...item,
    [field]: value
  } : item));
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.selling_price, 0);
  const totalCost = items.reduce((sum, item) => sum + item.quantity * item.unit_cost, 0);
  const columns = [{
    title: t("auto.quote"),
    dataIndex: 'quote_number',
    key: 'num',
    width: 130,
    render: (t, r) => <Button type="link" onClick={() => viewDetail(r.id)} style={{
      fontWeight: 'bold',
      padding: 0
    }}>{t}</Button>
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
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer',
    ellipsis: true
  }, {
    title: t("auto.total"),
    dataIndex: 'total_amount',
    key: 'total',
    width: 120,
    render: v => <Text strong>{Number(v || 0).toLocaleString('en', {
      minimumFractionDigits: 2
    })}</Text>
  }, {
    title: t("auto.cost"),
    dataIndex: 'total_cost',
    key: 'cost',
    width: 110,
    render: v => Number(v || 0).toLocaleString('en', {
      minimumFractionDigits: 2
    })
  }, {
    title: t("auto.margin"),
    dataIndex: 'margin_pct',
    key: 'margin',
    width: 90,
    render: v => <Tag color={v >= 20 ? 'success' : v >= 10 ? 'warning' : 'error'}>{v || 0}%</Tag>
  }, {
    title: t("auto.valid_until"),
    dataIndex: 'valid_until',
    key: 'valid',
    width: 100,
    render: d => d ? dayjs(d).format('DD/MM/YY') : '-'
  }, {
    title: t("auto.rev"),
    dataIndex: 'revision',
    key: 'rev',
    width: 50,
    align: 'center'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 200,
    fixed: 'right',
    render: (_, r) => {
      return <Space size="small">
        <Button icon={<EyeOutlined />} size="small" onClick={() => viewDetail(r.id)} />
        {r.status === 'DRAFT' && <Button size="small" icon={<SendOutlined />} onClick={() => handleStatus(r.id, 'SENT')}>{t("auto.send")}</Button>}
        {r.status === 'SENT' && <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => handleStatus(r.id, 'ACCEPTED')}>{t("auto.accept")}</Button>}
        {r.status === 'ACCEPTED' && <Button size="small" icon={<SwapOutlined />} style={{
          color: '#13c2c2',
          borderColor: '#13c2c2'
        }} onClick={() => handleConvert(r.id)}>{t("auto._order")}</Button>}
        <Popconfirm title={t("auto.delete_1")} onConfirm={() => handleDelete(r.id)}>
          <Button danger size="small" icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }];
  return <div style={{
    padding: 24
  }}>
    <Title level={3}>{t("auto._quotations_costing")}</Title>
    <Text type="secondary">{t("auto.create_quotes_with_auto_bom_co")}</Text>

    <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_quotes")} value={stats.total || 0} prefix={<FileTextOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.drafts")} value={stats.drafts || 0} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.sent")} value={stats.sent || 0} styles={{
        content: {
          color: '#1890ff'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.accepted")} value={stats.accepted || 0} styles={{
        content: {
          color: '#52c41a'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.avg_margin")} value={stats.avg_margin || 0} suffix="%" styles={{
        content: {
          color: stats.avg_margin >= 20 ? '#52c41a' : '#faad14'
        }
      }} prefix={<PercentageOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_value")} value={Number(stats.total_value || 0).toLocaleString()} prefix={<DollarOutlined />} /></Card></Col>
    </Row>

    <Space style={{
      marginBottom: 16
    }}>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModal(true)}>{t("auto.new_quotation")}</Button>
      <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
    </Space>

    <Table columns={columns} dataSource={quotes} rowKey="id" loading={loading} size="small" scroll={{
      x: 1100
    }} pagination={{
      pageSize: 15
    }} />

    {/* Create Modal */}
    <Modal title={t("auto.new_quotation")} open={createModal} onCancel={() => {
      setCreateModal(false);
      form.resetFields();
      setItems([{
        description: '',
        quantity: 1,
        selling_price: 0,
        unit_cost: 0,
        bom_model_id: null
      }]);
    }} onOk={() => form.submit()} width={850} okText={t("auto.create")}>
      <Form form={form} layout="vertical" onFinish={handleCreate} initialValues={{
        tax_rate: 14,
        discount_pct: 0
      }}>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="customer_id" label={t("auto.customer_1")}>
              <Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.select_customer")}>
                {customers.map(c => <Option key={c.id} value={c.id}>{c.name}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="valid_until" label={t("auto.valid_until")}>
              <DatePicker style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={4}><Form.Item name="tax_rate" label={t("auto.tax_1")}><InputNumber min={0} max={100} style={{
            width: '100%'
          }} /></Form.Item></Col>
          <Col span={4}><Form.Item name="discount_pct" label={t("auto.discount_2")}><InputNumber min={0} max={100} style={{
            width: '100%'
          }} /></Form.Item></Col>
        </Row>

        <Divider>{t("auto.line_items")}</Divider>
        {items.map((item, idx) => {
          return <Row key={idx} gutter={8} style={{
            marginBottom: 8
          }} align="middle">
            <Col span={5}>
              <Select size="small" allowClear placeholder={t("auto.bom")} showSearch optionFilterProp="children" value={item.bom_model_id} onChange={v => {
                updateItem(idx, 'bom_model_id', v);
                if (v) handleBomSelect(v, idx);
              }}>
                {boms.map(b => <Option key={b.id} value={b.id}>{b.name}</Option>)}
              </Select>
            </Col>
            <Col span={6}>
              <Input size="small" placeholder={t("auto.description")} value={item.description} onChange={e => updateItem(idx, 'description', e.target.value)} />
            </Col>
            <Col span={3}>
              <InputNumber size="small" min={1} placeholder={t("auto.qty")} value={item.quantity} onChange={v => updateItem(idx, 'quantity', v)} style={{
                width: '100%'
              }} />
            </Col>
            <Col span={4}>
              <InputNumber size="small" min={0} placeholder={t("auto.cost_1")} value={item.unit_cost} onChange={v => updateItem(idx, 'unit_cost', v)} style={{
                width: '100%'
              }} addonBefore="C" />
            </Col>
            <Col span={4}>
              <InputNumber size="small" min={0} placeholder={t("auto.price")} value={item.selling_price} onChange={v => updateItem(idx, 'selling_price', v)} style={{
                width: '100%'
              }} addonBefore="$" />
            </Col>
            <Col span={2}>
              <Button danger size="small" icon={<MinusCircleOutlined />} onClick={() => removeItem(idx)} disabled={items.length === 1} />
            </Col>
          </Row>;
        })}
        <Button type="dashed" block onClick={addItem} icon={<PlusOutlined />} style={{
          marginBottom: 12
        }}>{t("auto.add_item")}</Button>

        <Row gutter={16}>
          <Col span={8}><Statistic title={t("auto.subtotal")} value={subtotal.toFixed(2)} /></Col>
          <Col span={8}><Statistic title={t("auto.total_cost")} value={totalCost.toFixed(2)} /></Col>
          <Col span={8}><Statistic title={t("auto.margin")} value={subtotal > 0 ? ((subtotal - totalCost) / subtotal * 100).toFixed(1) : 0} suffix="%" styles={{
            content: {
              color: subtotal > totalCost ? '#52c41a' : '#ff4d4f'
            }
          }} /></Col>
        </Row>

        <Form.Item name="notes" label={t("auto.notes")} style={{
          marginTop: 12
        }}>
          <TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>

    {/* Detail Drawer */}
    <Drawer title={detailDrawer ? `Quotation: ${detailDrawer.quote_number}` : ''} open={!!detailDrawer} onClose={() => setDetailDrawer(null)}>
      {detailDrawer && <>
        <Row gutter={16} style={{
          marginBottom: 16
        }}>
          <Col span={8}><Statistic title={t("auto.status")} value=" " prefix={<Tag color={statusConfig[detailDrawer.status]?.color}>{statusConfig[detailDrawer.status]?.label}</Tag>} /></Col>
          <Col span={8}><Statistic title={t("auto.total")} value={Number(detailDrawer.total_amount || 0).toLocaleString('en', {
            minimumFractionDigits: 2
          })} /></Col>
          <Col span={8}><Statistic title={t("auto.margin")} value={detailDrawer.margin_pct || 0} suffix="%" styles={{
            content: {
              color: detailDrawer.margin_pct >= 20 ? '#52c41a' : '#ff4d4f'
            }
          }} /></Col>
        </Row>
        <Alert type="info" showIcon title={`Customer: ${detailDrawer.customer_name || 'N/A'}`} description={`Valid until: ${detailDrawer.valid_until ? dayjs(detailDrawer.valid_until).format('DD/MM/YYYY') : 'N/A'} | Rev ${detailDrawer.revision}`} style={{
          marginBottom: 16
        }} />

        <Divider>{t("auto.line_items")}</Divider>
        <Table size="small" pagination={false} dataSource={detailDrawer.items || []} rowKey="id" columns={[{
          title: t("auto.description"),
          dataIndex: 'description',
          key: 'desc'
        }, {
          title: t("auto.bom"),
          dataIndex: 'bom_name',
          key: 'bom',
          render: t => t || '-'
        }, {
          title: t("auto.qty"),
          dataIndex: 'quantity',
          key: 'qty',
          width: 60
        }, {
          title: t("auto.cost"),
          dataIndex: 'unit_cost',
          key: 'cost',
          width: 80,
          render: v => Number(v).toFixed(2)
        }, {
          title: t("auto.price"),
          dataIndex: 'selling_price',
          key: 'price',
          width: 80,
          render: v => Number(v).toFixed(2)
        }, {
          title: t("auto.line_total"),
          dataIndex: 'line_total',
          key: 'total',
          width: 100,
          render: v => Number(v).toFixed(2)
        }]} />

        <Divider />
        <Row gutter={16}>
          <Col span={6}><Statistic title={t("auto.subtotal")} value={Number(detailDrawer.subtotal || 0).toFixed(2)} size="small" /></Col>
          <Col span={6}><Statistic title={t("auto.discount_1")} value={`${detailDrawer.discount_pct || 0}%`} size="small" /></Col>
          <Col span={6}><Statistic title={t("auto.tax")} value={`${detailDrawer.tax_rate || 0}%`} size="small" /></Col>
          <Col span={6}><Statistic title={t("auto.total")} value={Number(detailDrawer.total_amount || 0).toFixed(2)} styles={{
            content: {
              fontWeight: 'bold'
            }
          }} size="small" /></Col>
        </Row>
      </>}
    </Drawer>
  </div>;
};
export default Quotations;