import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, message, Card, Row, Col, Statistic, Tag, Tooltip, Tabs, Divider, Alert, Descriptions, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ToolOutlined, BarChartOutlined, SettingOutlined, BankOutlined } from '@ant-design/icons';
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
const CostCentersPage = () => {
  const {
    t
  } = useLocalization();
  const [costCenters, setCostCenters] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [ccModalVisible, setCcModalVisible] = useState(false);
  const [machineModalVisible, setMachineModalVisible] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [editingCC, setEditingCC] = useState(null);
  const [editingMachine, setEditingMachine] = useState(null);
  const [costReport, setCostReport] = useState(null);
  const [ccForm] = Form.useForm();
  const [machineForm] = Form.useForm();
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [ccRes, mRes] = await Promise.all([fetch('/api/cost-centers'), fetch('/api/cost-centers/machines/all')]);
      const ccData = await ccRes.json();
      const mData = await mRes.json();
      setCostCenters(Array.isArray(ccData) ? ccData : []);
      setMachines(Array.isArray(mData) ? mData : []);
    } catch (e) {
      message.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadData();
  }, [loadData]);

  // --- COST CENTER CRUD ---
  const handleSaveCC = async values => {
    try {
      const url = editingCC ? `/api/cost-centers/${editingCC.id}` : '/api/cost-centers';
      const method = editingCC ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(editingCC ? 'Cost center updated' : 'Cost center created');
      setCcModalVisible(false);
      setEditingCC(null);
      ccForm.resetFields();
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };
  const handleDeleteCC = async id => {
    try {
      const res = await fetch(`/api/cost-centers/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Deleted');
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // --- MACHINE CRUD ---
  const handleSaveMachine = async values => {
    try {
      const url = editingMachine ? `/api/cost-centers/machines/${editingMachine.id}` : '/api/cost-centers/machines';
      const method = editingMachine ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(editingMachine ? 'Machine updated' : 'Machine created');
      setMachineModalVisible(false);
      setEditingMachine(null);
      machineForm.resetFields();
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };
  const handleDeleteMachine = async id => {
    try {
      const res = await fetch(`/api/cost-centers/machines/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success('Deleted');
      loadData();
    } catch (e) {
      message.error(e.message);
    }
  };

  // --- COST REPORT ---
  const handleCostReport = async machineId => {
    try {
      const res = await fetch(`/api/cost-centers/machines/${machineId}/cost-report`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setCostReport(data);
      setReportModalVisible(true);
    } catch (e) {
      message.error(e.message);
    }
  };
  const ccColumns = [{
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code',
    render: v => <Tag color="blue">{v}</Tag>
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name',
    render: v => <Text strong>{v}</Text>
  }, {
    title: t("auto.type"),
    dataIndex: 'type',
    key: 'type',
    render: v => <Tag color={v === 'PRODUCTION' ? 'green' : 'orange'}>{v}</Tag>
  }, {
    title: t("auto.machines"),
    dataIndex: 'machine_count',
    key: 'machine_count',
    render: v => v || 0
  }, {
    title: t("auto.active"),
    dataIndex: 'is_active',
    key: 'is_active',
    render: v => {
      return v ? <Tag color="green">{t("auto.yes")}</Tag> : <Tag color="red">{t("auto.no")}</Tag>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 200,
    render: (_, r) => {
      return <Space>
                    <Button size="small" icon={<EditOutlined />} onClick={() => {
          setEditingCC(r);
          ccForm.setFieldsValue(r);
          setCcModalVisible(true);
        }} />
                    <Popconfirm title={t("auto.delete_this_cost_center")} onConfirm={() => handleDeleteCC(r.id)}>
                        <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>;
    }
  }];
  const machineColumns = [{
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code',
    render: v => <Tag color="purple">{v}</Tag>
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name',
    render: v => <Text strong>{v}</Text>
  }, {
    title: t("auto.cost_center"),
    dataIndex: 'cost_center_code',
    key: 'cost_center_code',
    render: (v, r) => {
      return v ? <Tag color="blue">{v} — {r.cost_center_name}</Tag> : <Tag>{t("auto.unassigned")}</Tag>;
    }
  }, {
    title: t("auto.type"),
    dataIndex: 'machine_type',
    key: 'machine_type'
  }, {
    title: t("auto.rate_hr"),
    dataIndex: 'hourly_rate',
    key: 'hourly_rate',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: v => <Tag color={v === 'ACTIVE' ? 'green' : 'red'}>{v}</Tag>
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 250,
    render: (_, r) => {
      return <Space>
                    <Tooltip title={t("auto.cost_report")}><Button size="small" icon={<BarChartOutlined />} onClick={() => handleCostReport(r.id)} /></Tooltip>
                    <Button size="small" icon={<EditOutlined />} onClick={() => {
          setEditingMachine(r);
          machineForm.setFieldsValue(r);
          setMachineModalVisible(true);
        }} />
                    <Popconfirm title={t("auto.delete_this_machine")} onConfirm={() => handleDeleteMachine(r.id)}>
                        <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>;
    }
  }];
  return <div>
            <div style={{
      marginBottom: 24
    }}>
                <Title level={2}><BankOutlined />{t("auto.cost_centers_machines")}</Title>
                <Text type="secondary">{t("auto.manage_cost_centers_register_m")}</Text>
            </div>

            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.cost_centers")} value={costCenters.length} prefix={<BankOutlined />} /></Card></Col>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.machines")} value={machines.length} prefix={<ToolOutlined />} /></Card></Col>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.active")} value={machines.filter(m => m.status === 'ACTIVE').length} styles={{
            content: {
              color: '#52c41a'
            }
          }} /></Card></Col>
                <Col xs={12} sm={6}><Card><Statistic title={t("auto.production_cc")} value={costCenters.filter(c => c.type === 'PRODUCTION').length} /></Card></Col>
            </Row>

            <Tabs defaultActiveKey="cc" items={[{
      key: 'cc',
      label: t("auto.cost_centers"),
      children: <div>
                            <Button type="primary" icon={<PlusOutlined />} style={{
          marginBottom: 16
        }} onClick={() => {
          setEditingCC(null);
          ccForm.resetFields();
          setCcModalVisible(true);
        }}>{t("auto.add_cost_center")}</Button>
                            <Table columns={ccColumns} dataSource={costCenters} rowKey="id" loading={loading} pagination={{
          pageSize: 10
        }} scroll={{
          x: 700
        }} />
                        </div>
    }, {
      key: 'machines',
      label: t("auto.machines"),
      children: <div>
                            <Button type="primary" icon={<PlusOutlined />} style={{
          marginBottom: 16
        }} onClick={() => {
          setEditingMachine(null);
          machineForm.resetFields();
          setMachineModalVisible(true);
        }}>{t("auto.add_machine")}</Button>
                            <Table columns={machineColumns} dataSource={machines} rowKey="id" loading={loading} pagination={{
          pageSize: 10
        }} scroll={{
          x: 900
        }} />
                            <Alert type="info" showIcon style={{
          marginTop: 16
        }} title={t("auto.accounting_hints")} description={t("auto.each_machine_is_linked_to_a_co")} />
                        </div>
    }]} />

            {/* CC Modal */}
            <Modal title={editingCC ? 'Edit Cost Center' : 'Add Cost Center'} open={ccModalVisible} onCancel={() => {
      setCcModalVisible(false);
      setEditingCC(null);
    }} footer={null} width={500}>
                <Form form={ccForm} layout="vertical" onFinish={handleSaveCC}>
                    <Form.Item name="code" label={t("auto.code")} rules={[{
          required: true
        }]}><Input placeholder={t("auto.cc_cnc")} /></Form.Item>
                    <Form.Item name="name" label={t("auto.name")} rules={[{
          required: true
        }]}><Input placeholder={t("auto.cnc_machine_center")} /></Form.Item>
                    <Form.Item name="type" label={t("auto.type")} initialValue="PRODUCTION">
                        <Select>
                            <Option value="PRODUCTION">{t("auto.production")}</Option>
                            <Option value="ADMIN">{t("auto.administration")}</Option>
                            <Option value="SALES">{t("auto.sales")}</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="description" label={t("auto.description")}><TextArea rows={2} /></Form.Item>
                    <Form.Item style={{
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setCcModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{editingCC ? 'Update' : 'Create'}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Machine Modal */}
            <Modal title={editingMachine ? 'Edit Machine' : 'Add Machine'} open={machineModalVisible} onCancel={() => {
      setMachineModalVisible(false);
      setEditingMachine(null);
    }} footer={null} width={600}>
                <Form form={machineForm} layout="vertical" onFinish={handleSaveMachine}>
                    <Row gutter={16}>
                        <Col span={12}><Form.Item name="code" label={t("auto.code")} rules={[{
              required: true
            }]}><Input placeholder={t("auto.mch_cnc01")} /></Form.Item></Col>
                        <Col span={12}><Form.Item name="name" label={t("auto.name")} rules={[{
              required: true
            }]}><Input placeholder={t("auto.cnc_router")} /></Form.Item></Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="cost_center_id" label={t("auto.cost_center")}>
                                <Select placeholder={t("auto.select")} allowClear>
                                    {costCenters.map(cc => <Option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</Option>)}
                                </Select>
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="machine_type" label={t("auto.type")}><Input placeholder={t("auto.cnc_table_saw_edge_banding")} /></Form.Item>
                        </Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={12}><Form.Item name="hourly_rate" label={t("auto.hourly_rate")}><InputNumber style={{
                width: '100%'
              }} min={0} /></Form.Item></Col>
                        <Col span={12}><Form.Item name="location" label={t("auto.location")}><Input placeholder={t("auto.workshop_floor_1")} /></Form.Item></Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={12}><Form.Item name="purchase_cost" label={t("auto.purchase_cost")}><InputNumber style={{
                width: '100%'
              }} min={0} /></Form.Item></Col>
                        <Col span={12}><Form.Item name="depreciation_rate" label={t("auto.depreciation_rate")}><InputNumber style={{
                width: '100%'
              }} min={0} max={1} step={0.01} /></Form.Item></Col>
                    </Row>
                    <Form.Item name="description" label={t("auto.description")}><TextArea rows={2} /></Form.Item>
                    <Form.Item style={{
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setMachineModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{editingMachine ? 'Update' : 'Create'}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Cost Report Modal */}
            <Modal title={<span><BarChartOutlined />{t("auto.machine_cost_report")}{costReport?.machine?.name}</span>} open={reportModalVisible} onCancel={() => setReportModalVisible(false)} footer={<Button onClick={() => setReportModalVisible(false)}>{t("auto.close")}</Button>} width={700}>
                {costReport && <div>
                        <Descriptions bordered column={2} size="small" style={{
          marginBottom: 16
        }}>
                            <Descriptions.Item label={t("auto.machine")}>{costReport.machine.name}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.cost_center")}>{costReport.machine.cost_center || '-'}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.hourly_rate")}>{costReport.machine.hourly_rate}{t("auto._hr")}</Descriptions.Item>
                            <Descriptions.Item label={t("auto.period")}>{costReport.period.from} → {costReport.period.to}</Descriptions.Item>
                        </Descriptions>

                        <Row gutter={[16, 16]} style={{
          marginBottom: 16
        }}>
                            <Col span={6}><Card size="small"><Statistic title={t("auto.direct_cost")} value={costReport.direct_production_cost} precision={2} styles={{
                content: {
                  color: '#1890ff'
                }
              }} /></Card></Col>
                            <Col span={6}><Card size="small"><Statistic title={t("auto.tools_cost")} value={costReport.consumable_tools_cost} precision={2} styles={{
                content: {
                  color: '#faad14'
                }
              }} /></Card></Col>
                            <Col span={6}><Card size="small"><Statistic title={t("auto.maintenance")} value={costReport.maintenance_cost} precision={2} styles={{
                content: {
                  color: '#ff4d4f'
                }
              }} /></Card></Col>
                            <Col span={6}><Card size="small"><Statistic title={t("auto.total_3")} value={costReport.total_machine_cost} precision={2} styles={{
                content: {
                  color: '#52c41a',
                  fontWeight: 'bold'
                }
              }} /></Card></Col>
                        </Row>

                        <Alert type="info" showIcon title={t("auto.accounting_hints")} description={<div style={{
          whiteSpace: 'pre-line'
        }}>
                                    {costReport.accounting_hints?.direct_production}{'\n'}
                                    {costReport.accounting_hints?.consumable_tools}{'\n'}
                                    {costReport.accounting_hints?.maintenance}{'\n'}
                                    {costReport.accounting_hints?.depreciation}
                                </div>} />
                    </div>}
            </Modal>
        </div>;
};
export default CostCentersPage;