import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, message, Card, Row, Col, Statistic, Tag, Tooltip, Drawer, Divider, Alert, Descriptions, Popconfirm, Steps } from 'antd';
import { PlusOutlined, EditOutlined, EyeOutlined, CheckCircleOutlined, SendOutlined, InboxOutlined, FileTextOutlined, DollarOutlined, ToolOutlined } from '@ant-design/icons';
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
const MaterialRequisitionsPage = () => {
  const {
    t
  } = useLocalization();
  const [requisitions, setRequisitions] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [orders, setOrders] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [addItemModalVisible, setAddItemModalVisible] = useState(false);
  const [selectedReq, setSelectedReq] = useState(null);
  const [reqItems, setReqItems] = useState([]);
  const [createForm] = Form.useForm();
  const [itemForm] = Form.useForm();
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [reqRes, matRes, ordRes, ccRes] = await Promise.all([fetch('/api/material-requisitions'), fetch('/api/materials'), fetch('/api/orders'), fetch('/api/cost-centers')]);
      const reqData = await reqRes.json();
      const matData = await matRes.json();
      const ordData = await ordRes.json();
      let ccData = [];
      try {
        ccData = await ccRes.json();
      } catch (e) {}
      setRequisitions(Array.isArray(reqData) ? reqData : reqData?.data || []);
      const rawMat = Array.isArray(matData) ? matData : matData?.data || [];
      setMaterials(rawMat);
      setOrders(Array.isArray(ordData) ? ordData : ordData?.data || []);
      setCostCenters(Array.isArray(ccData) ? ccData : []);
    } catch (e) {
      message.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Create requisition
  const handleCreate = async values => {
    try {
      const res = await fetch('/api/material-requisitions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(`Requisition ${data.requisition_no} created`);
      setCreateModalVisible(false);
      createForm.resetFields();
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // Submit requisition
  const handleSubmit = async id => {
    try {
      const res = await fetch(`/api/material-requisitions/${id}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Submitted for approval');
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // Approve requisition
  const handleApprove = async id => {
    try {
      const res = await fetch(`/api/material-requisitions/${id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Approved');
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // Issue materials
  const handleIssue = async id => {
    try {
      const res = await fetch(`/api/material-requisitions/${id}/issue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(`Materials issued! JE #${data.journal_entry_id || 'N/A'} created. Cost: ${data.total_issued_cost?.toFixed(2)}`);
      loadData();
      if (selectedReq?.id === id) handleViewDetails({
        id
      });
    } catch (e) {
      message.error(e.message);
    }
  };

  // View details
  const handleViewDetails = async req => {
    try {
      const res = await fetch(`/api/material-requisitions/${req.id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setSelectedReq(data);
      setReqItems(data.items || []);
      setDrawerVisible(true);
    } catch (e) {
      message.error(e.message);
    }
  };

  // Add item to requisition
  const handleAddItem = async values => {
    try {
      const res = await fetch(`/api/material-requisitions/${selectedReq.id}/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Item added');
      setAddItemModalVisible(false);
      itemForm.resetFields();
      handleViewDetails(selectedReq);
    } catch (e) {
      message.error(e.message);
    }
  };
  const statusColor = s => {
    const map = {
      DRAFT: 'default',
      SUBMITTED: 'orange',
      APPROVED: 'blue',
      ISSUED: 'green',
      PARTIAL: 'cyan',
      REJECTED: 'red',
      CANCELLED: 'red'
    };
    return map[s] || 'default';
  };
  const statusStep = s => {
    const map = {
      DRAFT: 0,
      SUBMITTED: 1,
      APPROVED: 2,
      ISSUED: 3,
      PARTIAL: 3
    };
    return map[s] || 0;
  };
  const columns = [{
    title: t("auto.req_1"),
    dataIndex: 'requisition_no',
    key: 'requisition_no',
    render: v => <Text strong>{v}</Text>
  }, {
    title: t("auto.order"),
    dataIndex: 'order_id',
    key: 'order_id',
    render: v => v ? `#${v}` : '-'
  }, {
    title: t("auto.date"),
    dataIndex: 'created_at',
    key: 'created_at',
    render: d => d ? new Date(d).toLocaleDateString() : '-'
  }, {
    title: t("auto.items"),
    dataIndex: 'item_count',
    key: 'item_count',
    render: v => <Tag color="blue">{v || 0}</Tag>
  }, {
    title: t("auto.total_cost"),
    dataIndex: 'total_cost',
    key: 'total_cost',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: s => <Tag color={statusColor(s)}>{s || 'DRAFT'}</Tag>,
    filters: ['DRAFT', 'SUBMITTED', 'APPROVED', 'ISSUED', 'PARTIAL'].map(v => ({
      text: v,
      value: v
    })),
    onFilter: (v, r) => r.status === v
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 300,
    render: (_, r) => {
      return <Space wrap>
                    <Tooltip title={t("auto.view")}><Button size="small" icon={<EyeOutlined />} onClick={() => handleViewDetails(r)} /></Tooltip>
                    {r.status === 'DRAFT' && <Tooltip title={t("auto.submit_for_approval")}>
                            <Popconfirm title={t("auto.submit_this_requisition")} onConfirm={() => handleSubmit(r.id)}>
                                <Button size="small" icon={<SendOutlined />}>{t("auto.submit")}</Button>
                            </Popconfirm>
                        </Tooltip>}
                    {r.status === 'SUBMITTED' && <Tooltip title={t("auto.approve")}>
                            <Popconfirm title={t("auto.approve_this_requisition")} onConfirm={() => handleApprove(r.id)}>
                                <Button size="small" type="primary" icon={<CheckCircleOutlined />}>{t("auto.approve")}</Button>
                            </Popconfirm>
                        </Tooltip>}
                    {r.status === 'APPROVED' && <Tooltip title={t("auto.issue_materials_create_je")}>
                            <Popconfirm title={t("auto.issue_materials_this_will_dedu")} onConfirm={() => handleIssue(r.id)}>
                                <Button size="small" type="primary" style={{
              background: '#52c41a',
              borderColor: '#52c41a'
            }} icon={<InboxOutlined />}>{t("auto.issue")}</Button>
                            </Popconfirm>
                        </Tooltip>}
                </Space>;
    }
  }];

  // Stats
  const draftCount = requisitions.filter(r => r.status === 'DRAFT').length;
  const pendingCount = requisitions.filter(r => r.status === 'SUBMITTED').length;
  const issuedCount = requisitions.filter(r => r.status === 'ISSUED' || r.status === 'PARTIAL').length;
  return <div>
            <div style={{
      marginBottom: 24
    }}>
                <Title level={2}><ToolOutlined />{t("auto.material_requisitions")}</Title>
                <Text type="secondary">{t("auto.track_material_requests_from_p")}</Text>
            </div>

            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.total")} value={requisitions.length} prefix={<FileTextOutlined />} /></Card></Col>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.draft")} value={draftCount} styles={{
            content: {
              color: '#faad14'
            }
          }} /></Card></Col>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.pending_approval")} value={pendingCount} styles={{
            content: {
              color: '#1890ff'
            }
          }} /></Card></Col>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.issued")} value={issuedCount} styles={{
            content: {
              color: '#52c41a'
            }
          }} /></Card></Col>
            </Row>

            <div style={{
      marginBottom: 16
    }}>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => {
        createForm.resetFields();
        setCreateModalVisible(true);
      }}>{t("auto.new_requisition")}</Button>
            </div>

            <Table columns={columns} dataSource={requisitions} rowKey="id" loading={loading} pagination={{
      pageSize: 10,
      showSizeChanger: true,
      showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`
    }} scroll={{
      x: 900
    }} />

            {/* Create Modal */}
            <Modal title={t("auto.new_material_requisition")} open={createModalVisible} onCancel={() => setCreateModalVisible(false)} footer={null} width={500}>
                <Form form={createForm} layout="vertical" onFinish={handleCreate}>
                    <Form.Item name="sales_order_id" label={t("auto.link_to_sales_order")}>
                        <Select placeholder={t("auto.select_order_optional")} allowClear showSearch filterOption={(input, option) => (option?.children || '').toString().toLowerCase().includes(input.toLowerCase())}>
                            {orders.map(o => <Option key={o.id} value={o.id}>#{o.id} — {o.customer_name}</Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item name="cost_center_id" label={t("auto.cost_center")}>
                        <Select placeholder={t("auto.select_cost_center_optional")} allowClear>
                            {costCenters.map(cc => <Option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item name="notes" label={t("auto.notes")}><TextArea rows={2} /></Form.Item>
                    <Form.Item style={{
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setCreateModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.create")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
                <Alert type="info" showIcon title={t("auto.workflow")} description={t("auto.create_add_items_submit_approv")} />
            </Modal>

            {/* Detail Drawer */}
            <Drawer title={`Requisition ${selectedReq?.requisition_no || ''}`} placement="right" size="large" onClose={() => setDrawerVisible(false)} open={drawerVisible} extra={<Space>
                        {selectedReq?.status === 'DRAFT' && <Button icon={<PlusOutlined />} onClick={() => {
        itemForm.resetFields();
        setAddItemModalVisible(true);
      }}>{t("auto.add_item")}</Button>}
                        {selectedReq?.status === 'DRAFT' && <Popconfirm title={t("auto.submit_1")} onConfirm={() => handleSubmit(selectedReq.id)}>
                                <Button icon={<SendOutlined />}>{t("auto.submit")}</Button>
                            </Popconfirm>}
                        {selectedReq?.status === 'SUBMITTED' && <Popconfirm title={t("auto.approve_1")} onConfirm={() => handleApprove(selectedReq.id)}>
                                <Button type="primary" icon={<CheckCircleOutlined />}>{t("auto.approve")}</Button>
                            </Popconfirm>}
                        {selectedReq?.status === 'APPROVED' && <Popconfirm title={t("auto.issue_materials")} onConfirm={() => handleIssue(selectedReq.id)}>
                                <Button type="primary" style={{
          background: '#52c41a',
          borderColor: '#52c41a'
        }} icon={<InboxOutlined />}>{t("auto.issue")}</Button>
                            </Popconfirm>}
                    </Space>}>
                {selectedReq && <div>
                        <Steps current={statusStep(selectedReq.status)} size="small" style={{
          marginBottom: 24
        }} items={[{
          title: t("auto.draft")
        }, {
          title: t("auto.submitted")
        }, {
          title: t("auto.approved")
        }, {
          title: t("auto.issued")
        }]} />

                        <Descriptions bordered column={2} size="small" style={{
          marginBottom: 16
        }}>
                            <Descriptions.Item label={t("auto.req")}>{selectedReq.requisition_no}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.status")}><Tag color={statusColor(selectedReq.status)}>{selectedReq.status}</Tag></Descriptions.Item>
                            <Descriptions.Item label={t("auto.order_1")}>{selectedReq.sales_order_id ? `#${selectedReq.sales_order_id}` : '-'}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.cost_center")}>{selectedReq.cost_center_id || '-'}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.notes")} span={2}>{selectedReq.notes || '-'}</Descriptions.Item>
                        </Descriptions>

                        <Alert type="info" showIcon style={{
          marginBottom: 16
        }} title={t("auto.accounting_hint")} description={selectedReq.status === 'ISSUED' || selectedReq.status === 'PARTIAL' ? 'JE Created:\n• Production materials → Debit WIP (1400) / Credit Raw Materials (1300)\n• Consumable tools → Debit Tools Exp (6310) / Credit Tools Inv (1320)\n• Maintenance → Debit Maint Exp (6400) / Credit Maint Inv (1330)\n• Lubricants & Oils → Debit Lub Exp (6320) / Credit Lub Inv (1340)\n• Cleaning → Debit Clean Exp (6330) / Credit Clean Inv (1350)' : 'No JE yet. Issue materials to auto-create journal entry based on material categories.'} />

                        <Divider>{t("auto.requisition_items")}</Divider>
                        <Table dataSource={reqItems} rowKey="id" pagination={false} size="small" columns={[{
          title: t("auto.material"),
          dataIndex: 'material_name',
          key: 'material_name',
          render: (v, r) => v || `Material #${r.material_id}`
        }, {
          title: t("auto.requested"),
          dataIndex: 'quantity',
          key: 'quantity'
        }, {
          title: t("auto.issued"),
          dataIndex: 'issued_qty',
          key: 'issued_qty',
          render: v => v || 0
        }, {
          title: t("auto.unit_cost"),
          dataIndex: 'unit_cost_at_issue',
          key: 'unit_cost_at_issue',
          render: v => v ? Number(v).toFixed(2) : '-'
        }, {
          title: t("auto.line_cost"),
          dataIndex: 'line_cost',
          key: 'line_cost',
          render: v => v ? Number(v).toFixed(2) : '-'
        }, {
          title: t("auto.status"),
          dataIndex: 'status',
          key: 'status',
          render: s => <Tag color={statusColor(s || 'DRAFT')}>{s || 'PENDING'}</Tag>
        }]} />
                    </div>}
            </Drawer>

            {/* Add Item Modal */}
            <Modal title={t("auto.add_item_to_requisition")} open={addItemModalVisible} onCancel={() => setAddItemModalVisible(false)} footer={null} width={500}>
                <Form form={itemForm} layout="vertical" onFinish={handleAddItem}>
                    <Form.Item name="material_id" label={t("auto.material")} rules={[{
          required: true,
          message: t("auto.select_a_material_1")
        }]}>
                        <Select placeholder={t("auto.select_material")} showSearch filterOption={(input, option) => (option?.children || '').toString().toLowerCase().includes(input.toLowerCase())}>
                            {materials.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.material_category || 'PRODUCTION'})</Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item name="quantity" label={t("auto.quantity")} rules={[{
          required: true,
          message: t("auto.enter_quantity_1")
        }]}>
                        <InputNumber style={{
            width: '100%'
          }} min={0.01} step={0.1} />
                    </Form.Item>
                    <Form.Item name="cost_center_id" label={t("auto.cost_center_for_this_item")}>
                        <Select placeholder={t("auto.inherit_from_requisition")} allowClear>
                            {costCenters.map(cc => <Option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item style={{
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setAddItemModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.add")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
};
export default MaterialRequisitionsPage;