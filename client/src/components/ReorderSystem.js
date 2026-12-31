import React, { useState, useEffect } from 'react';
import { Card, Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, Popconfirm, message, Row, Col, Statistic, Switch, Alert, Tabs, Checkbox, Divider, Spin } from 'antd';
import { ShoppingCartOutlined, ReloadOutlined, PlusOutlined, EditOutlined, DeleteOutlined, SendOutlined, CheckOutlined, WarningOutlined, ShopOutlined, ClockCircleOutlined, DollarOutlined } from '@ant-design/icons';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
function ReorderSystem() {
  const {
    t
  } = useLocalization();
  const [reorderRules, setReorderRules] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  // Dialog states
  const [openRuleModal, setOpenRuleModal] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [form] = Form.useForm();

  // Fast lookup maps to avoid O(N*M) scans during render
  const materialById = React.useMemo(() => {
    const map = new Map();
    if (Array.isArray(materials)) {
      materials.forEach(m => map.set(m.id, m));
    }
    return map;
  }, [materials]);
  const supplierById = React.useMemo(() => {
    const map = new Map();
    if (Array.isArray(suppliers)) {
      suppliers.forEach(s => map.set(s.id, s));
    }
    return map;
  }, [suppliers]);
  useEffect(() => {
    fetchData();
  }, []);
  const fetchData = async () => {
    const controller = new AbortController();
    try {
      // Fetch essential data first and render immediately
      const [rulesRes, suppliersRes, materialsRes] = await Promise.all([fetch('/api/reorder/reorder-rules?limit=50&includePendingPO=false', {
        signal: controller.signal
      }), fetch('/api/suppliers', {
        signal: controller.signal
      }), fetch('/api/materials', {
        signal: controller.signal
      })]);
      if (!rulesRes.ok || !suppliersRes.ok || !materialsRes.ok) {
        throw new Error('Failed to fetch core data');
      }
      const [rules, suppliersData, materialsData] = await Promise.all([rulesRes.json(), suppliersRes.json(), materialsRes.json()]);
      setReorderRules(Array.isArray(rules) ? rules : []);
      setSuppliers(Array.isArray(suppliersData) ? suppliersData : suppliersData?.data || []);
      setMaterials(Array.isArray(materialsData) ? materialsData : materialsData?.data || []);
      setLoading(false); // Unblock UI as soon as core data is ready

      // Fetch purchase orders without blocking initial render
      fetch('/api/reports/purchase-orders?status=PENDING&limit=10').then(poRes => {
        if (!poRes.ok) throw new Error('Failed to fetch purchase orders');
        return poRes.json();
      }).then(pos => {
        // Server already filters; keep fallback safety
        const pending = Array.isArray(pos) ? pos.filter(p => p.status === 'PENDING') : [];
        setPurchaseOrders(pending);
      }).catch(() => {/* ignore PO errors for initial load */});
    } catch (err) {
      setLoading(false);
      message.error('Failed to load data: ' + err.message);
    }
  };
  const handleRuleSubmit = async values => {
    try {
      const url = editingRule ? `/api/reorder/reorder-rules/${editingRule.id}` : '/api/reorder/reorder-rules';
      const method = editingRule ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to save reorder rule');
      }
      message.success(`Reorder rule ${editingRule ? 'updated' : 'created'} successfully`);
      setOpenRuleModal(false);
      form.resetFields();
      setEditingRule(null);
      fetchData();
    } catch (err) {
      message.error(err.message);
    }
  };
  const handleDeleteRule = async ruleId => {
    try {
      const response = await fetch(`/api/reorder/reorder-rules/${ruleId}`, {
        method: 'DELETE'
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to delete reorder rule');
      }
      message.success('Reorder rule deleted successfully');
      fetchData();
    } catch (err) {
      message.error(err.message);
    }
  };
  const handleGeneratePO = async ruleId => {
    try {
      const response = await fetch(`/api/reorder/generate-po/${ruleId}`, {
        method: 'POST'
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to generate purchase order');
      }
      const result = await response.json();
      message.success(`Purchase order #${result.po_number} generated successfully`);
      fetchData();
    } catch (err) {
      message.error(err.message);
    }
  };
  const handleBulkReorder = async () => {
    try {
      const response = await fetch('/api/reorder/bulk-reorder', {
        method: 'POST'
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to process bulk reorder');
      }
      const result = await response.json();
      message.success(`Generated ${result.generated_pos} purchase orders for ${result.processed_rules} reorder rules`);
      fetchData();
    } catch (err) {
      message.error(err.message);
    }
  };
  const handleEditRule = rule => {
    setEditingRule(rule);
    form.setFieldsValue({
      material_id: rule.material_id,
      supplier_id: rule.supplier_id,
      reorder_point: rule.reorder_point,
      reorder_quantity: rule.reorder_quantity,
      auto_reorder: rule.auto_reorder,
      lead_time_days: rule.lead_time_days || '',
      notes: rule.notes || ''
    });
    setOpenRuleModal(true);
  };

  // Fast name lookups using memoized maps
  const getMaterialName = materialId => {
    const material = materialById.get(materialId);
    return material ? material.name : 'Unknown Material';
  };
  const getSupplierName = supplierId => {
    const supplier = supplierById.get(supplierId);
    return supplier ? supplier.name : 'Unknown Supplier';
  };
  const columns = [{
    title: t('common.material'),
    dataIndex: 'material_id',
    key: 'material',
    render: materialId => <Text strong>{getMaterialName(materialId)}</Text>
  }, {
    title: t('suppliers.title'),
    dataIndex: 'supplier_id',
    key: 'supplier',
    render: supplierId => getSupplierName(supplierId)
  }, {
    title: t('reorder.reorderPoint'),
    dataIndex: 'reorder_point',
    key: 'reorder_point'
  }, {
    title: t('reorder.reorderQuantity'),
    dataIndex: 'reorder_quantity',
    key: 'reorder_quantity'
  }, {
    title: t('inventory.currentStock'),
    dataIndex: 'current_stock',
    key: 'current_stock',
    render: (stock, record) => <Text type={stock <= record.reorder_point ? 'danger' : 'default'}>
                    {stock || 0}
                </Text>
  }, {
    title: t("auto.auto_reorder"),
    dataIndex: 'auto_reorder',
    key: 'auto_reorder',
    render: autoReorder => <Tag color={autoReorder ? 'success' : 'default'}>
                    {autoReorder ? 'Enabled' : 'Disabled'}
                </Tag>
  }, {
    title: t("auto.lead_time"),
    dataIndex: 'lead_time_days',
    key: 'lead_time',
    render: days => days ? `${days} days` : 'N/A'
  }, {
    title: t("auto.status"),
    key: 'status',
    render: (_, record) => {
      return <Space>
                    {record.needs_reorder && <Tag color="warning" icon={<WarningOutlined />}>{t("auto.needs_reorder")}</Tag>}
                    {record.pending_po && <Tag color="processing" icon={<ShoppingCartOutlined />}>{t("auto.po_pending")}</Tag>}
                </Space>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
                    <Button type="text" icon={<EditOutlined />} onClick={() => handleEditRule(record)} title={t("auto.edit_rule")} />
                    <Popconfirm title={t("auto.are_you_sure_you_want_to_delet_3")} onConfirm={() => handleDeleteRule(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
                        <Button type="text" danger icon={<DeleteOutlined />} title={t("auto.delete_rule")} />
                    </Popconfirm>
                    {record.needs_reorder && !record.pending_po && <Button type="text" icon={<ShoppingCartOutlined />} onClick={() => handleGeneratePO(record.id)} title={t("auto.generate_purchase_order")} />}
                </Space>;
    }
  }];
  const poColumns = [{
    title: t("auto.po_number"),
    dataIndex: 'po_number',
    key: 'po_number',
    render: text => <Text strong>{text}</Text>
  }, {
    title: t("auto.supplier"),
    dataIndex: 'supplier_id',
    key: 'supplier',
    render: supplierId => getSupplierName(supplierId)
  }, {
    title: t("auto.items"),
    dataIndex: 'item_count',
    key: 'items',
    render: count => `${count} items`
  }, {
    title: t("auto.total_amount"),
    dataIndex: 'total_amount',
    key: 'total_amount',
    render: amount => `$${amount?.toFixed(2) || '0.00'}`
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: status => <Tag color={status === 'PENDING' ? 'warning' : 'default'}>
                    {status}
                </Tag>
  }, {
    title: t("auto.created_date"),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleDateString()
  }];
  if (loading) {
    return <div style={{
      textAlign: 'center',
      padding: '50px'
    }}>
                <Spin size="large" />
                <div style={{
        marginTop: 16
      }}>{t("auto.loading_reorder_system")}</div>
            </div>;
  }
  return <div style={{
    padding: '24px'
  }}>
            <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '24px'
    }}>
                <Title level={2}>{t('reorder.title')}</Title>
                <Space>
                    <Button icon={<ReloadOutlined />} onClick={handleBulkReorder}>{t("auto.process_all_reorders")}</Button>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpenRuleModal(true)}>{t("auto.add_reorder_rule")}</Button>
                </Space>
            </div>

            <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
                <Col xs={24} sm={12} md={6}>
                    <Card>
                        <Statistic title={t("auto.reorder_rules")} value={reorderRules.length} prefix={<ReloadOutlined />} />
                    </Card>
                </Col>
                <Col xs={24} sm={12} md={6}>
                    <Card>
                        <Statistic title={t("auto.auto_reorder_enabled")} value={reorderRules.filter(r => r.auto_reorder).length} prefix={<CheckOutlined />} />
                    </Card>
                </Col>
                <Col xs={24} sm={12} md={6}>
                    <Card>
                        <Statistic title={t("auto.pending_pos")} value={purchaseOrders.length} prefix={<ShoppingCartOutlined />} />
                    </Card>
                </Col>
                <Col xs={24} sm={12} md={6}>
                    <Card>
                        <Statistic title={t("auto.need_reorder")} value={reorderRules.filter(r => r.needs_reorder).length} prefix={<WarningOutlined />} />
                    </Card>
                </Col>
            </Row>

            <Card title={t("auto.reorder_rules")} style={{
      marginBottom: '24px'
    }}>
                <Table columns={columns} dataSource={reorderRules} rowKey="id" pagination={{
        pageSize: 10
      }} />
            </Card>

            {purchaseOrders.length > 0 && <Card title={t("auto.recent_purchase_orders")}>
                    <Table columns={poColumns} dataSource={purchaseOrders.slice(0, 10)} rowKey="id" pagination={false} />
                </Card>}

            <Modal title={editingRule ? 'Edit Reorder Rule' : 'Add Reorder Rule'} open={openRuleModal} onCancel={() => {
      setOpenRuleModal(false);
      form.resetFields();
      setEditingRule(null);
    }} footer={null} width={600}>
                <Form form={form} layout="vertical" onFinish={handleRuleSubmit}>
                    <Form.Item name="material_id" label={t("auto.material")} rules={[{
          required: true,
          message: t("auto.please_select_a_material")
        }]}>
                        <Select placeholder={t("auto.select_material")}>
                            {Array.isArray(materials) && materials.map(material => <Option key={material.id} value={material.id}>
                                    {material.name} ({material.unit})
                                </Option>)}
                        </Select>
                    </Form.Item>

                    <Form.Item name="supplier_id" label={t("auto.supplier")} rules={[{
          required: true,
          message: t("auto.please_select_a_supplier")
        }]}>
                        <Select placeholder={t("auto.select_supplier")}>
                            {Array.isArray(suppliers) && suppliers.map(supplier => <Option key={supplier.id} value={supplier.id}>
                                    {supplier.name}
                                </Option>)}
                        </Select>
                    </Form.Item>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="reorder_point" label={t("auto.reorder_point")} rules={[{
              required: true,
              message: t("auto.please_enter_reorder_point")
            }, {
              type: 'number',
              min: 1,
              message: t("auto.must_be_greater_than_0")
            }]}>
                                <InputNumber style={{
                width: '100%'
              }} placeholder={t("auto.enter_reorder_point")} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="reorder_quantity" label={t("auto.reorder_quantity")} rules={[{
              required: true,
              message: t("auto.please_enter_reorder_quantity")
            }, {
              type: 'number',
              min: 1,
              message: t("auto.must_be_greater_than_0")
            }]}>
                                <InputNumber style={{
                width: '100%'
              }} placeholder={t("auto.enter_reorder_quantity")} />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="lead_time_days" label={t("auto.lead_time_days")}>
                                <InputNumber style={{
                width: '100%'
              }} placeholder={t("auto.enter_lead_time")} min={0} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="auto_reorder" label={t("auto.auto_reorder")} valuePropName="checked">
                                <Switch />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="notes" label={t("auto.notes")}>
                        <Input.TextArea rows={3} placeholder={t("auto.enter_notes_optional")} />
                    </Form.Item>

                    <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => {
              setOpenRuleModal(false);
              form.resetFields();
              setEditingRule(null);
            }}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">
                                {editingRule ? 'Update Rule' : 'Create Rule'}
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
}
export default ReorderSystem;