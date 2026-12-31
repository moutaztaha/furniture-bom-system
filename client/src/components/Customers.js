import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, message, Popconfirm, Card, Row, Col, Statistic, Tooltip, Drawer, Timeline } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined, UserOutlined, PhoneOutlined, MailOutlined, ShoppingCartOutlined, ReloadOutlined, EyeOutlined } from '@ant-design/icons';
import { customersAPI } from '../services/api';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const {
  TextArea
} = Input;
const Customers = () => {
  const {
    t
  } = useLocalization();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [form] = Form.useForm();
  // Order history drawer
  const [ordersDrawer, setOrdersDrawer] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (searchText) params.search = searchText;
      const data = await customersAPI.getAll(params);
      setCustomers(Array.isArray(data) ? data : []);
    } catch (err) {
      message.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  }, [searchText]);
  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);
  const handleCreate = () => {
    setEditingCustomer(null);
    form.resetFields();
    form.setFieldsValue({
      payment_terms: 'Net 30',
      currency: 'EGP',
      credit_limit: 0
    });
    setModalVisible(true);
  };
  const handleEdit = record => {
    setEditingCustomer(record);
    form.setFieldsValue(record);
    setModalVisible(true);
  };
  const handleDelete = async id => {
    try {
      await customersAPI.delete(id);
      message.success('Customer deactivated');
      fetchCustomers();
    } catch (err) {
      message.error('Failed to delete customer');
    }
  };
  const handleSubmit = async values => {
    try {
      if (editingCustomer) {
        await customersAPI.update(editingCustomer.id, values);
        message.success('Customer updated');
      } else {
        await customersAPI.create(values);
        message.success('Customer created');
      }
      setModalVisible(false);
      fetchCustomers();
    } catch (err) {
      message.error(editingCustomer ? 'Failed to update customer' : 'Failed to create customer');
    }
  };
  const handleViewOrders = async record => {
    setSelectedCustomer(record);
    setOrdersDrawer(true);
    setOrdersLoading(true);
    try {
      const data = await customersAPI.getOrders(record.id);
      setCustomerOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      message.error('Failed to load order history');
      setCustomerOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  };
  const columns = [{
    title: t('common.name'),
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
    render: text => <Text strong>{text}</Text>
  }, {
    title: t('customers.contactPerson'),
    dataIndex: 'contact_person',
    key: 'contact_person'
  }, {
    title: t('common.email'),
    dataIndex: 'email',
    key: 'email',
    render: email => email ? <a href={`mailto:${email}`}>{email}</a> : '-'
  }, {
    title: t('common.phone'),
    dataIndex: 'phone',
    key: 'phone'
  }, {
    title: t('customers.paymentTerms'),
    dataIndex: 'payment_terms',
    key: 'payment_terms',
    render: terms => <Tag color="blue">{terms || 'Net 30'}</Tag>
  }, {
    title: t('customers.creditLimit'),
    dataIndex: 'credit_limit',
    key: 'credit_limit',
    sorter: (a, b) => (a.credit_limit || 0) - (b.credit_limit || 0),
    render: (val, record) => `${record.currency || 'EGP'} ${Number(val || 0).toLocaleString()}`
  }, {
    title: t('common.status'),
    dataIndex: 'is_active',
    key: 'is_active',
    render: val => <Tag color={val === 0 ? 'red' : 'green'}>
      {val === 0 ? t('common.inactive') : t('common.active')}
    </Tag>
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 160,
    render: (_, record) => <Space size="small">
      <Tooltip title={t('customers.viewOrders')}>
        <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => handleViewOrders(record)} />
      </Tooltip>
      <Tooltip title={t('common.edit')}>
        <Button type="text" size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
      </Tooltip>
      <Popconfirm title={t('customers.deleteConfirm')} onConfirm={() => handleDelete(record.id)} okText={t('common.yes')} cancelText={t('common.no')}>
        <Tooltip title={t('common.delete')}>
          <Button type="text" size="small" danger icon={<DeleteOutlined />} />
        </Tooltip>
      </Popconfirm>
    </Space>
  }];
  const activeCount = customers.filter(c => c.is_active !== 0).length;
  return <div>
    <Row gutter={[16, 16]} style={{
      marginBottom: 16
    }}>
      <Col xs={24} sm={8}>
        <Card size="small">
          <Statistic title={t('customers.totalCustomers')} value={customers.length} prefix={<UserOutlined />} />
        </Card>
      </Col>
      <Col xs={24} sm={8}>
        <Card size="small">
          <Statistic title={t('customers.activeCustomers')} value={activeCount} styles={{
            content: {
              color: '#52c41a'
            }
          }} />
        </Card>
      </Col>
      <Col xs={24} sm={8}>
        <Card size="small">
          <Statistic title={t('customers.inactiveCustomers')} value={customers.length - activeCount} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} />
        </Card>
      </Col>
    </Row>

    <Card>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        marginBottom: 16,
        flexWrap: 'wrap',
        gap: 8
      }}>
        <Space wrap>
          <Input prefix={<SearchOutlined />} placeholder={t('customers.searchPlaceholder')} value={searchText} onChange={e => setSearchText(e.target.value)} onPressEnter={fetchCustomers} allowClear style={{
            width: 280
          }} />
          <Button icon={<ReloadOutlined />} onClick={fetchCustomers}>{t('common.refresh')}</Button>
        </Space>
        <Button type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
          {t('customers.addCustomer')}
        </Button>
      </div>

      <Table columns={columns} dataSource={customers} loading={loading} rowKey="id" pagination={{
        pageSize: 10,
        showSizeChanger: true,
        showTotal: t => `${t} customers`
      }} scroll={{
        x: 900
      }} size="middle" />
    </Card>

    {/* Add/Edit Customer Modal */}
    <Modal title={editingCustomer ? t('customers.editCustomer') : t('customers.addCustomer')} open={modalVisible} onCancel={() => setModalVisible(false)} onOk={() => form.submit()} width={640} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={handleSubmit}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="name" label={t('common.name')} rules={[{
              required: true,
              message: t("auto.name_is_required")
            }]}>
              <Input prefix={<UserOutlined />} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="contact_person" label={t('customers.contactPerson')}>
              <Input />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="email" label={t('common.email')}>
              <Input prefix={<MailOutlined />} type="email" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="phone" label={t('common.phone')}>
              <Input prefix={<PhoneOutlined />} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="address" label={t('customers.address')}>
          <TextArea rows={2} />
        </Form.Item>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="tax_id" label={t('customers.taxId')}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="payment_terms" label={t('customers.paymentTerms')}>
              <Select>
                <Option value="Net 15">{t("auto.net_15")}</Option>
                <Option value="Net 30">{t("auto.net_30")}</Option>
                <Option value="Net 45">{t("auto.net_45")}</Option>
                <Option value="Net 60">{t("auto.net_60")}</Option>
                <Option value="COD">{t("auto.cod")}</Option>
                <Option value="Prepaid">{t("auto.prepaid")}</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="currency" label={t('customers.currency')}>
              <Select>
                <Option value="EGP">{t("auto.egp_l_e")}</Option>
                <Option value="USD">{t("auto.usd")}</Option>
                <Option value="EUR">{t("auto.eur")}</Option>
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="credit_limit" label={t('customers.creditLimit')}>
              <InputNumber min={0} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="notes" label={t('common.notes')}>
          <TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>

    {/* Order History Drawer */}
    <Drawer title={`${t('customers.orderHistory')} — ${selectedCustomer?.name || ''}`} open={ordersDrawer} onClose={() => setOrdersDrawer(false)}>
      {ordersLoading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>{t("auto.loading")}</div>
      ) : customerOrders.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
          <ShoppingCartOutlined style={{ fontSize: 48, marginBottom: 8 }} />
          <div>{t('customers.noOrders')}</div>
        </div>
      ) : (
        <Timeline items={customerOrders.map(order => ({
          color: order.status === 'completed' ? 'green' : order.status === 'cancelled' ? 'red' : 'blue',
          children: (
            <div key={order.id}>
              <Text strong>{t("auto.order")}{order.id}</Text>
              <br />
              <Text type="secondary">{order.order_date?.slice(0, 10) || 'N/A'}</Text>
              <br />
              <Tag color={order.status === 'completed' ? 'green' : order.status === 'cancelled' ? 'red' : 'blue'}>
                {order.status || 'pending'}
              </Tag>
            </div>
          )
        }))} />
      )}
    </Drawer>
  </div>;
};
export default Customers;