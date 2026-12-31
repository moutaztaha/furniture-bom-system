import React, { useState, useEffect } from 'react';
import { Card, Typography, Button, Table, Modal, Form, Input, InputNumber, Row, Col, Tabs, Rate, Alert, message, Tag, Space, Statistic, Popconfirm, Tooltip, Spin } from 'antd';
import toastError from '../utils/toastError';
import { PlusOutlined, EditOutlined, DeleteOutlined, ShopOutlined, PhoneOutlined, MailOutlined, EnvironmentOutlined, DollarOutlined, ClockCircleOutlined, StarOutlined } from '@ant-design/icons';
import { supplierValidationRules } from '../utils/validation';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  TextArea
} = Input;
function Suppliers() {
  const {
    t
  } = useLocalization();
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tabValue, setTabValue] = useState('1');

  // Dialog states
  const [openDialog, setOpenDialog] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [supplierMaterials, setSupplierMaterials] = useState([]);

  // Form
  const [form] = Form.useForm();
  useEffect(() => {
    fetchSuppliers();
    fetchMaterials();
  }, []);
  const fetchSuppliers = async () => {
    try {
      const response = await fetch('/api/suppliers');
      if (!response.ok) throw new Error('Failed to fetch suppliers');
      const data = await response.json();
      setSuppliers(data);
    } catch (err) {
      toastError(err, 'Failed to load suppliers');
    } finally {
      setLoading(false);
    }
  };
  const fetchMaterials = async () => {
    try {
      const response = await fetch('/api/materials');
      if (!response.ok) throw new Error('Failed to fetch materials');
      const data = await response.json();
      setMaterials(data);
    } catch (err) {
      console.error('Failed to load materials:', err);
    }
  };
  const fetchSupplierMaterials = async supplierId => {
    try {
      const response = await fetch(`/api/suppliers/${supplierId}/materials`);
      if (!response.ok) throw new Error('Failed to fetch supplier materials');
      const data = await response.json();
      setSupplierMaterials(data);
    } catch (err) {
      toastError(err, 'Failed to load supplier materials');
    }
  };
  const handleSubmit = async values => {
    try {
      const url = editingSupplier ? `/api/suppliers/${editingSupplier.id}` : '/api/suppliers';
      const method = editingSupplier ? 'PUT' : 'POST';
      // Normalize and clamp fields to satisfy DB constraints
      const rawRating = typeof values.rating === 'number' ? values.rating : Number(values.rating);
      const rating = Number.isFinite(rawRating) ? Math.max(1, Math.min(5, rawRating)) : 5;
      const rawLead = typeof values.lead_time_days === 'number' ? values.lead_time_days : Number(values.lead_time_days);
      const lead_time_days = Number.isFinite(rawLead) ? Math.max(1, Math.round(rawLead)) : 7;
      const payload = {
        ...values,
        rating,
        lead_time_days
      };
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to save supplier');
      }
      message.success(editingSupplier ? 'Supplier updated successfully' : 'Supplier created successfully');
      setOpenDialog(false);
      resetForm();
      fetchSuppliers();
    } catch (err) {
      toastError(err);
    }
  };
  const handleEdit = supplier => {
    setEditingSupplier(supplier);
    form.setFieldsValue({
      name: supplier.name || '',
      contact_person: supplier.contact_person || '',
      email: supplier.email || '',
      phone: supplier.phone || '',
      address: supplier.address || '',
      payment_terms: supplier.payment_terms || '',
      lead_time_days: (() => {
        const v = Number(supplier.lead_time_days);
        return Number.isFinite(v) ? Math.max(1, Math.round(v)) : 7;
      })(),
      rating: supplier.rating ?? 5,
      notes: supplier.notes || '',
      is_active: supplier.is_active !== 0
    });
    setOpenDialog(true);
  };
  const handleDelete = async supplier => {
    try {
      const response = await fetch(`/api/suppliers/${supplier.id}`, {
        method: 'DELETE'
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to delete supplier');
      }
      message.success('Supplier deleted successfully');
      fetchSuppliers();
    } catch (err) {
      toastError(err);
    }
  };
  const handleViewDetails = supplier => {
    setSelectedSupplier(supplier);
    fetchSupplierMaterials(supplier.id);
    setTabValue('2');
  };
  const resetForm = () => {
    form.resetFields();
    setEditingSupplier(null);
  };
  const supplierColumns = [{
    title: t('common.name'),
    dataIndex: 'name',
    key: 'name',
    render: text => <Text strong>{text}</Text>
  }, {
    title: t('suppliers.contactPerson'),
    dataIndex: 'contact_person',
    key: 'contact_person',
    render: text => text || '-'
  }, {
    title: t('common.email'),
    dataIndex: 'email',
    key: 'email',
    render: text => text || '-'
  }, {
    title: t('common.phone'),
    dataIndex: 'phone',
    key: 'phone',
    render: text => text || '-'
  }, {
    title: t('nav.materials'),
    dataIndex: 'material_count',
    key: 'material_count',
    render: count => <Tag color="blue">{count || 0}</Tag>
  }, {
    title: t('suppliers.rating'),
    dataIndex: 'rating',
    key: 'rating',
    render: rating => <Rate disabled value={rating || 0} />
  }, {
    title: t('suppliers.leadTime'),
    dataIndex: 'lead_time_days',
    key: 'lead_time_days',
    render: days => days ? `${days} days` : '-'
  }, {
    title: t('common.status'),
    dataIndex: 'is_active',
    key: 'is_active',
    render: isActive => <Tag color={isActive ? 'success' : 'default'}>
                    {isActive ? 'Active' : 'Inactive'}
                </Tag>
  }, {
    title: t('common.actions'),
    key: 'actions',
    render: (_, record) => <Space>
                    <Tooltip title={t('common.view')}>
                        <Button type="text" icon={<ShopOutlined />} onClick={() => handleViewDetails(record)} />
                    </Tooltip>
                    <Tooltip title={t('common.edit')}>
                        <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
                    </Tooltip>
                    <Popconfirm title={t('suppliers.deleteConfirm')} description={t('messages.unsavedChanges')} onConfirm={() => handleDelete(record)} okText={t('common.yes')} cancelText={t('common.no')}>
                        <Tooltip title={t('common.delete')}>
                            <Button type="text" icon={<DeleteOutlined />} danger />
                        </Tooltip>
                    </Popconfirm>
                </Space>
  }];
  const materialColumns = [{
    title: t('common.material'),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t('common.category'),
    dataIndex: 'category',
    key: 'category'
  }, {
    title: t('common.price'),
    dataIndex: 'price',
    key: 'price',
    render: price => price ? `$${price.toFixed(2)}` : 'N/A'
  }, {
    title: t('suppliers.leadTime'),
    dataIndex: 'supplier_lead_time',
    key: 'supplier_lead_time',
    render: time => time ? `${time} days` : 'N/A'
  }, {
    title: t('suppliers.minOrder'),
    dataIndex: 'minimum_order_quantity',
    key: 'minimum_order_quantity',
    render: qty => qty || 'N/A'
  }, {
    title: t('suppliers.preferred'),
    dataIndex: 'is_preferred',
    key: 'is_preferred',
    render: isPreferred => <Tag color={isPreferred ? 'success' : 'default'}>
                    {isPreferred ? 'Yes' : 'No'}
                </Tag>
  }];
  if (loading) {
    return <div style={{
      textAlign: 'center',
      padding: '50px'
    }}>
                <Spin size="large" />
                <div style={{
        marginTop: 16
      }}>{t('messages.loading')}</div>
            </div>;
  }
  const tabItems = [{
    key: '1',
    label: t("auto.suppliers_list"),
    children: <div>
                    <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '24px'
      }}>
                        <Title level={2}>{t("auto.supplier_management")}</Title>
                        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpenDialog(true)}>{t("auto.add_supplier")}</Button>
                    </div>

                    <Row gutter={[16, 16]} style={{
        marginBottom: '24px'
      }}>
                        <Col xs={24} sm={12} md={6}>
                            <Card>
                                <div style={{
              display: 'flex',
              alignItems: 'center'
            }}>
                                    <ShopOutlined style={{
                fontSize: '24px',
                color: '#1890ff',
                marginRight: '8px'
              }} />
                                    <div>
                                        <Statistic title={t("auto.total_suppliers")} value={suppliers.length} />
                                    </div>
                                </div>
                            </Card>
                        </Col>
                        <Col xs={24} sm={12} md={6}>
                            <Card>
                                <div style={{
              display: 'flex',
              alignItems: 'center'
            }}>
                                    <StarOutlined style={{
                fontSize: '24px',
                color: '#faad14',
                marginRight: '8px'
              }} />
                                    <div>
                                        <Statistic title={t("auto.high_rated_4_stars")} value={suppliers.filter(s => s.rating >= 4).length} />
                                    </div>
                                </div>
                            </Card>
                        </Col>
                        <Col xs={24} sm={12} md={6}>
                            <Card>
                                <div style={{
              display: 'flex',
              alignItems: 'center'
            }}>
                                    <DollarOutlined style={{
                fontSize: '24px',
                color: '#52c41a',
                marginRight: '8px'
              }} />
                                    <div>
                                        <Statistic title={t("auto.total_materials")} value={suppliers.reduce((sum, s) => sum + (s.material_count || 0), 0)} />
                                    </div>
                                </div>
                            </Card>
                        </Col>
                        <Col xs={24} sm={12} md={6}>
                            <Card>
                                <div style={{
              display: 'flex',
              alignItems: 'center'
            }}>
                                    <ClockCircleOutlined style={{
                fontSize: '24px',
                color: '#722ed1',
                marginRight: '8px'
              }} />
                                    <div>
                                        <Statistic title={t("auto.avg_lead_time_days")} value={suppliers.length > 0 ? Math.round(suppliers.reduce((sum, s) => sum + (s.lead_time_days || 0), 0) / suppliers.length) : 0} />
                                    </div>
                                </div>
                            </Card>
                        </Col>
                    </Row>

                    <Table columns={supplierColumns} dataSource={suppliers} rowKey="id" pagination={{
        pageSize: 10
      }} onRow={record => ({
        onClick: () => setSelectedSupplier(record),
        onDoubleClick: () => handleViewDetails(record)
      })} />
                </div>
  }, {
    key: '2',
    label: t("auto.supplier_details"),
    disabled: false,
    children: selectedSupplier ? <div>
                        <Title level={3} style={{
        marginBottom: '24px'
      }}>
                            {selectedSupplier.name}{t("auto._details")}</Title>

                        <Row gutter={[16, 16]} style={{
        marginBottom: '24px'
      }}>
                            <Col xs={24} md={12}>
                                <Card title={t("auto.contact_information")}>
                                    <Space orientation="vertical" style={{
              width: '100%'
            }}>
                                        <div style={{
                display: 'flex',
                alignItems: 'center'
              }}>
                                            <ShopOutlined style={{
                  marginRight: '8px'
                }} />
                                            <Text>{selectedSupplier.contact_person || 'Not specified'}</Text>
                                        </div>
                                        <div style={{
                display: 'flex',
                alignItems: 'center'
              }}>
                                            <MailOutlined style={{
                  marginRight: '8px'
                }} />
                                            <Text>{selectedSupplier.email || 'Not specified'}</Text>
                                        </div>
                                        <div style={{
                display: 'flex',
                alignItems: 'center'
              }}>
                                            <PhoneOutlined style={{
                  marginRight: '8px'
                }} />
                                            <Text>{selectedSupplier.phone || 'Not specified'}</Text>
                                        </div>
                                        <div style={{
                display: 'flex',
                alignItems: 'center'
              }}>
                                            <EnvironmentOutlined style={{
                  marginRight: '8px'
                }} />
                                            <Text>{selectedSupplier.address || 'Not specified'}</Text>
                                        </div>
                                    </Space>
                                </Card>
                            </Col>

                            <Col xs={24} md={12}>
                                <Card title={t("auto.business_details")}>
                                    <Space orientation="vertical" style={{
              width: '100%'
            }}>
                                        <div>
                                            <Text type="secondary">{t("auto.payment_terms")}</Text>
                                            <Text>{selectedSupplier.payment_terms || 'Not specified'}</Text>
                                        </div>
                                        <div>
                                            <Text type="secondary">{t("auto.lead_time")}</Text>
                                            <Text>{selectedSupplier.lead_time_days ? `${selectedSupplier.lead_time_days} days` : 'Not specified'}</Text>
                                        </div>
                                        <div style={{
                display: 'flex',
                alignItems: 'center'
              }}>
                                            <Text type="secondary" style={{
                  marginRight: '8px'
                }}>{t("auto.rating")}</Text>
                                            <Rate disabled value={selectedSupplier.rating || 0} />
                                        </div>
                                        {selectedSupplier.notes && <div>
                                                <Text type="secondary">{t("auto.notes_1")}</Text>
                                                <Text>{selectedSupplier.notes}</Text>
                                            </div>}
                                    </Space>
                                </Card>
                            </Col>
                        </Row>

                        <Card title={`Supplied Materials (${supplierMaterials.length})`}>
                            <Table columns={materialColumns} dataSource={supplierMaterials} rowKey="id" pagination={{
          pageSize: 10
        }} />
                        </Card>
                    </div> : <div style={{
      padding: '24px'
    }}>
                        <Title level={4} style={{
        marginBottom: 8
      }}>{t("auto.no_supplier_selected")}</Title>
                        <Text type="secondary">{t("auto.select_a_supplier_from_the_lis")}</Text>
                    </div>
  }];
  return <div style={{
    padding: '24px'
  }}>
            <Tabs activeKey={tabValue} onChange={setTabValue} items={tabItems} />

            {/* Add/Edit Supplier Modal */}
            <Modal title={editingSupplier ? 'Edit Supplier' : 'Add New Supplier'} open={openDialog} onCancel={() => {
      setOpenDialog(false);
      resetForm();
    }} footer={null} width={800}>
                <Form form={form} layout="vertical" onFinish={handleSubmit} initialValues={{
        is_active: true,
        rating: 5,
        lead_time_days: 7
      }}>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="name" label={t("auto.supplier_name")} rules={[{
              required: true,
              message: t("auto.supplier_name_is_required")
            }, {
              min: 2,
              max: 100,
              message: t("auto.name_must_be_2_100_characters")
            }]}>
                                <Input />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="contact_person" label={t("auto.contact_person")}>
                                <Input />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="email" label={t("auto.email")} rules={[{
              type: 'email',
              message: t("auto.please_enter_a_valid_email")
            }]}>
                                <Input />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="phone" label={t("auto.phone")}>
                                <Input />
                            </Form.Item>
                        </Col>
                        <Col span={24}>
                            <Form.Item name="address" label={t("auto.address")}>
                                <TextArea rows={2} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="payment_terms" label={t("auto.payment_terms_1")}>
                                <Input placeholder={t("auto.e_g_net_30_cod")} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="lead_time_days" label={t("auto.lead_time_days_1")} rules={[{
              type: 'number',
              min: 1,
              message: t("auto.lead_time_must_be_positive")
            }]}>
                                <InputNumber min={1} step={1} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="rating" label={t("auto.rating_1")}>
                                <Rate />
                            </Form.Item>
                        </Col>
                        <Col span={24}>
                            <Form.Item name="notes" label={t("auto.notes")}>
                                <TextArea rows={3} />
                            </Form.Item>
                        </Col>
                    </Row>

                    <div style={{
          textAlign: 'right',
          marginTop: '16px'
        }}>
                        <Space>
                            <Button onClick={() => {
              setOpenDialog(false);
              resetForm();
            }}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">
                                {editingSupplier ? 'Update' : 'Create'}
                            </Button>
                        </Space>
                    </div>
                </Form>
            </Modal>
        </div>;
}
export default Suppliers;