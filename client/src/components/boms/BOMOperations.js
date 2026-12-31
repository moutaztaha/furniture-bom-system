import { useLocalization } from "../../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, message, Tag, Tooltip, Alert, Divider, Popconfirm, Row, Col, Statistic, Card } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ToolOutlined, DollarOutlined, ClockCircleOutlined } from '@ant-design/icons';
const {
  Text
} = Typography;
const {
  Option
} = Select;
const ACCOUNTING_HINTS = {
  LABOR: 'Debit: Direct Labor (6200) → embedded in BOM cost → COGS when invoice posted',
  MACHINE: 'Debit: Mfg Overhead (6300) → tagged to machine cost center → COGS',
  OVERHEAD: 'Debit: Mfg Overhead (6300) → allocated across production → COGS'
};
const BOMOperations = ({
  bomId
}) => {
  const {
    t
  } = useLocalization();
  const [operations, setOperations] = useState([]);
  const [totalCost, setTotalCost] = useState(0);
  const [machines, setMachines] = useState([]);
  const [costCenters, setCostCenters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingOp, setEditingOp] = useState(null);
  const [form] = Form.useForm();
  const loadOperations = useCallback(async () => {
    if (!bomId) return;
    try {
      setLoading(true);
      const res = await fetch(`/api/boms/${bomId}/operations`);
      const data = await res.json();
      setOperations(data.operations || []);
      setTotalCost(data.total_operations_cost || 0);
    } catch (e) {
      console.error('Failed to load operations', e);
    } finally {
      setLoading(false);
    }
  }, [bomId]);
  const loadMachinesAndCC = useCallback(async () => {
    try {
      const [mRes, ccRes] = await Promise.all([fetch('/api/cost-centers/machines/all'), fetch('/api/cost-centers')]);
      const mData = await mRes.json();
      const ccData = await ccRes.json();
      setMachines(Array.isArray(mData) ? mData : []);
      setCostCenters(Array.isArray(ccData) ? ccData : []);
    } catch (e) {/* optional data */ }
  }, []);
  useEffect(() => {
    loadOperations();
    loadMachinesAndCC();
  }, [loadOperations, loadMachinesAndCC]);
  const handleSave = async values => {
    try {
      const url = editingOp ? `/api/boms/${bomId}/operations/${editingOp.id}` : `/api/boms/${bomId}/operations`;
      const method = editingOp ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(editingOp ? 'Operation updated' : 'Operation added');
      setModalVisible(false);
      setEditingOp(null);
      form.resetFields();
      loadOperations();
    } catch (e) {
      message.error(e.message);
    }
  };
  const handleDelete = async opId => {
    try {
      const res = await fetch(`/api/boms/${bomId}/operations/${opId}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed');
      message.success('Deleted');
      loadOperations();
    } catch (e) {
      message.error(e.message);
    }
  };
  const columns = [{
    title: t("auto.operation"),
    dataIndex: 'operation_name',
    key: 'name',
    render: v => <Text strong>{v}</Text>
  }, {
    title: t("auto.type"),
    dataIndex: 'cost_type',
    key: 'type',
    width: 100,
    render: v => <Tag color={v === 'MACHINE' ? 'blue' : v === 'LABOR' ? 'green' : 'orange'}>{v}</Tag>
  }, {
    title: t("auto.time_min"),
    dataIndex: 'time_minutes',
    key: 'time',
    width: 90,
    render: v => v ? <span><ClockCircleOutlined /> {v}</span> : '-'
  }, {
    title: t("auto.rate_hr"),
    dataIndex: 'rate_per_hour',
    key: 'rate',
    width: 80,
    render: v => v ? Number(v).toFixed(2) : '-'
  }, {
    title: t("auto.unit_cost"),
    dataIndex: 'cost_per_unit',
    key: 'cpu',
    width: 90,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.effective_cost"),
    dataIndex: 'effective_cost',
    key: 'ec',
    width: 110,
    render: v => <Text strong style={{
      color: '#1890ff'
    }}>{Number(v || 0).toFixed(2)}</Text>
  }, {
    title: t("auto.machine"),
    dataIndex: 'machine_name',
    key: 'machine',
    width: 120,
    render: v => v || '-'
  }, {
    title: t("auto.accounting"),
    dataIndex: 'accounting_hint',
    key: 'hint',
    ellipsis: true,
    width: 200,
    render: v => <Tooltip title={v}><Text type="secondary" style={{
      fontSize: 11
    }}>{v}</Text></Tooltip>
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 100,
    render: (_, r) => {
      return <Space>
        <Button size="small" icon={<EditOutlined />} onClick={() => {
          setEditingOp(r);
          form.setFieldsValue({
            operation_name: r.operation_name,
            cost_type: r.cost_type,
            cost_per_unit: r.cost_per_unit,
            time_minutes: r.time_minutes,
            rate_per_hour: r.rate_per_hour,
            machine_name: r.machine_name,
            machine_id: r.machine_id,
            cost_center_id: r.cost_center_id,
            notes: r.notes,
            sort_order: r.sort_order
          });
          setModalVisible(true);
        }} />
        <Popconfirm title={t("auto.delete_this_operation")} onConfirm={() => handleDelete(r.id)}>
          <Button size="small" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }];
  if (!bomId) return null;
  return <div style={{
    marginTop: 16
  }}>
    <Divider />
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12
    }}>
      <Space>
        <ToolOutlined style={{
          fontSize: 18
        }} />
        <Text strong style={{
          fontSize: 16
        }}>{t("auto.operations_non_material_costs")}</Text>
        <Tag color="blue">{operations.length}{t("auto.ops")}</Tag>
        <Tag color="green" icon={<DollarOutlined />}>{t("auto.total_1")}{totalCost.toFixed(2)}</Tag>
      </Space>
      <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => {
        setEditingOp(null);
        form.resetFields();
        form.setFieldsValue({
          cost_type: 'LABOR'
        });
        setModalVisible(true);
      }}>{t("auto.add_operation")}</Button>
    </div>

    <Table dataSource={operations} rowKey="id" loading={loading} columns={columns} pagination={false} size="small" scroll={{
      x: 900
    }} />

    <Alert type="info" showIcon style={{
      marginTop: 8
    }} title={t("auto.these_costs_are_not_issued_fro")} />

    {/* Add/Edit Operation Modal */}
    <Modal title={editingOp ? 'Edit Operation' : 'Add Operation'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingOp(null);
    }} footer={null} width={600}>
      <Form form={form} layout="vertical" onFinish={handleSave}>
        <Row gutter={16}>
          <Col span={16}>
            <Form.Item name="operation_name" label={t("auto.operation_name")} rules={[{
              required: true
            }]}>
              <Input placeholder={t("auto.e_g_cnc_drilling_edge_banding")} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="cost_type" label={t("auto.type")} initialValue="LABOR">
              <Select>
                <Option value="LABOR">{t("auto.labor")}</Option>
                <Option value="MACHINE">{t("auto.machine")}</Option>
                <Option value="OVERHEAD">{t("auto.overhead")}</Option>
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="cost_per_unit" label={t("auto.cost_per_unit")}>
              <InputNumber style={{
                width: '100%'
              }} min={0} precision={2} placeholder={t("auto.fixed_cost")} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="time_minutes" label={t("auto.time_minutes")}>
              <InputNumber style={{
                width: '100%'
              }} min={0} placeholder={t("auto.e_g_30")} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="rate_per_hour" label={t("auto.rate_per_hour")}>
              <InputNumber style={{
                width: '100%'
              }} min={0} precision={2} placeholder={t("auto.e_g_150")} />
            </Form.Item>
          </Col>
        </Row>
        <Alert type="info" showIcon style={{
          marginBottom: 16
        }} title={t("auto.cost_time_minutes_60_rate_per")} />
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="machine_id" label={t("auto.machine_optional")}>
              <Select placeholder={t("auto.link_to_machine")} allowClear showSearch filterOption={(i, o) => (o?.children || '').toString().toLowerCase().includes(i.toLowerCase())}>
                {machines.map(m => <Option key={m.id} value={m.id}>{m.code} — {m.name}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="cost_center_id" label={t("auto.cost_center_optional")}>
              <Select placeholder={t("auto.link_to_cost_center")} allowClear>
                {costCenters.map(cc => <Option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</Option>)}
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="notes" label={t("auto.notes")}>
          <Input.TextArea rows={2} placeholder={t("auto.optional_notes")} />
        </Form.Item>
        <Form.Item name="sort_order" label={t("auto.sort_order")} initialValue={0}>
          <InputNumber style={{
            width: '100%'
          }} min={0} />
        </Form.Item>

        <Alert type="info" showIcon style={{
          marginBottom: 16
        }} title={t("auto.accounting_hint")} description={<div style={{
          whiteSpace: 'pre-line'
        }}>
          {ACCOUNTING_HINTS.LABOR}{'\n'}{ACCOUNTING_HINTS.MACHINE}{'\n'}{ACCOUNTING_HINTS.OVERHEAD}
        </div>} />

        <Form.Item style={{
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => setModalVisible(false)}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">{editingOp ? 'Update' : 'Add'}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default BOMOperations;