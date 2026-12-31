import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Tag, Space, Modal, Form, Select, InputNumber, message, Statistic, Row, Col, Progress, Divider, DatePicker, Typography, Tooltip, Badge, Alert, Timeline as AntTimeline } from 'antd';
import { ReloadOutlined, ScheduleOutlined, ToolOutlined, ClockCircleOutlined, ThunderboltOutlined, CheckCircleOutlined, PlayCircleOutlined, SettingOutlined, DashboardOutlined } from '@ant-design/icons';
import api from '../services/api';
import dayjs from 'dayjs';
const {
  Option
} = Select;
const {
  Title,
  Text
} = Typography;
const priorityColors = {
  urgent: '#ff4d4f',
  high: '#fa8c16',
  medium: '#1890ff',
  low: '#d9d9d9'
};
const statusColors = {
  PLANNED: '#1890ff',
  IN_PROGRESS: '#faad14',
  COMPLETED: '#52c41a',
  ON_HOLD: '#ff4d4f'
};
const ProductionScheduling = () => {
  const {
    t
  } = useLocalization();
  const [timeline, setTimeline] = useState([]);
  const [capacity, setCapacity] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(false);
  const [assignModal, setAssignModal] = useState(null); // stage object
  const [scheduleModal, setScheduleModal] = useState(null); // WO object
  const [machines, setMachines] = useState([]);
  const [users, setUsers] = useState([]);
  const [assignForm] = Form.useForm();
  const [scheduleForm] = Form.useForm();
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tlRes, capRes, sumRes] = await Promise.all([api.get('/scheduling/timeline'), api.get('/scheduling/capacity'), api.get('/scheduling/summary')]);
      setTimeline(tlRes.data);
      setCapacity(capRes.data);
      setSummary(sumRes.data);
    } catch (err) {
      message.error('Failed to load scheduling data');
    }
    setLoading(false);
  }, []);
  const fetchDropdowns = useCallback(async () => {
    try {
      const [machRes, userRes] = await Promise.all([api.get('/cost-centers/machines').catch(() => ({
        data: []
      })), api.get('/auth/users').catch(() => ({
        data: []
      }))]);
      setMachines(Array.isArray(machRes.data) ? machRes.data : []);
      setUsers(Array.isArray(userRes.data) ? userRes.data : []);
    } catch (_) {}
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  useEffect(() => {
    fetchDropdowns();
  }, [fetchDropdowns]);
  const handleAssign = async values => {
    try {
      await api.put('/scheduling/assign-machine', {
        stage_id: assignModal.id,
        ...values
      });
      message.success('Machine assigned');
      setAssignModal(null);
      assignForm.resetFields();
      fetchAll();
    } catch (err) {
      message.error('Failed to assign');
    }
  };
  const handleSchedule = async values => {
    try {
      await api.put('/scheduling/schedule-wo', {
        work_order_id: scheduleModal.id,
        scheduled_start: values.scheduled_start?.toISOString(),
        scheduled_end: values.scheduled_end?.toISOString()
      });
      message.success('Work order scheduled');
      setScheduleModal(null);
      scheduleForm.resetFields();
      fetchAll();
    } catch (err) {
      message.error('Failed to schedule');
    }
  };

  // Capacity table columns
  const capacityColumns = [{
    title: t("auto.machine"),
    dataIndex: 'name',
    key: 'name',
    render: (t, r) => <><Text strong>{t}</Text><br /><Text type="secondary" style={{
        fontSize: 11
      }}>{r.code}</Text></>
  }, {
    title: t("auto.type"),
    dataIndex: 'machine_type',
    key: 'type',
    width: 100,
    render: t => t || '-'
  }, {
    title: t("auto.cost_center"),
    dataIndex: 'cost_center_name',
    key: 'cc',
    width: 120,
    render: t => t || '-'
  }, {
    title: t("auto.active_jobs"),
    dataIndex: 'active_jobs',
    key: 'active',
    width: 90,
    align: 'center',
    render: v => v > 0 ? <Badge count={v} style={{
      backgroundColor: '#faad14'
    }} /> : <Text type="secondary">0</Text>
  }, {
    title: t("auto.pending"),
    dataIndex: 'pending_jobs',
    key: 'pending',
    width: 80,
    align: 'center',
    render: v => v > 0 ? <Badge count={v} style={{
      backgroundColor: '#1890ff'
    }} /> : <Text type="secondary">0</Text>
  }, {
    title: t("auto.load_hrs"),
    dataIndex: 'pending_hours',
    key: 'hours',
    width: 90,
    align: 'center',
    render: h => {
      return <Text>{h || 0}{t("auto.h")}</Text>;
    }
  }, {
    title: t("auto.utilization"),
    dataIndex: 'load_pct',
    key: 'load',
    width: 140,
    render: pct => <Progress percent={pct || 0} size="small" status={pct >= 90 ? 'exception' : pct >= 60 ? 'active' : 'normal'} strokeColor={pct >= 90 ? '#ff4d4f' : pct >= 60 ? '#faad14' : '#52c41a'} />
  }];
  return <div style={{
    padding: 24
  }}>
            <Title level={3}>{t("auto._production_scheduling")}</Title>
            <Text type="secondary">{t("auto.schedule_work_orders_to_machin")}</Text>

            {/* Summary Stats */}
            <Row gutter={16} style={{
      marginTop: 20,
      marginBottom: 20
    }}>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.active_wos")} value={summary.active_wo || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} prefix={<PlayCircleOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.scheduled")} value={summary.scheduled_planned || 0} styles={{
            content: {
              color: '#1890ff'
            }
          }} prefix={<ScheduleOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.unscheduled")} value={summary.unscheduled || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} prefix={<ClockCircleOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.urgent")} value={summary.urgent_pending || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} prefix={<ThunderboltOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.machines")} value={summary.total_machines || 0} prefix={<SettingOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.busy_machines")} value={summary.busy_machines || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} prefix={<ToolOutlined />} /></Card></Col>
            </Row>

            <Space style={{
      marginBottom: 16
    }}>
                <Button icon={<ReloadOutlined />} onClick={fetchAll}>{t("auto.refresh")}</Button>
            </Space>

            {/* Machine Capacity */}
            <Card title={<><DashboardOutlined />{t("auto.machine_capacity")}</>} size="small" style={{
      marginBottom: 20
    }}>
                <Table columns={capacityColumns} dataSource={capacity} rowKey="id" loading={loading} size="small" pagination={false} />
            </Card>

            {/* Work Order Timeline */}
            <Card title={<><ScheduleOutlined />{t("auto.work_order_timeline")}</>} size="small">
                {timeline.length === 0 ? <Alert type="info" title={t("auto.no_active_work_orders")} description={t("auto.create_work_orders_from_the_wo")} showIcon /> : <div style={{
        maxHeight: 600,
        overflow: 'auto'
      }}>
                        {timeline.map(wo => {
          return <Card key={wo.id} size="small" style={{
            marginBottom: 12,
            borderLeft: `4px solid ${priorityColors[wo.priority] || '#1890ff'}`
          }}>
                                <Row gutter={16} align="middle">
                                    <Col flex="200px">
                                        <Text strong style={{
                  fontSize: 14
                }}>{wo.wo_number}</Text>
                                        <br />
                                        <Text type="secondary" style={{
                  fontSize: 11
                }}>{wo.bom_name || 'No BOM'}</Text>
                                        {wo.customer_name && <><br /><Text type="secondary" style={{
                    fontSize: 11
                  }}>👤 {wo.customer_name}</Text></>}
                                    </Col>
                                    <Col flex="100px">
                                        <Tag color={statusColors[wo.status] || '#1890ff'}>{wo.status}</Tag>
                                        <Tag color={priorityColors[wo.priority]}>{wo.priority}</Tag>
                                    </Col>
                                    <Col flex="160px">
                                        <Text type="secondary" style={{
                  fontSize: 11
                }}>
                                            📅 {wo.scheduled_start ? dayjs(wo.scheduled_start).format('DD/MM') : '—'}
                                            → {wo.scheduled_end ? dayjs(wo.scheduled_end).format('DD/MM') : '—'}
                                        </Text>
                                        <br />
                                        <Button type="link" size="small" onClick={() => setScheduleModal(wo)} style={{
                  padding: 0,
                  fontSize: 11
                }}>{t("auto.schedule_dates")}</Button>
                                    </Col>
                                    <Col flex="auto">
                                        <Space wrap size={4}>
                                            {wo.stages.map(stage => <Tooltip key={stage.id} title={`${stage.stage_name}: ${stage.machine_name || 'No machine'} | ${stage.planned_duration_min || 0} min`}>
                                                    <Tag color={stage.status === 'COMPLETED' ? 'success' : stage.status === 'IN_PROGRESS' ? 'processing' : 'default'} style={{
                      cursor: 'pointer',
                      fontSize: 11
                    }} onClick={() => {
                      setAssignModal(stage);
                      assignForm.setFieldsValue({
                        machine_id: stage.machine_id,
                        planned_duration_min: stage.planned_duration_min,
                        assigned_to: stage.assigned_to
                      });
                    }}>
                                                        {stage.stage_name.substring(0, 8)}
                                                        {stage.machine_name ? ` → ${stage.machine_name}` : ''}
                                                    </Tag>
                                                </Tooltip>)}
                                        </Space>
                                    </Col>
                                </Row>
                            </Card>;
        })}
                    </div>}
            </Card>

            {/* Assign Machine Modal */}
            <Modal title={`Assign Machine — ${assignModal?.stage_name || ''}`} open={!!assignModal} onCancel={() => {
      setAssignModal(null);
      assignForm.resetFields();
    }} onOk={() => assignForm.submit()} okText={t("auto.assign")}>
                <Form form={assignForm} layout="vertical" onFinish={handleAssign}>
                    <Form.Item name="machine_id" label={t("auto.machine")}>
                        <Select allowClear showSearch optionFilterProp="children" placeholder={t("auto.select_machine")}>
                            {machines.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.code})</Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item name="planned_duration_min" label={t("auto.planned_duration_minutes")}>
                        <InputNumber min={0} style={{
            width: '100%'
          }} />
                    </Form.Item>
                    <Form.Item name="assigned_to" label={t("auto.assigned_worker")}>
                        <Select allowClear placeholder={t("auto.select_worker")}>
                            {users.map(u => <Option key={u.id} value={u.id}>{u.full_name || u.username}</Option>)}
                        </Select>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Schedule WO Modal */}
            <Modal title={`Schedule ${scheduleModal?.wo_number || ''}`} open={!!scheduleModal} onCancel={() => {
      setScheduleModal(null);
      scheduleForm.resetFields();
    }} onOk={() => scheduleForm.submit()} okText={t("auto.schedule")}>
                <Form form={scheduleForm} layout="vertical" onFinish={handleSchedule}>
                    <Form.Item name="scheduled_start" label={t("auto.start_date")}>
                        <DatePicker style={{
            width: '100%'
          }} />
                    </Form.Item>
                    <Form.Item name="scheduled_end" label={t("auto.end_date")}>
                        <DatePicker style={{
            width: '100%'
          }} />
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
};
export default ProductionScheduling;