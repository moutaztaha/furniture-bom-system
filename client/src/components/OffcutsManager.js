import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, Popconfirm, message, Row, Col, Statistic, Tabs, Switch, Alert } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, ScissorOutlined, WarningOutlined, CheckCircleOutlined } from '@ant-design/icons';
import api from '../services/api';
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
const OffcutsManager = () => {
  const {
    t
  } = useLocalization();
  const [offcuts, setOffcuts] = useState([]);
  const [defects, setDefects] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(false);
  const [offcutModalVisible, setOffcutModalVisible] = useState(false);
  const [defectModalVisible, setDefectModalVisible] = useState(false);
  const [activeTab, setActiveTab] = useState('offcuts');
  const [form] = Form.useForm();

  // Fetch data
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [offcutsRes, defectsRes, materialsRes] = await Promise.all([api.get('/offcuts/offcuts'), api.get('/offcuts/defects'), api.get('/materials')]);
      setOffcuts(offcutsRes.data || []);
      setDefects(defectsRes.data || []);
      const mats = materialsRes.data?.data || materialsRes.data || [];
      setMaterials(Array.isArray(mats) ? mats : []);
    } catch (error) {
      console.error('Error fetching data:', error);
      message.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handle offcut creation
  const handleOffcutSubmit = async values => {
    try {
      await api.post('/offcuts/offcuts', values);
      message.success('Offcut saved');
      setOffcutModalVisible(false);
      form.resetFields();
      fetchData();
    } catch (error) {
      message.error('Failed to save offcut');
    }
  };

  // Handle defect creation
  const handleDefectSubmit = async values => {
    try {
      await api.post('/offcuts/defects', values);
      message.success('Defect zone recorded');
      setDefectModalVisible(false);
      form.resetFields();
      fetchData();
    } catch (error) {
      message.error('Failed to save defect zone');
    }
  };

  // Mark offcut as used
  const handleUseOffcut = async id => {
    try {
      await api.put(`/offcuts/offcuts/${id}/use`);
      message.success('Offcut marked as used');
      fetchData();
    } catch (error) {
      message.error('Failed to update offcut');
    }
  };

  // Delete offcut
  const handleDeleteOffcut = async id => {
    try {
      await api.delete(`/offcuts/offcuts/${id}`);
      message.success('Offcut deleted');
      fetchData();
    } catch (error) {
      message.error('Failed to delete offcut');
    }
  };

  // Deactivate defect
  const handleDeactivateDefect = async id => {
    try {
      await api.put(`/offcuts/defects/${id}/deactivate`);
      message.success('Defect zone deactivated');
      fetchData();
    } catch (error) {
      message.error('Failed to deactivate defect');
    }
  };

  // Stats
  const availableOffcuts = offcuts.filter(o => o.is_available).length;
  const totalArea = offcuts.filter(o => o.is_available).reduce((sum, o) => sum + o.width_mm * o.height_mm / 1000000, 0);
  const activeDefects = defects.filter(d => d.is_active).length;
  const offcutColumns = [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material',
    render: (name, record) => name || `Material #${record.material_id}`
  }, {
    title: t("auto.dimensions_mm"),
    key: 'dimensions',
    render: (_, record) => `${record.width_mm} × ${record.height_mm}`
  }, {
    title: t("auto.area_m"),
    key: 'area',
    render: (_, record) => (record.width_mm * record.height_mm / 1000000).toFixed(3)
  }, {
    title: t("auto.location"),
    dataIndex: 'location',
    key: 'location',
    render: loc => loc || '-'
  }, {
    title: t("auto.source_job"),
    dataIndex: 'source_job_id',
    key: 'source',
    render: id => id ? `#${id}` : '-'
  }, {
    title: t("auto.status"),
    dataIndex: 'is_available',
    key: 'status',
    render: available => {
      return available ? <Tag color="green" icon={<CheckCircleOutlined />}>{t("auto.available")}</Tag> : <Tag color="default">{t("auto.used")}</Tag>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
                    {record.is_available && <Popconfirm title={t("auto.mark_as_used")} onConfirm={() => handleUseOffcut(record.id)}>
                            <Button size="small">{t("auto.use")}</Button>
                        </Popconfirm>}
                    <Popconfirm title={t("auto.delete_this_offcut")} onConfirm={() => handleDeleteOffcut(record.id)}>
                        <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>;
    }
  }];
  const defectColumns = [{
    title: t("auto.sheet_type"),
    dataIndex: 'sheet_type',
    key: 'sheet_type'
  }, {
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material',
    render: (name, record) => name || `Material #${record.material_id}`
  }, {
    title: t("auto.position_mm"),
    key: 'position',
    render: (_, record) => `X: ${record.x_mm}, Y: ${record.y_mm}`
  }, {
    title: t("auto.size_mm"),
    key: 'size',
    render: (_, record) => `${record.width_mm} × ${record.height_mm}`
  }, {
    title: t("auto.severity"),
    dataIndex: 'severity',
    key: 'severity',
    render: sev => {
      const color = sev === 'high' ? 'red' : sev === 'medium' ? 'orange' : 'yellow';
      return <Tag color={color}>{(sev || 'low').toUpperCase()}</Tag>;
    }
  }, {
    title: t("auto.status"),
    dataIndex: 'is_active',
    key: 'status',
    render: active => {
      return active ? <Tag color="red" icon={<WarningOutlined />}>{t("auto.active")}</Tag> : <Tag color="default">{t("auto.resolved")}</Tag>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
                    {record.is_active && <Popconfirm title={t("auto.mark_as_resolved")} onConfirm={() => handleDeactivateDefect(record.id)}>
                            <Button size="small">{t("auto.resolve")}</Button>
                        </Popconfirm>}
                </Space>;
    }
  }];
  const tabItems = [{
    key: 'offcuts',
    label: <Space>
                    <ScissorOutlined />{t("auto.offcuts_remnants")}{availableOffcuts})
                </Space>,
    children: <>
                    <Alert title={t("auto.manage_sheet_remnants_from_nes")} type="info" showIcon style={{
        marginBottom: 16
      }} />
                    <Table columns={offcutColumns} dataSource={offcuts} rowKey="id" loading={loading} pagination={{
        pageSize: 10
      }} />
                </>
  }, {
    key: 'defects',
    label: <Space>
                    <WarningOutlined />{t("auto.defect_zones")}{activeDefects})
                </Space>,
    children: <>
                    <Alert title={t("auto.track_defect_zones_on_sheets_t")} type="warning" showIcon style={{
        marginBottom: 16
      }} />
                    <Table columns={defectColumns} dataSource={defects} rowKey="id" loading={loading} pagination={{
        pageSize: 10
      }} />
                </>
  }];
  return <div style={{
    padding: '24px'
  }}>
            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.available_offcuts")} value={availableOffcuts} prefix={<ScissorOutlined />} styles={{
            content: {
              color: '#52c41a'
            }
          }} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.total_available_area")} value={totalArea.toFixed(2)} suffix={t("auto.m_1")} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.active_defects")} value={activeDefects} prefix={<WarningOutlined />} styles={{
            content: {
              color: activeDefects > 0 ? '#ff4d4f' : '#52c41a'
            }
          }} />
                    </Card>
                </Col>
            </Row>

            <Card title={t("auto.offcuts_defect_zones_managemen")} extra={<Space>
                        <Button icon={<ReloadOutlined />} onClick={fetchData}>{t("auto.refresh")}</Button>
                        {activeTab === 'offcuts' && <Button type="primary" icon={<PlusOutlined />} onClick={() => setOffcutModalVisible(true)}>{t("auto.add_offcut")}</Button>}
                        {activeTab === 'defects' && <Button type="primary" icon={<PlusOutlined />} onClick={() => setDefectModalVisible(true)}>{t("auto.add_defect_zone")}</Button>}
                    </Space>}>
                <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
            </Card>

            {/* Offcut Modal */}
            <Modal title={t("auto.add_offcut")} open={offcutModalVisible} onCancel={() => {
      setOffcutModalVisible(false);
      form.resetFields();
    }} footer={null}>
                <Form form={form} layout="vertical" onFinish={handleOffcutSubmit}>
                    <Form.Item name="material_id" label={t("auto.material")} rules={[{
          required: true
        }]}>
                        <Select placeholder={t("auto.select_material")} showSearch optionFilterProp="children">
                            {materials.map(m => <Option key={m.id} value={m.id}>{m.name}</Option>)}
                        </Select>
                    </Form.Item>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="width_mm" label={t("auto.width_mm")} rules={[{
              required: true
            }]}>
                                <InputNumber min={1} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="height_mm" label={t("auto.height_mm")} rules={[{
              required: true
            }]}>
                                <InputNumber min={1} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                    </Row>
                    <Form.Item name="location" label={t("auto.storage_location")}>
                        <Input placeholder={t("auto.e_g_rack_a_shelf_3")} />
                    </Form.Item>
                    <Form.Item name="notes" label={t("auto.notes")}>
                        <TextArea rows={2} />
                    </Form.Item>
                    <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setOffcutModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.save_offcut")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Defect Modal */}
            <Modal title={t("auto.add_defect_zone")} open={defectModalVisible} onCancel={() => {
      setDefectModalVisible(false);
      form.resetFields();
    }} footer={null}>
                <Form form={form} layout="vertical" onFinish={handleDefectSubmit}>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="sheet_type" label={t("auto.sheet_type")} rules={[{
              required: true
            }]}>
                                <Input placeholder={t("auto.e_g_mdf_plywood")} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="material_id" label={t("auto.material")}>
                                <Select placeholder={t("auto.select_material")} allowClear>
                                    {materials.map(m => <Option key={m.id} value={m.id}>{m.name}</Option>)}
                                </Select>
                            </Form.Item>
                        </Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="x_mm" label={t("auto.x_position_mm")} rules={[{
              required: true
            }]}>
                                <InputNumber min={0} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="y_mm" label={t("auto.y_position_mm")} rules={[{
              required: true
            }]}>
                                <InputNumber min={0} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                    </Row>
                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="width_mm" label={t("auto.width_mm")} rules={[{
              required: true
            }]}>
                                <InputNumber min={1} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="height_mm" label={t("auto.height_mm")} rules={[{
              required: true
            }]}>
                                <InputNumber min={1} style={{
                width: '100%'
              }} />
                            </Form.Item>
                        </Col>
                    </Row>
                    <Form.Item name="severity" label={t("auto.severity")}>
                        <Select defaultValue="low">
                            <Option value="low">{t("auto.low")}</Option>
                            <Option value="medium">{t("auto.medium")}</Option>
                            <Option value="high">{t("auto.high")}</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="notes" label={t("auto.notes")}>
                        <TextArea rows={2} placeholder={t("auto.describe_the_defect")} />
                    </Form.Item>
                    <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setDefectModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.save_defect_zone")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
};
export default OffcutsManager;