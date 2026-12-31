import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, message, Popconfirm, Card, Row, Col, Statistic, Tag, Tooltip, Drawer, Divider } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, CalculatorOutlined, ShoppingCartOutlined, FileTextOutlined } from '@ant-design/icons';
import { ordersAPI, bomsAPI } from '../services/api';
import toastError from '../utils/toastError';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  TextArea
} = Input;
const {
  Option
} = Select;
const Orders = () => {
  const {
    t
  } = useLocalization();
  const [orders, setOrders] = useState([]);
  const [boms, setBoms] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [itemModalVisible, setItemModalVisible] = useState(false);
  const [detailDrawerVisible, setDetailDrawerVisible] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderItems, setOrderItems] = useState([]);
  const [materialRequirements, setMaterialRequirements] = useState([]);
  const [editingItem, setEditingItem] = useState(null);
  const [orderCost, setOrderCost] = useState(0);
  const [form] = Form.useForm();
  const [itemForm] = Form.useForm();

  // Helper: surface server-provided error details in UI toast
  const showApiError = (e, fallback = 'Operation failed') => {
    toastError(e, fallback);
  };

  // Load orders and BOMs data
  const loadData = async () => {
    try {
      setLoading(true);
      const [ordersResponse, bomsResponse, bundlesResponse] = await Promise.all([ordersAPI.getAll(), bomsAPI.getAll(), fetch('/api/bundles')]);
      const ordersData = ordersResponse?.data?.data || ordersResponse?.data || [];
      setOrders(Array.isArray(ordersData) ? ordersData : []);
      const bomsData = bomsResponse?.data?.data || bomsResponse?.data || [];
      setBoms(Array.isArray(bomsData) ? bomsData : []);
      if (bundlesResponse.ok) {
        const bundlesJson = await bundlesResponse.json();
        const bundlesData = Array.isArray(bundlesJson) ? bundlesJson : bundlesJson?.data || [];
        setBundles(Array.isArray(bundlesData) ? bundlesData : []);
      } else {
        setBundles([]);
      }
    } catch (error) {
      console.error('Error loading data:', error);
      message.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadData();
  }, []);

  // Handle create/update order
  const handleSubmit = async values => {
    try {
      if (editingOrder) {
        await ordersAPI.update(editingOrder.id, values);
        message.success('Order updated successfully');
      } else {
        await ordersAPI.create(values);
        message.success('Order created successfully');
      }
      setModalVisible(false);
      setEditingOrder(null);
      form.resetFields();
      loadData();
    } catch (error) {
      showApiError(error, 'Failed to save order');
    }
  };

  // Handle delete order
  const handleDelete = async id => {
    try {
      await ordersAPI.delete(id);
      message.success('Order deleted successfully');
      loadData();
    } catch (error) {
      showApiError(error, 'Failed to delete order');
    }
  };

  // Handle edit order
  const handleEdit = order => {
    setEditingOrder(order);
    form.setFieldsValue({
      customer_name: order.customer_name,
      order_date: order.order_date,
      notes: order.notes,
      status: order.status || 'pending'
    });
    setModalVisible(true);
  };

  // Handle view order details
  const handleViewDetails = async order => {
    try {
      setSelectedOrder(order);
      const [itemsResponse, costResponse, requirementsResponse] = await Promise.all([ordersAPI.getItems(order.id), ordersAPI.calculateCost(order.id), ordersAPI.getMaterialRequirements(order.id)]);
      setOrderItems(itemsResponse.data);
      setOrderCost(costResponse.data.total_cost);
      setMaterialRequirements(requirementsResponse.data.materials || []);
      setDetailDrawerVisible(true);
    } catch (error) {
      showApiError(error, 'Failed to load order details');
    }
  };

  // Handle add/edit order item
  const handleItemSubmit = async values => {
    try {
      const itemData = {
        ...values,
        item_type: values.item_type || 'bom'
      };
      if (editingItem) {
        await ordersAPI.updateItem(selectedOrder.id, editingItem.id, itemData);
        message.success('Item updated successfully');
      } else {
        await ordersAPI.addItem(selectedOrder.id, itemData);
        message.success('Item added successfully');
      }
      setItemModalVisible(false);
      setEditingItem(null);
      itemForm.resetFields();

      // Reload order items, cost, and requirements
      const [itemsResponse, costResponse, requirementsResponse] = await Promise.all([ordersAPI.getItems(selectedOrder.id), ordersAPI.calculateCost(selectedOrder.id), ordersAPI.getMaterialRequirements(selectedOrder.id)]);
      setOrderItems(itemsResponse.data);
      setOrderCost(costResponse.data.total_cost);
      setMaterialRequirements(requirementsResponse.data.materials || []);
    } catch (error) {
      showApiError(error, 'Failed to save item');
    }
  };

  // Handle delete order item
  const handleDeleteItem = async itemId => {
    try {
      await ordersAPI.deleteItem(selectedOrder.id, itemId);
      message.success('Item deleted successfully');

      // Reload order items, cost, and requirements
      const [itemsResponse, costResponse, requirementsResponse] = await Promise.all([ordersAPI.getItems(selectedOrder.id), ordersAPI.calculateCost(selectedOrder.id), ordersAPI.getMaterialRequirements(selectedOrder.id)]);
      setOrderItems(itemsResponse.data);
      setOrderCost(costResponse.data.total_cost);
      setMaterialRequirements(requirementsResponse.data.materials || []);
    } catch (error) {
      showApiError(error, 'Failed to delete item');
    }
  };

  // Handle edit order item
  const handleEditItem = item => {
    setEditingItem(item);
    itemForm.setFieldsValue({
      bom_id: item.bom_id,
      quantity: item.quantity
    });
    setItemModalVisible(true);
  };

  // Order table columns
  const orderColumns = [{
    title: t('orders.orderId'),
    dataIndex: 'id',
    key: 'id',
    render: id => <Text strong>#{id}</Text>
  }, {
    title: t('orders.customer'),
    dataIndex: 'customer_name',
    key: 'customer_name',
    sorter: (a, b) => a.customer_name.localeCompare(b.customer_name),
    render: text => <Text strong>{text}</Text>
  }, {
    title: t('orders.orderDate'),
    dataIndex: 'order_date',
    key: 'order_date',
    sorter: (a, b) => new Date(a.order_date) - new Date(b.order_date),
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('common.items'),
    key: 'items_count',
    render: (_, record) => {
      return <Tag color="blue">{record.items_count || 0}{t("auto.items")}</Tag>;
    }
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    render: status => {
      const color = status === 'completed' ? 'green' : status === 'processing' ? 'orange' : 'blue';
      return <Tag color={color}>{status || 'pending'}</Tag>;
    }
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 250,
    render: (_, record) => <Space>
          <Tooltip title={t('common.view')}>
            <Button type="primary" size="small" icon={<EyeOutlined />} onClick={() => handleViewDetails(record)} />
          </Tooltip>

          <Tooltip title={t('orders.editOrder')}>
            <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          </Tooltip>

          <Tooltip title={t('orders.deleteOrder')}>
            <Popconfirm title={t('orders.deleteConfirm')} description={t('messages.unsavedChanges')} onConfirm={() => handleDelete(record.id)} okText={t('common.yes')} cancelText={t('common.no')}>
              <Button danger size="small" icon={<DeleteOutlined />} />
            </Popconfirm>
          </Tooltip>
        </Space>
  }];

  // Order items table columns
  const itemColumns = [{
    title: t('common.type'),
    dataIndex: 'item_type',
    key: 'item_type',
    width: 80,
    render: type => <Tag color={type === 'bundle' ? 'purple' : 'blue'}>
          {type === 'bundle' ? 'Bundle' : 'BOM'}
        </Tag>
  }, {
    title: t('orders.itemName'),
    dataIndex: 'item_name',
    key: 'item_name',
    render: (name, record) => <div>
          <Text strong>{name}</Text>
          {record.item_description && <div>
              <Text type="secondary" style={{
          fontSize: '12px'
        }}>
                {record.item_description}
              </Text>
            </div>}
        </div>
  }, {
    title: t('common.quantity'),
    dataIndex: 'quantity',
    key: 'quantity',
    render: quantity => <Tag color="blue">{quantity}</Tag>
  }, {
    title: t('orders.unitCost'),
    dataIndex: 'unit_cost',
    key: 'unit_cost',
    render: cost => `$${cost?.toFixed(2) || '0.00'}`
  }, {
    title: t('boms.totalCost'),
    dataIndex: 'total_cost',
    key: 'total_cost',
    render: cost => <Text strong style={{
      color: '#1890ff'
    }}>${cost?.toFixed(2) || '0.00'}</Text>
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 120,
    render: (_, record) => {
      return <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => handleEditItem(record)} />
          <Popconfirm title={t("auto.delete_this_item")} onConfirm={() => handleDeleteItem(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
            <Button danger size="small" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>;
    }
  }];

  // Calculate statistics
  const totalOrders = orders.length;
  const totalValue = orders.reduce((sum, order) => sum + (order.total_cost || 0), 0);
  const pendingOrders = orders.filter(order => !order.status || order.status === 'pending').length;
  return <div>
      {/* Header */}
      <div style={{
      marginBottom: '24px'
    }}>
        <Title level={2}>{t('orders.title')}</Title>
        <Text type="secondary">
          {t('orders.pageDescription')}
        </Text>
      </div>

      {/* Statistics */}
      <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
        <Col xs={24} sm={8}>
          <Card>
            <Statistic title={t('orders.totalOrders')} value={totalOrders} prefix={<ShoppingCartOutlined />} />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card>
            <Statistic title={t('materials.totalValue')} value={totalValue} precision={2} prefix="$" />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card>
            <Statistic title={t('orders.pendingOrders')} value={pendingOrders} prefix={<FileTextOutlined />} />
          </Card>
        </Col>
      </Row>

      {/* Action Buttons */}
      <div style={{
      marginBottom: '16px'
    }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => {
        setEditingOrder(null);
        form.resetFields();
        // Default status to 'pending' for new orders
        form.setFieldsValue({
          status: 'pending'
        });
        setModalVisible(true);
      }}>
          {t('orders.createOrder')}
        </Button>
      </div>

      {/* Orders Table */}
      <Table columns={orderColumns} dataSource={Array.isArray(orders) ? orders : []} rowKey="id" loading={loading} pagination={{
      pageSize: 10,
      showSizeChanger: true,
      showQuickJumper: true,
      showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} orders`
    }} scroll={{
      x: 800
    }} />

      {/* Add/Edit Order Modal */}
      <Modal title={editingOrder ? t('orders.editOrder') : t('orders.createOrder')} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingOrder(null);
      form.resetFields();
    }} footer={null} width={600}>
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item name="customer_name" label={t("auto.customer_name")} rules={[{
          required: true,
          message: t("auto.please_enter_customer_name")
        }]}>
            <Input placeholder={t("auto.enter_customer_name")} />
          </Form.Item>

          <Form.Item name="order_date" label={t("auto.order_date")} rules={[{
          required: true,
          message: t("auto.please_enter_order_date")
        }]}>
            <Input type="date" />
          </Form.Item>

          <Form.Item name="notes" label={t("auto.notes")}>
            <TextArea rows={3} placeholder={t("auto.optional_notes")} />
          </Form.Item>

          <Form.Item name="status" label={t("auto.status")} rules={[{
          required: true,
          message: t("auto.please_select_status")
        }]}>
            <Select placeholder={t("auto.select_status")}>
              <Option value="pending">{t("auto.pending_1")}</Option>
              <Option value="processing">{t("auto.processing")}</Option>
              <Option value="completed">{t("auto.completed_1")}</Option>
            </Select>
          </Form.Item>

          <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
            <Space>
              <Button onClick={() => {
              setModalVisible(false);
              setEditingOrder(null);
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
              <Button type="primary" htmlType="submit">
                {editingOrder ? 'Update' : 'Create'}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Order Details Drawer */}
      <Drawer title={`Order #${selectedOrder?.id} - ${selectedOrder?.customer_name}`} placement="right" size="large" onClose={() => setDetailDrawerVisible(false)} open={detailDrawerVisible} extra={<Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => {
        setEditingItem(null);
        itemForm.resetFields();
        setItemModalVisible(true);
      }}>{t("auto.add_item")}</Button>
          </Space>}>
        {selectedOrder && <div>
            {/* Order Info */}
            <Card style={{
          marginBottom: '16px'
        }}>
              <Row gutter={[16, 16]}>
                <Col span={12}>
                  <Text strong>{t("auto.customer")}</Text> {selectedOrder.customer_name}
                </Col>
                <Col span={12}>
                  <Text strong>{t("auto.order_date_1")}</Text> {new Date(selectedOrder.order_date).toLocaleDateString()}
                </Col>
                <Col span={12}>
                  <Text strong>{t("auto.total_cost_1")}</Text>
                  <Text style={{
                color: '#1890ff',
                fontSize: '18px',
                fontWeight: 'bold',
                marginLeft: '8px'
              }}>
                    ${orderCost.toFixed(2)}
                  </Text>
                </Col>
                <Col span={12}>
                  <Text strong>{t("auto.status_1")}</Text>
                  <Tag color="blue" style={{
                marginLeft: '8px'
              }}>
                    {selectedOrder.status || 'pending'}
                  </Tag>
                </Col>
                <Col span={24}>
                  <Text strong>{t("auto.notes_1")}</Text> {selectedOrder.notes || 'No notes'}
                </Col>
              </Row>
            </Card>

            <Divider>{t("auto.order_items")}</Divider>

            {/* Order Items Table */}
            <Table columns={itemColumns} dataSource={orderItems} rowKey="id" pagination={false} size="small" scroll={{
          x: 600
        }} style={{
          marginBottom: '24px'
        }} />

            <Divider>{t("auto.material_requirements")}</Divider>

            {/* Material Requirements */}
            <div style={{
          display: 'flex',
          flexDirection: 'column'
        }}>
              {materialRequirements.map((item, index) => {
            return <div key={index} style={{
              padding: '12px 0',
              borderBottom: index < materialRequirements.length - 1 ? '1px solid #f0f0f0' : 'none'
            }}>
                  <div style={{
                marginBottom: 4
              }}>
                    <Text strong>{item.material_name}</Text>
                  </div>
                  <Space orientation="vertical" size={0} style={{
                width: '100%'
              }}>
                    <Text>{t("auto.to_buy")}{item.packages_needed} {item.purchase_unit || item.material_unit}
                      {item.purchase_pack_size > 1 ? ` (each ${item.purchase_unit || item.material_unit} contains ${item.purchase_pack_size} ${item.material_unit})` : ''}
                    </Text>
                    <Text>{t("auto.usage_required")}{item.total_bom_quantity} {item.material_unit}
                    </Text>
                    <Text>{t("auto.packages_needed")}{item.packages_needed} × {item.purchase_unit || item.material_unit}
                    </Text>
                    <Space>
                      <Text>{t("auto.usage_cost")}{(item.total_cost || 0).toFixed(2)}</Text>
                      <Text>{t("auto.purchase_cost_1")}{(item.purchase_cost || 0).toFixed(2)}</Text>
                    </Space>
                  </Space>
                </div>;
          })}
              {materialRequirements.length === 0 && <div style={{
            textAlign: 'center',
            padding: '16px',
            color: '#999'
          }}>{t("auto.no_material_requirements")}</div>}
            </div>
          </div>}
      </Drawer>

      {/* Add/Edit Order Item Modal */}
      <Modal title={editingItem ? 'Edit Item' : 'Add New Item'} open={itemModalVisible} onCancel={() => {
      setItemModalVisible(false);
      setEditingItem(null);
      itemForm.resetFields();
    }} footer={null} width={500}>
        <Form form={itemForm} layout="vertical" onFinish={handleItemSubmit}>
          <Form.Item name="item_type" label={t("auto.item_type")} rules={[{
          required: true,
          message: t("auto.please_select_item_type")
        }]} initialValue="bom">
            <Select placeholder={t("auto.select_item_type")}>
              <Option value="bom">{t("auto.bom_model")}</Option>
              <Option value="bundle">{t("auto.product_bundle")}</Option>
            </Select>
          </Form.Item>

          <Form.Item noStyle shouldUpdate={(prevValues, currentValues) => prevValues.item_type !== currentValues.item_type}>
            {({
            getFieldValue
          }) => {
            const itemType = getFieldValue('item_type');
            if (itemType === 'bundle') {
              return <Form.Item name="bundle_id" label={t("auto.product_bundle")} rules={[{
                required: true,
                message: t("auto.please_select_a_product_bundle")
              }]}>
                    <Select placeholder={t("auto.select_product_bundle")} showSearch filterOption={(input, option) => (option?.children || '').toString().toLowerCase().indexOf(input.toLowerCase()) >= 0}>
                      {bundles.map(bundle => <Option key={bundle.id} value={bundle.id}>
                          {bundle.name} - {bundle.description || 'No description'}
                        </Option>)}
                    </Select>
                  </Form.Item>;
            }
            return <Form.Item name="bom_model_id" label={t("auto.bom_model")} rules={[{
              required: true,
              message: t("auto.please_select_a_bom_model")
            }]}>
                  <Select placeholder={t("auto.select_bom_model_1")} showSearch filterOption={(input, option) => (option?.children || '').toString().toLowerCase().indexOf(input.toLowerCase()) >= 0}>
                    {boms.map(bom => <Option key={bom.id} value={bom.id}>
                        {bom.name} - {bom.description || 'No description'}
                      </Option>)}
                  </Select>
                </Form.Item>;
          }}
          </Form.Item>

          <Form.Item name="quantity" label={t("auto.quantity")} rules={[{
          required: true,
          message: t("auto.please_enter_quantity")
        }, {
          type: 'number',
          min: 1,
          message: t("auto.quantity_must_be_at_least_1")
        }]}>
            <InputNumber style={{
            width: '100%'
          }} placeholder="1" min={1} />
          </Form.Item>

          <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
            <Space>
              <Button onClick={() => {
              setItemModalVisible(false);
              setEditingItem(null);
              itemForm.resetFields();
            }}>{t("auto.cancel")}</Button>
              <Button type="primary" htmlType="submit">
                {editingItem ? 'Update' : 'Add'}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>;
};
export default Orders;