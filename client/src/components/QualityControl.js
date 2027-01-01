import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Input, Select, InputNumber, message, Statistic, Row, Col, Tabs, Drawer, Checkbox, Progress, Divider, Popconfirm, Typography, Badge, Alert } from 'antd';
import { PlusOutlined, ReloadOutlined, CheckCircleOutlined, CloseCircleOutlined, WarningOutlined, BugOutlined, EyeOutlined, DeleteOutlined, ExperimentOutlined, SafetyOutlined, ToolOutlined } from '@ant-design/icons';
import api from '../services/api';
import dayjs from 'dayjs';
const {
  Option
} = Select;
const {
  TextArea
} = Input;
const DEFECT_TYPES = ['SCRATCH', 'DENT', 'CRACK', 'DIMENSIONAL', 'PAINT', 'MISSING_PART', 'OTHER'];
const {
  Title,
  Text
} = Typography;
const QualityControl = () => {
  const {
    t
  } = useLocalization();

  const severityConfig = {
    MINOR: {
      color: 'blue',
      label: t("auto.minor")
    },
    MAJOR: {
      color: 'orange',
      label: t("auto.major")
    },
    CRITICAL: {
      color: 'red',
      label: t("auto.critical")
    }
  };
  const resolutionConfig = {
    OPEN: {
      color: 'error',
      label: t("auto.open")
    },
    FIXED: {
      color: 'success',
      label: t("auto.fixed")
    },
    REWORKED: {
      color: 'processing',
      label: t("auto.reworked")
    },
    SCRAPPED: {
      color: 'default',
      label: t("auto.scrapped")
    },
    ACCEPTED: {
      color: 'warning',
      label: t("auto.accepted")
    }
  };
  const [inspections, setInspections] = useState([]);
  const [defects, setDefects] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('inspections');
  const [inspectionModal, setInspectionModal] = useState(false);
  const [defectModal, setDefectModal] = useState(false);
  const [resolveModal, setResolveModal] = useState(null);
  const [checklistTemplate, setChecklistTemplate] = useState([]);
  const [checklist, setChecklist] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [inspForm] = Form.useForm();
  const [defectForm] = Form.useForm();
  const [resolveForm] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [inspRes, defRes, statsRes] = await Promise.all([api.get('/quality/inspections'), api.get('/quality/defects'), api.get('/quality/inspections/stats')]);
      setInspections(inspRes.data);
      setDefects(defRes.data);
      setStats(statsRes.data);
    } catch (err) {
      message.error('Failed to load QC data');
    }
    setLoading(false);
  }, []);
  const fetchDropdowns = useCallback(async () => {
    try {
      const [tmplRes, woRes] = await Promise.all([api.get('/quality/checklist-template'), api.get('/work-orders').catch(() => ({
        data: []
      }))]);
      setChecklistTemplate(tmplRes.data);
      setChecklist(tmplRes.data.map(item => ({
        ...item,
        passed: false
      })));
      setWorkOrders(Array.isArray(woRes.data) ? woRes.data : []);
    } catch (_) { }
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    fetchDropdowns();
  }, [fetchDropdowns]);
  const handleCreateInspection = async values => {
    const passedCount = checklist.filter(c => c.passed).length;
    const passRate = checklist.length > 0 ? Math.round(passedCount / checklist.length * 100) : 100;
    const overallStatus = passRate >= 80 ? 'PASS' : passRate >= 50 ? 'REWORK' : 'FAIL';
    try {
      await api.post('/quality/inspections', {
        ...values,
        checklist: checklist,
        pass_rate: passRate,
        overall_status: overallStatus
      });
      message.success(`Inspection recorded — ${overallStatus} (${passRate}%)`);
      setInspectionModal(false);
      inspForm.resetFields();
      setChecklist(checklistTemplate.map(item => ({
        ...item,
        passed: false
      })));
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed to record');
    }
  };
  const handleCreateDefect = async values => {
    try {
      await api.post('/quality/defects', values);
      message.success('Defect logged');
      setDefectModal(false);
      defectForm.resetFields();
      fetchAll();
    } catch (err) {
      message.error(err.response?.data?.error || 'Failed to log');
    }
  };
  const handleResolve = async values => {
    try {
      await api.put(`/quality/defects/${resolveModal}/resolve`, values);
      message.success('Defect resolved');
      setResolveModal(null);
      resolveForm.resetFields();
      fetchAll();
    } catch (err) {
      message.error('Failed to resolve');
    }
  };
  const handleDeleteDefect = async id => {
    try {
      await api.delete(`/quality/defects/${id}`);
      message.success('Deleted');
      fetchAll();
    } catch (_) {
      message.error('Failed');
    }
  };
  const toggleCheckItem = idx => {
    setChecklist(prev => prev.map((item, i) => i === idx ? {
      ...item,
      passed: !item.passed
    } : item));
  };
  const inspectionColumns = [{
    title: t("auto.date"),
    dataIndex: 'created_at',
    key: 'date',
    width: 100,
    render: d => d ? dayjs(d).format('DD/MM/YY HH:mm') : '-'
  }, {
    title: t("auto.work_order"),
    dataIndex: 'wo_number',
    key: 'wo',
    width: 120,
    render: t => t || '-'
  }, {
    title: t("auto.stage"),
    dataIndex: 'stage',
    key: 'stage',
    width: 100,
    render: t => t || 'Final'
  }, {
    title: t("auto.inspector"),
    dataIndex: 'inspector',
    key: 'inspector',
    width: 100
  }, {
    title: t("auto.result"),
    dataIndex: 'overall_status',
    key: 'status',
    width: 100,
    render: s => {
      const cfg = {
        PASS: {
          color: 'success',
          icon: <CheckCircleOutlined />
        },
        FAIL: {
          color: 'error',
          icon: <CloseCircleOutlined />
        },
        REWORK: {
          color: 'warning',
          icon: <ToolOutlined />
        }
      };
      const c = cfg[s] || cfg.PASS;
      return <Tag color={c.color} icon={c.icon}>{s}</Tag>;
    },
    filters: [{
      text: 'Pass',
      value: 'PASS'
    }, {
      text: 'Fail',
      value: 'FAIL'
    }, {
      text: 'Rework',
      value: 'REWORK'
    }],
    onFilter: (v, r) => r.overall_status === v
  }, {
    title: t("auto.pass_rate"),
    dataIndex: 'pass_rate',
    key: 'rate',
    width: 120,
    render: r => <Progress percent={r || 0} size="small" status={r >= 80 ? 'success' : r >= 50 ? 'normal' : 'exception'} />
  }, {
    title: t("auto.defects"),
    dataIndex: 'defect_count',
    key: 'defects',
    width: 80,
    render: c => c > 0 ? <Badge count={c} /> : '-'
  }, {
    title: t("auto.notes"),
    dataIndex: 'notes',
    key: 'notes',
    ellipsis: true
  }];
  const defectColumns = [{
    title: t("auto.date"),
    dataIndex: 'created_at',
    key: 'date',
    width: 100,
    render: d => d ? dayjs(d).format('DD/MM/YY') : '-'
  }, {
    title: t("auto.wo"),
    dataIndex: 'wo_number',
    key: 'wo',
    width: 110,
    render: t => t || '-'
  }, {
    title: t("auto.type"),
    dataIndex: 'defect_type',
    key: 'type',
    width: 150
  }, {
    title: t("auto.severity"),
    dataIndex: 'severity',
    key: 'severity',
    width: 100,
    render: s => <Tag color={severityConfig[s]?.color}>{severityConfig[s]?.label || s}</Tag>,
    filters: Object.entries(severityConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (v, r) => r.severity === v
  }, {
    title: t("auto.location"),
    dataIndex: 'location',
    key: 'location',
    width: 130,
    render: t => t || '-'
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'desc',
    ellipsis: true
  }, {
    title: t("auto.reported_by"),
    dataIndex: 'reported_by',
    key: 'reporter',
    width: 100
  }, {
    title: t("auto.status"),
    dataIndex: 'resolution',
    key: 'resolution',
    width: 110,
    render: r => <Tag color={resolutionConfig[r]?.color}>{resolutionConfig[r]?.label || r}</Tag>,
    filters: Object.entries(resolutionConfig).map(([k, v]) => ({
      text: v.label,
      value: k
    })),
    onFilter: (v, r) => r.resolution === v
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 120,
    fixed: 'right',
    render: (_, record) => {
      return <Space size="small">
        {record.resolution === 'OPEN' && <Button type="primary" size="small" icon={<CheckCircleOutlined />} onClick={() => {
          setResolveModal(record.id);
        }}>{t("auto.resolve")}</Button>}
        <Popconfirm title={t("auto.delete_defect")} onConfirm={() => handleDeleteDefect(record.id)}>
          <Button danger size="small" icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }];
  const passRate = stats.avg_pass_rate || 0;
  return <div style={{
    padding: 24
  }}>
    <Title level={3}>{t("auto._quality_control")}</Title>
    <Text type="secondary">{t("auto.inspect_work_orders_track_defe")}</Text>

    {/* Stats */}
    <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.inspections")} value={stats.total_inspections || 0} prefix={<ExperimentOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.passed")} value={stats.passed || 0} styles={{
        content: {
          color: '#52c41a'
        }
      }} prefix={<CheckCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.failed")} value={stats.failed || 0} styles={{
        content: {
          color: '#ff4d4f'
        }
      }} prefix={<CloseCircleOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.avg_pass_rate")} value={passRate} suffix="%" styles={{
        content: {
          color: passRate >= 80 ? '#52c41a' : '#ff4d4f'
        }
      }} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.open_defects")} value={stats.open_defects || 0} styles={{
        content: {
          color: '#faad14'
        }
      }} prefix={<BugOutlined />} /></Card></Col>
      <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.critical")} value={stats.critical_defects || 0} styles={{
        content: {
          color: '#ff4d4f'
        }
      }} prefix={<WarningOutlined />} /></Card></Col>
    </Row>

    {/* Tabs */}
    <Tabs activeKey={activeTab} onChange={setActiveTab} items={[{
      key: 'inspections',
      label: <span><SafetyOutlined />{t("auto.inspections_1")}{inspections.length})</span>,
      children: <>
        <Space style={{
          marginBottom: 16
        }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setInspectionModal(true)}>{t("auto.new_inspection")}</Button>
          <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
        </Space>
        <Table columns={inspectionColumns} dataSource={inspections} rowKey="id" loading={loading} size="small" scroll={{
          x: 900
        }} pagination={{
          pageSize: 15
        }} />
      </>
    }, {
      key: 'defects',
      label: <span><BugOutlined />{t("auto.defects")}{defects.length})</span>,
      children: <>
        <Space style={{
          marginBottom: 16
        }}>
          <Button type="primary" danger icon={<BugOutlined />} onClick={() => setDefectModal(true)}>{t("auto.log_defect")}</Button>
          <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
        </Space>
        <Table columns={defectColumns} dataSource={defects} rowKey="id" loading={loading} size="small" scroll={{
          x: 1100
        }} pagination={{
          pageSize: 15
        }} />
      </>
    }]} />

    {/* New Inspection Modal */}
    <Modal title={t("auto.new_qc_inspection")} open={inspectionModal} onCancel={() => setInspectionModal(false)} onOk={() => inspForm.submit()} width={650} okText={t("auto.submit_inspection")}>
      <Form form={inspForm} layout="vertical" onFinish={handleCreateInspection}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="work_order_id" label={t("auto.work_order")}>
              <Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.select_wo")}>
                {workOrders.map(wo => <Option key={wo.id} value={wo.id}>{wo.wo_number}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="stage" label={t("auto.stage")} initialValue="Final">
              <Select>
                <Option value="Cutting">{t("auto.cutting")}</Option>
                <Option value="Edge Banding">{t("auto.edge_banding")}</Option>
                <Option value="Drilling">{t("auto.drilling")}</Option>
                <Option value="Assembly">{t("auto.assembly")}</Option>
                <Option value="Final">{t("auto.final_qc")}</Option>
                <Option value="Packing">{t("auto.packing")}</Option>
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="inspector" label={t("auto.inspector")} rules={[{
          required: true,
          message: t("auto.enter_inspector_name")
        }]}>
          <Input placeholder={t("auto.inspector_name")} />
        </Form.Item>

        <Divider>{t("auto.checklist")}{checklist.filter(c => c.passed).length}/{checklist.length})</Divider>
        <Progress percent={checklist.length > 0 ? Math.round(checklist.filter(c => c.passed).length / checklist.length * 100) : 0} status={checklist.filter(c => c.passed).length === checklist.length ? 'success' : 'active'} style={{
          marginBottom: 12
        }} />
        {checklist.map((item, idx) => <div key={item.id} style={{
          marginBottom: 6,
          display: 'flex',
          alignItems: 'center',
          gap: 8
        }}>
          <Checkbox checked={item.passed} onChange={() => toggleCheckItem(idx)} />
          <Tag color={item.passed ? 'success' : 'default'} style={{
            flex: 1
          }}>{item.label}</Tag>
          <Text type="secondary" style={{
            fontSize: 11
          }}>{item.category}</Text>
        </div>)}

        <Form.Item name="notes" label={t("auto.notes")} style={{
          marginTop: 12
        }}>
          <TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>

    {/* Log Defect Modal */}
    <Modal title={t("auto.log_defect")} open={defectModal} onCancel={() => setDefectModal(false)} onOk={() => defectForm.submit()} width={500} okText={t("auto.log_defect")}>
      <Form form={defectForm} layout="vertical" onFinish={handleCreateDefect}>
        <Form.Item name="work_order_id" label={t("auto.work_order")}>
          <Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.select_wo")}>
            {workOrders.map(wo => <Option key={wo.id} value={wo.id}>{wo.wo_number}</Option>)}
          </Select>
        </Form.Item>
        <Form.Item name="defect_type" label={t("auto.defect_type")} rules={[{
          required: true
        }]}>
          <Select placeholder={t("auto.select_type")}>
            {DEFECT_TYPES.map(t => <Option key={t} value={t}>{t}</Option>)}
          </Select>
        </Form.Item>
        <Form.Item name="severity" label={t("auto.severity")} initialValue="MINOR">
          <Select>
            {Object.entries(severityConfig).map(([k, v]) => <Option key={k} value={k}>{v.label}</Option>)}
          </Select>
        </Form.Item>
        <Form.Item name="location" label={t("auto.location_on_product")}>
          <Input placeholder={t("auto.e_g_top_panel_left_side_drawer")} />
        </Form.Item>
        <Form.Item name="description" label={t("auto.description")}>
          <TextArea rows={2} placeholder={t("auto.describe_the_defect")} />
        </Form.Item>
        <Form.Item name="reported_by" label={t("auto.reported_by")}>
          <Input placeholder={t("auto.inspector_worker_name")} />
        </Form.Item>
      </Form>
    </Modal>

    {/* Resolve Defect Modal */}
    <Modal title={t("auto.resolve_defect")} open={!!resolveModal} onCancel={() => setResolveModal(null)} onOk={() => resolveForm.submit()} okText={t("auto.resolve")}>
      <Form form={resolveForm} layout="vertical" onFinish={handleResolve}>
        <Form.Item name="resolution" label={t("auto.resolution")} rules={[{
          required: true
        }]}>
          <Select placeholder={t("auto.how_was_it_resolved")}>
            <Option value="FIXED">{t("auto._fixed")}</Option>
            <Option value="REWORKED">{t("auto._reworked_sent_back_to_station")}</Option>
            <Option value="SCRAPPED">{t("auto._scrapped")}</Option>
            <Option value="ACCEPTED">{t("auto._accepted_as_is")}</Option>
          </Select>
        </Form.Item>
        <Form.Item name="resolution_notes" label={t("auto.notes")}>
          <TextArea rows={2} placeholder={t("auto.resolution_details")} />
        </Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default QualityControl;