import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, message, Card, Row, Col, Statistic, Tag, Tooltip, Drawer, Divider, Alert, Descriptions, Popconfirm, Tabs, Progress } from 'antd';
import { PlusOutlined, EditOutlined, EyeOutlined, CheckCircleOutlined, CloseCircleOutlined, DollarOutlined, FileTextOutlined, BarChartOutlined, SyncOutlined, AccountBookOutlined } from '@ant-design/icons';
const {
  Title,
  Text,
  Paragraph
} = Typography;
const {
  TextArea
} = Input;
const {
  Option
} = Select;
const SalesInvoices = () => {
  const {
    t
  } = useLocalization();
  const [invoices, setInvoices] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [invoiceItems, setInvoiceItems] = useState([]);
  const [costAnalysis, setCostAnalysis] = useState(null);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [costAnalysisVisible, setCostAnalysisVisible] = useState(false);
  const [createForm] = Form.useForm();
  const [editForm] = Form.useForm();
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [invRes, ordRes] = await Promise.all([fetch('/api/sales-invoices'), fetch('/api/orders')]);
      const invData = await invRes.json();
      const ordData = await ordRes.json();
      setInvoices(Array.isArray(invData) ? invData : invData?.data || []);
      const rawOrders = Array.isArray(ordData) ? ordData : ordData?.data || [];
      setOrders(rawOrders);
    } catch (e) {
      message.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Create from order
  const handleCreateFromOrder = async values => {
    try {
      const res = await fetch('/api/sales-invoices/from-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(`Invoice ${data.invoice_no} created as DRAFT`);
      setCreateModalVisible(false);
      createForm.resetFields();
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // Post invoice (create JEs)
  const handlePost = async id => {
    try {
      const res = await fetch(`/api/sales-invoices/${id}/post`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Invoice posted! Revenue & COGS JEs created.');
      loadData();
      if (selectedInvoice?.id === id) handleViewDetails({
        ...selectedInvoice,
        status: 'POSTED'
      });
    } catch (e) {
      message.error(e.message);
    }
  };

  // Void invoice
  const handleVoid = async id => {
    try {
      const res = await fetch(`/api/sales-invoices/${id}/void`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Invoice voided. Reversal JEs created.');
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // Edit invoice
  const handleEdit = async values => {
    try {
      const res = await fetch(`/api/sales-invoices/${selectedInvoice.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Invoice updated');
      setEditModalVisible(false);
      loadData();
      handleViewDetails({
        ...selectedInvoice,
        ...values
      });
    } catch (e) {
      message.error(e.message);
    }
  };

  // Recalculate actual cost
  const handleRecalcActual = async id => {
    try {
      const res = await fetch(`/api/sales-invoices/${id}/recalculate-actual-cost`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(`Actual cost: ${data.actual_material_cost?.toFixed(2)} | Variance: ${data.cost_variance?.toFixed(2)}`);
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // View details
  const handleViewDetails = async invoice => {
    try {
      setSelectedInvoice(invoice);
      const res = await fetch(`/api/sales-invoices/${invoice.id}`);
      const data = await res.json();
      setSelectedInvoice(data);
      setInvoiceItems(data.items || []);
      setDrawerVisible(true);
    } catch (e) {
      message.error('Failed to load details');
    }
  };

  // Cost analysis
  const handleCostAnalysis = async id => {
    try {
      const res = await fetch(`/api/sales-invoices/${id}/cost-analysis`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setCostAnalysis(data);
      setCostAnalysisVisible(true);
    } catch (e) {
      message.error(e.message);
    }
  };
  const statusColor = s => {
    if (s === 'POSTED') return 'green';
    if (s === 'VOID') return 'red';
    return 'orange';
  };
  const columns = [{
    title: t("auto.invoice_1"),
    dataIndex: 'invoice_no',
    key: 'invoice_no',
    render: v => <Text strong>{v}</Text>
  }, {
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer_name',
    sorter: (a, b) => (a.customer_name || '').localeCompare(b.customer_name || '')
  }, {
    title: t("auto.date"),
    dataIndex: 'invoice_date',
    key: 'invoice_date',
    render: d => d ? new Date(d).toLocaleDateString() : '-',
    sorter: (a, b) => new Date(a.invoice_date) - new Date(b.invoice_date)
  }, {
    title: t("auto.total"),
    dataIndex: 'total_amount',
    key: 'total_amount',
    render: v => <Text strong style={{
      color: '#1890ff'
    }}>{Number(v || 0).toFixed(2)}</Text>,
    sorter: (a, b) => (a.total_amount || 0) - (b.total_amount || 0)
  }, {
    title: t("auto.cost"),
    dataIndex: 'total_cost',
    key: 'total_cost',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.gross_profit"),
    dataIndex: 'gross_profit',
    key: 'gross_profit',
    render: v => <Text style={{
      color: v >= 0 ? '#52c41a' : '#ff4d4f'
    }}>{Number(v || 0).toFixed(2)}</Text>
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: s => <Tag color={statusColor(s)}>{s || 'DRAFT'}</Tag>,
    filters: [{
      text: 'DRAFT',
      value: 'DRAFT'
    }, {
      text: 'POSTED',
      value: 'POSTED'
    }, {
      text: 'VOID',
      value: 'VOID'
    }],
    onFilter: (v, r) => r.status === v
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 280,
    render: (_, r) => {
      return <Space wrap>
                    <Tooltip title={t("auto.view_details")}>
                        <Button size="small" icon={<EyeOutlined />} onClick={() => handleViewDetails(r)} />
                    </Tooltip>
                    {r.status === 'DRAFT' && <Tooltip title={t("auto.post_create_jes")}>
                            <Popconfirm title={t("auto.post_this_invoice_revenue_cogs")} onConfirm={() => handlePost(r.id)}>
                                <Button size="small" type="primary" icon={<CheckCircleOutlined />} />
                            </Popconfirm>
                        </Tooltip>}
                    {r.status === 'DRAFT' && <Tooltip title={t("auto.edit")}>
                            <Button size="small" icon={<EditOutlined />} onClick={() => {
            setSelectedInvoice(r);
            editForm.setFieldsValue({
              tax_rate: r.tax_rate,
              discount_amount: r.discount_amount,
              notes: r.notes
            });
            setEditModalVisible(true);
          }} />
                        </Tooltip>}
                    {r.status === 'POSTED' && <Tooltip title={t("auto.void_reverse_jes")}>
                            <Popconfirm title={t("auto.void_this_invoice_reversal_jes")} onConfirm={() => handleVoid(r.id)}>
                                <Button size="small" danger icon={<CloseCircleOutlined />} />
                            </Popconfirm>
                        </Tooltip>}
                    <Tooltip title={t("auto.cost_analysis")}>
                        <Button size="small" icon={<BarChartOutlined />} onClick={() => handleCostAnalysis(r.id)} />
                    </Tooltip>
                    <Tooltip title={t("auto.recalculate_actual_cost")}>
                        <Button size="small" icon={<SyncOutlined />} onClick={() => handleRecalcActual(r.id)} />
                    </Tooltip>
                </Space>;
    }
  }];

  // Stats
  const totalRevenue = invoices.reduce((s, i) => s + (Number(i.total_amount) || 0), 0);
  const totalCost = invoices.reduce((s, i) => s + (Number(i.total_cost) || 0), 0);
  const totalProfit = totalRevenue - totalCost;
  const draftCount = invoices.filter(i => i.status === 'DRAFT').length;
  const postedCount = invoices.filter(i => i.status === 'POSTED').length;
  return <div>
            <div style={{
      marginBottom: 24
    }}>
                <Title level={2}><FileTextOutlined />{t("auto.sales_invoices")}</Title>
                <Text type="secondary">{t("auto.manage_sales_invoices_post_to")}</Text>
            </div>

            {/* Stats */}
            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col xs={12} sm={6}>
                    <Card><Statistic title={t("auto.total_invoices")} value={invoices.length} prefix={<FileTextOutlined />} /></Card>
                </Col>
                <Col xs={12} sm={6}>
                    <Card><Statistic title={t("auto.total_revenue")} value={totalRevenue} precision={2} prefix={<DollarOutlined />} styles={{
            content: {
              color: '#1890ff'
            }
          }} /></Card>
                </Col>
                <Col xs={12} sm={6}>
                    <Card><Statistic title={t("auto.gross_profit")} value={totalProfit} precision={2} styles={{
            content: {
              color: totalProfit >= 0 ? '#52c41a' : '#ff4d4f'
            }
          }} /></Card>
                </Col>
                <Col xs={12} sm={6}>
                    <Card>
                        <Statistic title={t("auto.draft_posted")} value={`${draftCount} / ${postedCount}`} prefix={<AccountBookOutlined />} />
                    </Card>
                </Col>
            </Row>

            {/* Actions */}
            <div style={{
      marginBottom: 16
    }}>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => {
        createForm.resetFields();
        setCreateModalVisible(true);
      }}>{t("auto.create_from_order")}</Button>
            </div>

            {/* Table */}
            <Table columns={columns} dataSource={invoices} rowKey="id" loading={loading} pagination={{
      pageSize: 10,
      showSizeChanger: true,
      showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`
    }} scroll={{
      x: 1000
    }} />

            {/* Create from Order Modal */}
            <Modal title={t("auto.create_sales_invoice_from_orde")} open={createModalVisible} onCancel={() => setCreateModalVisible(false)} footer={null} width={500}>
                <Form form={createForm} layout="vertical" onFinish={handleCreateFromOrder}>
                    <Form.Item name="order_id" label={t("auto.select_order")} rules={[{
          required: true,
          message: t("auto.select_an_order")
        }]}>
                        <Select placeholder={t("auto.select_order_1")} showSearch filterOption={(input, option) => (option?.children || '').toString().toLowerCase().includes(input.toLowerCase())}>
                            {orders.map(o => <Option key={o.id} value={o.id}>
                                    #{o.id} — {o.customer_name} ({new Date(o.order_date).toLocaleDateString()})
                                </Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item name="tax_rate" label={t("auto.tax_rate")} initialValue={0}>
                        <InputNumber style={{
            width: '100%'
          }} min={0} max={100} />
                    </Form.Item>
                    <Form.Item name="notes" label={t("auto.notes")}>
                        <TextArea rows={2} />
                    </Form.Item>
                    <Form.Item style={{
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setCreateModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.create_invoice")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
                <Alert type="info" showIcon title={t("auto.accounting_hint")} description={t("auto.creates_draft_invoice_when_you")} />
            </Modal>

            {/* Edit Invoice Modal */}
            <Modal title={`Edit Invoice ${selectedInvoice?.invoice_no || ''}`} open={editModalVisible} onCancel={() => setEditModalVisible(false)} footer={null} width={500}>
                <Form form={editForm} layout="vertical" onFinish={handleEdit}>
                    <Form.Item name="tax_rate" label={t("auto.tax_rate")}>
                        <InputNumber style={{
            width: '100%'
          }} min={0} max={100} />
                    </Form.Item>
                    <Form.Item name="discount_amount" label={t("auto.discount_amount")}>
                        <InputNumber style={{
            width: '100%'
          }} min={0} />
                    </Form.Item>
                    <Form.Item name="notes" label={t("auto.notes")}>
                        <TextArea rows={2} />
                    </Form.Item>
                    <Form.Item style={{
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setEditModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.update")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Detail Drawer */}
            <Drawer title={`Invoice ${selectedInvoice?.invoice_no || ''}`} placement="right" size="large" onClose={() => setDrawerVisible(false)} open={drawerVisible} extra={<Space>
                        {selectedInvoice?.status === 'DRAFT' && <Popconfirm title={t("auto.post_this_invoice")} onConfirm={() => handlePost(selectedInvoice.id)}>
                                <Button type="primary" icon={<CheckCircleOutlined />}>{t("auto.post")}</Button>
                            </Popconfirm>}
                    </Space>}>
                {selectedInvoice && <div>
                        <Descriptions bordered column={2} size="small" style={{
          marginBottom: 16
        }}>
                            <Descriptions.Item label={t("auto.invoice")}>{selectedInvoice.invoice_no}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.status")}><Tag color={statusColor(selectedInvoice.status)}>{selectedInvoice.status || 'DRAFT'}</Tag></Descriptions.Item>
                            <Descriptions.Item label={t("auto.customer_1")}>{selectedInvoice.customer_name}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.date")}>{selectedInvoice.invoice_date ? new Date(selectedInvoice.invoice_date).toLocaleDateString() : '-'}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.subtotal")}>{Number(selectedInvoice.subtotal || 0).toFixed(2)}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.tax_selectedinvoice_tax_rate")}>{Number(selectedInvoice.tax_amount || 0).toFixed(2)}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.total_amount")}><Text strong style={{
              color: '#1890ff',
              fontSize: 16
            }}>{Number(selectedInvoice.total_amount || 0).toFixed(2)}</Text></Descriptions.Item>
                            <Descriptions.Item label={t("auto.total_cost")}>{Number(selectedInvoice.total_cost || 0).toFixed(2)}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.gross_profit")} span={2}>
                                <Text style={{
              color: (selectedInvoice.gross_profit || 0) >= 0 ? '#52c41a' : '#ff4d4f',
              fontWeight: 'bold'
            }}>
                                    {Number(selectedInvoice.gross_profit || 0).toFixed(2)}
                                </Text>
                            </Descriptions.Item>
                            {selectedInvoice.revenue_je_id && <Descriptions.Item label={t("auto.revenue_je")}>#{selectedInvoice.revenue_je_id}</Descriptions.Item>}
                            {selectedInvoice.cogs_je_id && <Descriptions.Item label={t("auto.cogs_je")}>#{selectedInvoice.cogs_je_id}</Descriptions.Item>}
                        </Descriptions>

                        <Alert type="info" showIcon style={{
          marginBottom: 16
        }} title={t("auto.accounting_flow")} description={selectedInvoice.status === 'POSTED' ? `Revenue JE #${selectedInvoice.revenue_je_id}: Debit AR (1200) / Credit Revenue (4001)\nCOGS JE #${selectedInvoice.cogs_je_id}: Debit COGS (5001) / Credit Inventory (1300)` : 'DRAFT — no JEs created yet. Post to generate Revenue + COGS journal entries.'} />

                        <Divider>{t("auto.line_items")}</Divider>
                        <Table dataSource={invoiceItems} rowKey="id" pagination={false} size="small" columns={[{
          title: t("auto.bom"),
          dataIndex: 'bom_name',
          key: 'bom_name',
          render: v => v || '-'
        }, {
          title: t("auto.qty"),
          dataIndex: 'quantity',
          key: 'quantity'
        }, {
          title: t("auto.unit_price"),
          dataIndex: 'unit_price',
          key: 'unit_price',
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.unit_cost"),
          dataIndex: 'unit_cost',
          key: 'unit_cost',
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.line_total"),
          dataIndex: 'line_total',
          key: 'line_total',
          render: v => <Text strong>{Number(v || 0).toFixed(2)}</Text>
        }, {
          title: t("auto.line_cost"),
          dataIndex: 'line_cost',
          key: 'line_cost',
          render: v => Number(v || 0).toFixed(2)
        }]} />
                    </div>}
            </Drawer>

            {/* Cost Analysis Modal */}
            <Modal title={<span><BarChartOutlined />{t("auto.cost_analysis_1")}{costAnalysis?.invoice_no}</span>} open={costAnalysisVisible} onCancel={() => setCostAnalysisVisible(false)} footer={<Button onClick={() => setCostAnalysisVisible(false)}>{t("auto.close")}</Button>} width={800}>
                {costAnalysis && <div>
                        <Row gutter={[16, 16]} style={{
          marginBottom: 16
        }}>
                            <Col span={8}>
                                <Card size="small"><Statistic title={t("auto.revenue")} value={costAnalysis.total_revenue} precision={2} prefix="$" styles={{
                content: {
                  color: '#1890ff'
                }
              }} /></Card>
                            </Col>
                            <Col span={8}>
                                <Card size="small"><Statistic title={t("auto.bom_estimated_cost")} value={costAnalysis.bom_estimated_cost} precision={2} /></Card>
                            </Col>
                            <Col span={8}>
                                <Card size="small"><Statistic title={t("auto.actual_material_cost")} value={costAnalysis.actual_material_cost} precision={2} styles={{
                content: {
                  color: costAnalysis.actual_material_cost > costAnalysis.bom_estimated_cost ? '#ff4d4f' : '#52c41a'
                }
              }} /></Card>
                            </Col>
                        </Row>

                        <Row gutter={[16, 16]} style={{
          marginBottom: 16
        }}>
                            <Col span={8}>
                                <Card size="small">
                                    <Statistic title={t("auto.cost_variance")} value={costAnalysis.cost_variance} precision={2} styles={{
                content: {
                  color: costAnalysis.cost_variance > 0 ? '#ff4d4f' : '#52c41a'
                }
              }} suffix={<Tag color={costAnalysis.variance_direction === 'OVER_BUDGET' ? 'red' : costAnalysis.variance_direction === 'UNDER_BUDGET' ? 'green' : 'blue'}>
                                            {costAnalysis.variance_direction}
                                        </Tag>} />
                                </Card>
                            </Col>
                            <Col span={8}>
                                <Card size="small"><Statistic title={t("auto.gp_bom_est")} value={costAnalysis.gross_profit_bom_estimate} precision={2} styles={{
                content: {
                  color: '#52c41a'
                }
              }} /></Card>
                            </Col>
                            <Col span={8}>
                                <Card size="small"><Statistic title={t("auto.gp_actual")} value={costAnalysis.gross_profit_actual} precision={2} styles={{
                content: {
                  color: costAnalysis.gross_profit_actual >= 0 ? '#52c41a' : '#ff4d4f'
                }
              }} /></Card>
                            </Col>
                        </Row>

                        {/* Operations breakdown */}
                        {costAnalysis.operations_breakdown && costAnalysis.operations_breakdown.length > 0 && <>
                                <Divider>{t("auto.operations_cost_non_material")}</Divider>
                                <Alert type="info" showIcon style={{
            marginBottom: 8
          }} title={`Operations Total: ${(costAnalysis.operations_total_cost || 0).toFixed(2)} — These costs (labor, machine, overhead) are embedded in BOM cost and flow into COGS.`} />
                                <Table dataSource={costAnalysis.operations_breakdown} rowKey="id" pagination={false} size="small" columns={[{
            title: t("auto.operation"),
            dataIndex: 'operation_name',
            key: 'operation_name'
          }, {
            title: t("auto.type"),
            dataIndex: 'cost_type',
            key: 'cost_type',
            render: v => <Tag color={v === 'MACHINE' ? 'blue' : v === 'LABOR' ? 'green' : 'orange'}>{v}</Tag>
          }, {
            title: t("auto.bom"),
            dataIndex: 'bom_name',
            key: 'bom_name'
          }, {
            title: t("auto.unit_cost"),
            dataIndex: 'effective_unit_cost',
            key: 'euc',
            render: v => Number(v || 0).toFixed(2)
          }, {
            title: t("auto.total_cost"),
            dataIndex: 'total_cost',
            key: 'tc',
            render: v => <Text strong>{Number(v || 0).toFixed(2)}</Text>
          }]} />
                            </>}

                        <Divider>{t("auto.actual_material_consumption")}</Divider>
                        <Table dataSource={costAnalysis.actual_consumption || []} rowKey="material_id" pagination={false} size="small" columns={[{
          title: t("auto.material"),
          dataIndex: 'material_name',
          key: 'material_name'
        }, {
          title: t("auto.issued_qty"),
          dataIndex: 'total_issued',
          key: 'total_issued',
          render: (v, r) => `${Number(v || 0).toFixed(2)} ${r.stock_unit || ''}`
        }, {
          title: t("auto.avg_unit_cost"),
          dataIndex: 'avg_unit_cost',
          key: 'avg_unit_cost',
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.actual_cost"),
          dataIndex: 'actual_cost',
          key: 'actual_cost',
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.bom_est_cost"),
          dataIndex: 'bom_est_cost',
          key: 'bom_est_cost',
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.variance"),
          dataIndex: 'line_variance',
          key: 'line_variance',
          render: v => <Text style={{
            color: v > 0 ? '#ff4d4f' : '#52c41a'
          }}>{Number(v || 0).toFixed(2)}</Text>
        }]} />

                        <Alert type="info" showIcon style={{
          marginTop: 16
        }} title={t("auto.accounting_hint")} description={t("auto.bom_estimated_cost_includes_ma")} />
                    </div>}
            </Modal>
        </div>;
};
export default SalesInvoices;