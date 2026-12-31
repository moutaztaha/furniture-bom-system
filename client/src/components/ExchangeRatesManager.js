import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, Popconfirm, message, Row, Col, Statistic, DatePicker } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, SwapOutlined, GlobalOutlined, DollarOutlined } from '@ant-design/icons';
import api from '../services/api';
import dayjs from 'dayjs';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CAD', 'AUD', 'CHF', 'INR', 'EGP', 'SAR', 'AED'];
const ExchangeRatesManager = () => {
  const {
    t
  } = useLocalization();
  const [rates, setRates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingRate, setEditingRate] = useState(null);
  const [baseCurrency, setBaseCurrency] = useState('USD');
  const [form] = Form.useForm();

  // Fetch exchange rates
  const fetchRates = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get('/accounting/exchange-rates');
      setRates(response.data || []);
    } catch (error) {
      console.error('Error fetching exchange rates:', error);
      message.error('Failed to load exchange rates');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    fetchRates();
  }, [fetchRates]);

  // Handle create/edit
  const handleSubmit = async values => {
    try {
      const payload = {
        ...values,
        effective_date: values.effective_date?.toISOString()
      };
      if (editingRate) {
        await api.put(`/accounting/exchange-rates/${editingRate.id}`, payload);
        message.success('Exchange rate updated');
      } else {
        await api.post('/accounting/exchange-rates', payload);
        message.success('Exchange rate created');
      }
      setModalVisible(false);
      setEditingRate(null);
      form.resetFields();
      fetchRates();
    } catch (error) {
      message.error('Failed to save exchange rate');
    }
  };

  // Handle delete
  const handleDelete = async id => {
    try {
      await api.delete(`/accounting/exchange-rates/${id}`);
      message.success('Exchange rate deleted');
      fetchRates();
    } catch (error) {
      message.error('Failed to delete exchange rate');
    }
  };

  // Open edit modal
  const handleEdit = record => {
    setEditingRate(record);
    form.setFieldsValue({
      ...record,
      effective_date: record.effective_date ? dayjs(record.effective_date) : null
    });
    setModalVisible(true);
  };

  // Open create modal
  const handleCreate = () => {
    setEditingRate(null);
    form.resetFields();
    form.setFieldsValue({
      from_currency: 'USD'
    });
    setModalVisible(true);
  };

  // Stats
  const totalCurrencies = [...new Set(rates.map(r => r.to_currency))].length;
  const latestUpdate = rates.length > 0 ? new Date(Math.max(...rates.map(r => new Date(r.effective_date || r.created_at)))).toLocaleDateString() : 'N/A';
  const columns = [{
    title: t("auto.from"),
    dataIndex: 'from_currency',
    key: 'from',
    render: currency => <Tag color="blue">{currency}</Tag>,
    filters: COMMON_CURRENCIES.map(c => ({
      text: c,
      value: c
    })),
    onFilter: (value, record) => record.from_currency === value
  }, {
    title: '',
    key: 'arrow',
    width: 50,
    render: () => <SwapOutlined style={{
      color: '#999'
    }} />
  }, {
    title: t("auto.to"),
    dataIndex: 'to_currency',
    key: 'to',
    render: currency => <Tag color="green">{currency}</Tag>,
    filters: COMMON_CURRENCIES.map(c => ({
      text: c,
      value: c
    })),
    onFilter: (value, record) => record.to_currency === value
  }, {
    title: t("auto.rate"),
    dataIndex: 'rate',
    key: 'rate',
    render: rate => <Text strong style={{
      color: '#1890ff'
    }}>
                    {(rate || 0).toFixed(4)}
                </Text>,
    sorter: (a, b) => a.rate - b.rate
  }, {
    title: t("auto.effective_date"),
    dataIndex: 'effective_date',
    key: 'date',
    render: date => date ? dayjs(date).format('YYYY-MM-DD') : '-',
    sorter: (a, b) => new Date(a.effective_date) - new Date(b.effective_date)
  }, {
    title: t("auto.source"),
    dataIndex: 'source',
    key: 'source',
    render: source => source || 'Manual'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
                    <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
                    <Popconfirm title={t("auto.delete_this_exchange_rate")} onConfirm={() => handleDelete(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
                        <Button type="text" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>;
    }
  }];
  return <div style={{
    padding: '24px'
  }}>
            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.exchange_rates")} value={rates.length} prefix={<GlobalOutlined />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.currencies_tracked")} value={totalCurrencies} prefix={<DollarOutlined />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.last_updated_1")} value={latestUpdate} />
                    </Card>
                </Col>
            </Row>

            <Card title={<Space><GlobalOutlined /><span>{t("auto.exchange_rates")}</span></Space>} extra={<Space>
                        <Button icon={<ReloadOutlined />} onClick={fetchRates}>{t("auto.refresh")}</Button>
                        <Button type="primary" icon={<PlusOutlined />} onClick={handleCreate}>{t("auto.add_rate")}</Button>
                    </Space>}>
                <Table columns={columns} dataSource={rates} rowKey="id" loading={loading} pagination={{
        pageSize: 10
      }} />
            </Card>

            <Modal title={editingRate ? 'Edit Exchange Rate' : 'Add Exchange Rate'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingRate(null);
      form.resetFields();
    }} footer={null}>
                <Form form={form} layout="vertical" onFinish={handleSubmit}>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="from_currency" label={t("auto.from_currency")} rules={[{
              required: true,
              message: t("auto.required")
            }]}>
                                <Select placeholder={t("auto.select")} showSearch>
                                    {COMMON_CURRENCIES.map(c => <Option key={c} value={c}>{c}</Option>)}
                                </Select>
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="to_currency" label={t("auto.to_currency")} rules={[{
              required: true,
              message: t("auto.required")
            }]}>
                                <Select placeholder={t("auto.select")} showSearch>
                                    {COMMON_CURRENCIES.map(c => <Option key={c} value={c}>{c}</Option>)}
                                </Select>
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="rate" label={t("auto.exchange_rate")} rules={[{
          required: true,
          message: t("auto.required")
        }]}>
                        <InputNumber min={0} step={0.0001} style={{
            width: '100%'
          }} precision={4} />
                    </Form.Item>

                    <Form.Item name="effective_date" label={t("auto.effective_date")}>
                        <DatePicker style={{
            width: '100%'
          }} />
                    </Form.Item>

                    <Form.Item name="source" label={t("auto.source_1")}>
                        <Input placeholder={t("auto.e_g_central_bank_manual_entry")} />
                    </Form.Item>

                    <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">
                                {editingRate ? 'Update' : 'Create'}
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
};
export default ExchangeRatesManager;