import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Select, Space, Typography, message, Card, Row, Col, Statistic, Tag, Tooltip, DatePicker, Divider, Input, InputNumber } from 'antd';
import { FileExcelOutlined, FilePdfOutlined, PlusOutlined, DownloadOutlined, EyeOutlined, ShoppingCartOutlined, DollarOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { reportsAPI, ordersAPI, downloadFile, purchaseAPI, suppliersAPI, materialsAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const {
  RangePicker
} = DatePicker;
const Reports = () => {
  const {
    t
  } = useLocalization();
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [orders, setOrders] = useState([]);
  const [materialsUsage, setMaterialsUsage] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [usageModalVisible, setUsageModalVisible] = useState(false);
  const [selectedPO, setSelectedPO] = useState(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [form] = Form.useForm();
  // PO Edit
  const [poEditVisible, setPoEditVisible] = useState(false);
  const [poEditForm] = Form.useForm();
  const [poSuppliers, setPoSuppliers] = useState([]);
  const [poEditingId, setPoEditingId] = useState(null);
  const [poMaterials, setPoMaterials] = useState([]);
  const [poEditItems, setPoEditItems] = useState([{
    material_id: null,
    ordered_qty: 0,
    unit: '',
    price: 0,
    currency: 'EGP',
    remarks: ''
  }]);
  const {
    isAdmin
  } = useAuth();
  const admin = isAdmin();
  // Load data
  const loadData = async () => {
    try {
      setLoading(true);
      const [purchaseOrdersResponse, ordersResponse] = await Promise.all([reportsAPI.getPurchaseOrders(), ordersAPI.getAll()]);
      setPurchaseOrders(purchaseOrdersResponse.data);
      setOrders(ordersResponse.data);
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

  // Handle generate purchase order
  const handleGeneratePO = async values => {
    try {
      const response = await reportsAPI.generatePurchaseOrder(values.orderIds);
      message.success(`Purchase order #${response.data.id} generated successfully`);
      setModalVisible(false);
      form.resetFields();
      loadData();
    } catch (error) {
      console.error('Error generating purchase order:', error);
      message.error('Failed to generate purchase order');
    }
  };

  // Handle view PO details
  const handleViewDetails = async po => {
    try {
      const response = await reportsAPI.getPurchaseOrder(po.id);
      setSelectedPO(response.data);
      setDetailModalVisible(true);
    } catch (error) {
      console.error('Error loading PO details:', error);
      message.error('Failed to load purchase order details');
    }
  };

  // Handle export PDF
  const handleExportPDF = async poId => {
    try {
      const response = await reportsAPI.exportPurchaseOrderPDF(poId);
      downloadFile(response.data, `purchase_order_${poId}.pdf`);
      message.success('PDF exported successfully');
    } catch (error) {
      console.error('Error exporting PDF:', error);
      message.error('Failed to export PDF');
    }
  };

  // Handle export Excel
  const handleExportExcel = async poId => {
    try {
      const response = await reportsAPI.exportPurchaseOrderExcel(poId);
      downloadFile(response.data, `purchase_order_${poId}.xlsx`);
      message.success('Excel exported successfully');
    } catch (error) {
      console.error('Error exporting Excel:', error);
      message.error('Failed to export Excel');
    }
  };

  // Handle materials usage report
  const handleMaterialsUsage = async (dateRange = null) => {
    try {
      let startDate = null;
      let endDate = null;
      if (dateRange && dateRange.length === 2) {
        startDate = dateRange[0].format('YYYY-MM-DD');
        endDate = dateRange[1].format('YYYY-MM-DD');
      }
      const response = await reportsAPI.getMaterialsUsage(startDate, endDate);
      setMaterialsUsage(response.data);
      setUsageModalVisible(true);
    } catch (error) {
      console.error('Error loading materials usage:', error);
      message.error('Failed to load materials usage report');
    }
  };

  // === PO Edit/Delete ===
  const openPoEdit = async po => {
    try {
      const [full, suppliersResp, materialsResp] = await Promise.all([purchaseAPI.getOrder(po.id), suppliersAPI.getAll(), materialsAPI.getAll({
        page: 1,
        pageSize: 1000,
        sortField: 'name',
        sortOrder: 'ascend'
      })]);
      const suppliers = Array.isArray(suppliersResp) ? suppliersResp : suppliersResp?.data || [];
      const mats = Array.isArray(materialsResp) ? materialsResp : materialsResp?.data || [];
      setPoSuppliers(suppliers);
      setPoMaterials(mats);
      setPoEditingId(po.id);
      poEditForm.setFieldsValue({
        supplier_id: full.supplier_id || po.supplier_id,
        notes: full.notes || po.notes || ''
      });
      const items = (full.items || []).map(it => ({
        material_id: it.material_id,
        ordered_qty: Number(it.ordered_qty || it.quantity_needed || it.display_purchase_quantity || 0),
        unit: it.unit || it.display_purchase_unit || it.material_unit || '',
        price: Number(it.price || it.unit_cost || 0),
        currency: it.currency || 'EGP',
        remarks: it.remarks || ''
      }));
      setPoEditItems(items.length ? items : [{
        material_id: null,
        ordered_qty: 0,
        unit: '',
        price: 0,
        currency: 'EGP',
        remarks: ''
      }]);
      setPoEditVisible(true);
    } catch (e) {
      console.error(e);
      message.error('Failed to load PO for edit');
    }
  };
  const savePoEdit = async () => {
    try {
      const values = await poEditForm.validateFields();
      const items = poEditItems.filter(it => it.material_id && Number(it.ordered_qty) > 0).map(it => ({
        material_id: it.material_id,
        ordered_qty: Number(it.ordered_qty),
        unit: it.unit || '',
        price: Number(it.price || 0),
        currency: it.currency || 'EGP',
        remarks: it.remarks || ''
      }));
      await purchaseAPI.updateOrder(poEditingId, {
        supplier_id: values.supplier_id,
        notes: values.notes,
        items
      });
      message.success('Purchase order updated');
      setPoEditVisible(false);
      setPoEditingId(null);
      poEditForm.resetFields();
      setPoEditItems([{
        material_id: null,
        ordered_qty: 0,
        unit: '',
        price: 0,
        currency: 'EGP',
        remarks: ''
      }]);
      loadData();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to update purchase order');
    }
  };
  const deletePo = async po => {
    Modal.confirm({
      title: t("auto.delete_purchase_order"),
      content: `Delete PO #${po.id}? This action cannot be undone.`,
      okText: 'Delete',
      okButtonProps: {
        danger: true
      },
      onOk: async () => {
        try {
          await purchaseAPI.deleteOrder(po.id);
          message.success('Purchase order deleted');
          loadData();
        } catch (e) {
          message.error(e?.response?.data?.error || 'Delete failed');
        }
      }
    });
  };

  // Purchase Orders table columns
  const poColumns = [{
    title: t('purchasing.poId'),
    dataIndex: 'id',
    key: 'id',
    render: id => <Text strong>#{id}</Text>
  }, {
    title: t('reports.generatedDate'),
    dataIndex: 'created_at',
    key: 'created_at',
    sorter: (a, b) => new Date(a.created_at) - new Date(b.created_at),
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('boms.itemsCount'),
    dataIndex: 'item_count',
    key: 'item_count',
    render: count => {
      return <Tag color="blue">{count || 0}{t("auto.items")}</Tag>;
    }
  }, {
    title: t('materials.totalCost'),
    dataIndex: 'total_cost',
    key: 'total_cost',
    sorter: (a, b) => a.total_cost - b.total_cost,
    render: cost => <Text strong style={{
      color: '#1890ff'
    }}>
          ${cost?.toFixed(2) || '0.00'}
        </Text>
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    render: s => <Tag color={String(s).toUpperCase() === 'DRAFT' ? 'orange' : 'green'}>{s || 'DRAFT'}</Tag>
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 360,
    render: (_, record) => {
      const status = String(record.status || 'DRAFT').toUpperCase();
      const posted = status === 'POSTED';
      const allowedStatus = status === 'DRAFT' || status === 'APPROVED' || status === 'ISSUED';
      const canEdit = !posted && (admin ? allowedStatus : status === 'DRAFT');
      const canDelete = true; // Allow deletion for all statuses
      const editTip = canEdit ? 'Edit' : posted ? 'Posted orders cannot be edited' : !admin && (status === 'APPROVED' || status === 'ISSUED') ? 'Only admin can edit APPROVED/ISSUED' : `Editing not allowed for ${status}`;
      const deleteTip = 'Delete';
      return <Space>
            <Tooltip title={t("auto.view_details")}>
              <Button type="primary" size="small" icon={<EyeOutlined />} onClick={() => handleViewDetails(record)} />
            </Tooltip>

            <Tooltip title={t("auto.export_pdf")}>
              <Button size="small" icon={<FilePdfOutlined />} onClick={() => handleExportPDF(record.id)} />
            </Tooltip>

            <Tooltip title={t("auto.export_excel")}>
              <Button size="small" icon={<FileExcelOutlined />} onClick={() => handleExportExcel(record.id)} />
            </Tooltip>

            <Tooltip title={editTip}>
              <Button size="small" icon={<EditOutlined />} disabled={!canEdit} onClick={() => openPoEdit(record)} />
            </Tooltip>

            <Tooltip title={deleteTip}>
              <Button size="small" danger icon={<DeleteOutlined />} disabled={!canDelete} onClick={() => deletePo(record)} />
            </Tooltip>
          </Space>;
    }
  }];

  // PO Items table columns
  const poItemColumns = [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material_name',
    render: text => <Text strong>{text}</Text>
  }, {
    title: t("auto.quantity"),
    dataIndex: 'display_purchase_quantity',
    key: 'display_purchase_quantity',
    render: (quantity, record) => `${quantity || record.quantity_needed} ${record.display_purchase_unit || record.material_unit}`
  }, {
    title: t("auto.unit_cost"),
    dataIndex: 'unit_cost',
    key: 'unit_cost',
    render: cost => `$${cost?.toFixed(2) || '0.00'}`
  }, {
    title: t("auto.total_cost"),
    dataIndex: 'total_cost',
    key: 'total_cost',
    render: cost => <Text strong style={{
      color: '#1890ff'
    }}>
          ${cost?.toFixed(2) || '0.00'}
        </Text>
  }];

  // Materials usage table columns
  const usageColumns = [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material_name',
    render: text => <Text strong>{text}</Text>
  }, {
    title: t("auto.total_quantity"),
    dataIndex: 'total_quantity',
    key: 'total_quantity',
    render: (quantity, record) => `${quantity} ${record.material_unit}`
  }, {
    title: t("auto.total_value"),
    dataIndex: 'total_value',
    key: 'total_value',
    render: value => <Text strong style={{
      color: '#1890ff'
    }}>
          ${value?.toFixed(2) || '0.00'}
        </Text>
  }];

  // Calculate statistics
  const totalPOs = purchaseOrders.length;
  const totalPOValue = purchaseOrders.reduce((sum, po) => sum + (po.total_cost || 0), 0);
  const availableOrders = orders.filter(order => !order.status || order.status !== 'completed').length;
  return <div>
      {/* Header */}
      <div style={{
      marginBottom: '24px'
    }}>
        <Title level={2}>{t("auto.reports_purchase_orders")}</Title>
        <Text type="secondary">{t("auto.generate_purchase_orders_from")}</Text>
      </div>

      {/* Statistics */}
      <Row gutter={[16, 16]} style={{
      marginBottom: '24px'
    }}>
        <Col xs={24} sm={8}>
          <Card>
            <Statistic title={t("auto.purchase_orders")} value={totalPOs} prefix={<ShoppingCartOutlined />} />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card>
            <Statistic title={t("auto.total_po_value")} value={totalPOValue} precision={2} prefix="$" />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card>
            <Statistic title={t("auto.available_orders")} value={availableOrders} prefix={<DollarOutlined />} />
          </Card>
        </Col>
      </Row>

      {/* Action Buttons */}
      <div style={{
      marginBottom: '16px'
    }}>
        <Space>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => {
          form.resetFields();
          setModalVisible(true);
        }}>{t("auto.generate_purchase_order")}</Button>

          <Button icon={<DownloadOutlined />} onClick={() => handleMaterialsUsage()}>{t("auto.materials_usage_report")}</Button>
        </Space>
      </div>

      {/* Purchase Orders Table */}
      <Table columns={poColumns} dataSource={Array.isArray(purchaseOrders) ? purchaseOrders : []} rowKey="id" loading={loading} pagination={{
      pageSize: 10,
      showSizeChanger: true,
      showQuickJumper: true,
      showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} purchase orders`
    }} scroll={{
      x: 1000
    }} />

      {/* Generate Purchase Order Modal */}
      <Modal title={t("auto.generate_purchase_order")} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      form.resetFields();
    }} footer={null} width={600}>
        <Form form={form} layout="vertical" onFinish={handleGeneratePO}>
          <Form.Item name="orderIds" label={t("auto.select_orders")} rules={[{
          required: true,
          message: t("auto.please_select_at_least_one_ord")
        }]}>
            <Select mode="multiple" placeholder={t("auto.select_orders_to_include_in_pu")} showSearch filterOption={(input, option) => option.children.toLowerCase().indexOf(input.toLowerCase()) >= 0}>
              {orders.map(order => {
              return <Option key={order.id} value={order.id}>{t("auto.order")}{order.id} - {order.customer_name} ({new Date(order.order_date).toLocaleDateString()})
                </Option>;
            })}
            </Select>
          </Form.Item>

          <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
            <Space>
              <Button onClick={() => {
              setModalVisible(false);
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
              <Button type="primary" htmlType="submit">{t("auto.generate")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Purchase Order Details Modal */}
      <Modal title={`Purchase Order #${selectedPO?.id}`} open={detailModalVisible} onCancel={() => {
      setDetailModalVisible(false);
      setSelectedPO(null);
    }} footer={selectedPO && <Space>
              <Button icon={<FilePdfOutlined />} onClick={() => handleExportPDF(selectedPO.id)}>{t("auto.export_pdf")}</Button>
              <Button icon={<FileExcelOutlined />} onClick={() => handleExportExcel(selectedPO.id)}>{t("auto.export_excel")}</Button>
            </Space>} width={800}>
        {selectedPO && <div>
            {/* PO Info */}
            <Card style={{
          marginBottom: '16px'
        }}>
              <Row gutter={[16, 16]}>
                <Col span={12}>
                  <Text strong>{t("auto.generated")}</Text> {new Date(selectedPO.created_at).toLocaleString()}
                </Col>
                <Col span={12}>
                  <Text strong>{t("auto.total_items_1")}</Text> {selectedPO.items?.length || 0}
                </Col>
                <Col span={24}>
                  <Text strong>{t("auto.total_cost_1")}</Text>
                  <Text style={{
                color: '#1890ff',
                fontSize: '18px',
                fontWeight: 'bold',
                marginLeft: '8px'
              }}>
                    ${selectedPO.total_cost?.toFixed(2) || '0.00'}
                  </Text>
                </Col>
              </Row>
            </Card>

            <Divider>{t("auto.materials_list")}</Divider>

            {/* PO Items Table */}
            <Table columns={poItemColumns} dataSource={selectedPO.items || []} rowKey="id" pagination={false} size="small" scroll={{
          x: 600
        }} />
          </div>}
      </Modal>

      {/* Materials Usage Report Modal */}
      <Modal title={t("auto.materials_usage_report")} open={usageModalVisible} onCancel={() => {
      setUsageModalVisible(false);
      setMaterialsUsage([]);
    }} footer={null} width={800}>
        <div style={{
        marginBottom: '16px'
      }}>
          <Space>
            <Text>{t("auto.filter_by_date_range")}</Text>
            <RangePicker onChange={dates => handleMaterialsUsage(dates)} placeholder={['Start Date', 'End Date']} />
          </Space>
        </div>

        <Table columns={usageColumns} dataSource={materialsUsage} rowKey="material_id" pagination={{
        pageSize: 10,
        showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} materials`
      }} size="small" scroll={{
        x: 600
      }} summary={pageData => {
        const totalValue = pageData.reduce((sum, item) => sum + (item.total_value || 0), 0);
        return <Table.Summary.Row>
                <Table.Summary.Cell colSpan={2}>
                  <Text strong>{t("auto.total_value_1")}</Text>
                </Table.Summary.Cell>
                <Table.Summary.Cell>
                  <Text strong style={{
              color: '#1890ff'
            }}>
                    ${totalValue.toFixed(2)}
                  </Text>
                </Table.Summary.Cell>
              </Table.Summary.Row>;
      }} />
      </Modal>

      {/* Edit PO Modal */}
      <Modal title={poEditingId ? `Edit Purchase Order #${poEditingId}` : 'Edit Purchase Order'} open={poEditVisible} onCancel={() => {
      setPoEditVisible(false);
      setPoEditingId(null);
      poEditForm.resetFields();
    }} onOk={savePoEdit} okText={t("auto.save")} width={800}>
        <Form form={poEditForm} layout="vertical">
          <Form.Item name="supplier_id" label={t("auto.supplier")} rules={[{
          required: true,
          message: t("auto.please_select_a_supplier")
        }]}>
            <Select placeholder={t("auto.select_supplier")} showSearch filterOption={(input, option) => (option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {poSuppliers.map(s => <Option key={s.id} value={s.id}>{s.name}</Option>)}
            </Select>
          </Form.Item>
          <Form.Item name="notes" label={t("auto.notes")}>
            <Input.TextArea rows={4} placeholder={t("auto.notes")} />
          </Form.Item>
        </Form>

        <Divider>{t("auto.items_1")}</Divider>
        {(poEditItems || []).map((it, idx) => {
        return <Space key={idx} wrap style={{
          marginBottom: 8
        }}>
            <Select placeholder={t("auto.material")} value={it.material_id} showSearch style={{
            minWidth: 240
          }} onChange={v => {
            const selected = poMaterials.find(m => Number(m.id) === Number(v));
            const arr = [...poEditItems];
            arr[idx] = {
              ...arr[idx],
              material_id: v,
              unit: selected?.purchase_unit || selected?.consumption_unit || arr[idx].unit
            };
            setPoEditItems(arr);
          }} filterOption={(input, option) => String(option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {poMaterials.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.purchase_unit || m.consumption_unit || m.material_unit})</Option>)}
            </Select>
            <InputNumber placeholder={t("auto.ordered_qty")} value={it.ordered_qty} min={0} onChange={v => {
            const arr = [...poEditItems];
            arr[idx] = {
              ...arr[idx],
              ordered_qty: Number(v || 0)
            };
            setPoEditItems(arr);
          }} />
            <Input placeholder={t("auto.unit")} value={it.unit} disabled />
            <InputNumber placeholder={t("auto.price")} value={it.price} min={0} step={0.01} onChange={v => {
            const arr = [...poEditItems];
            arr[idx] = {
              ...arr[idx],
              price: Number(v || 0)
            };
            setPoEditItems(arr);
          }} />
            <Select placeholder={t("auto.currency")} value={it.currency || 'EGP'} style={{
            width: 120
          }} onChange={v => {
            const arr = [...poEditItems];
            arr[idx] = {
              ...arr[idx],
              currency: v
            };
            setPoEditItems(arr);
          }}>
              <Option value="EGP">{t("auto.l_e_egp")}</Option>
              <Option value="USD">{t("auto.usd_1")}</Option>
              <Option value="EUR">{t("auto.eur_1")}</Option>
              <Option value="GBP">{t("auto.gbp")}</Option>
              <Option value="INR">{t("auto.inr")}</Option>
            </Select>
            <Input placeholder={t("auto.remarks")} value={it.remarks} onChange={e => {
            const arr = [...poEditItems];
            arr[idx] = {
              ...arr[idx],
              remarks: e.target.value
            };
            setPoEditItems(arr);
          }} />
            <Button danger onClick={() => {
            const arr = poEditItems.filter((_, i) => i !== idx);
            setPoEditItems(arr.length ? arr : [{
              material_id: null,
              ordered_qty: 0,
              unit: '',
              price: 0,
              currency: 'EGP',
              remarks: ''
            }]);
          }}>{t("auto.remove")}</Button>
          </Space>;
      })}
        <Button onClick={() => setPoEditItems([...poEditItems, {
        material_id: null,
        ordered_qty: 0,
        unit: '',
        price: 0,
        currency: 'EGP',
        remarks: ''
      }])}>{t("auto.add_item")}</Button>
      </Modal>
    </div>;
};
export default Reports;