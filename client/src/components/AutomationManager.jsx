import { useLocalization } from "../context/LocalizationContext";
/**
 * Automation Management Page
 * Manage workflows, email settings, and view execution logs
 */

import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Table, Button, Modal, Form, Input, Select, Switch, Tag, Space, message, Tabs, Statistic, Timeline, Alert, Tooltip, Divider, Badge } from 'antd';
import { ThunderboltOutlined, MailOutlined, PlayCircleOutlined, PauseCircleOutlined, PlusOutlined, DeleteOutlined, ReloadOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined, BellOutlined, SettingOutlined, SendOutlined } from '@ant-design/icons';
import api from '../services/api';
const {
  Option
} = Select;
const {
  TextArea
} = Input;
const AutomationManager = () => {
  const {
    t
  } = useLocalization();
  const API_BASE = (process.env.REACT_APP_API_URL || 'http://localhost:3001/api').trim().replace(/\/+$/, '');
  const [loading, setLoading] = useState(false);
  const [workflows, setWorkflows] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [triggers, setTriggers] = useState({});
  const [actions, setActions] = useState({});
  const [emailStatus, setEmailStatus] = useState({
    initialized: false
  });
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [testEmailModalOpen, setTestEmailModalOpen] = useState(false);
  const [triggerModalOpen, setTriggerModalOpen] = useState(false);
  const [form] = Form.useForm();
  const [testEmailForm] = Form.useForm();
  const [triggerForm] = Form.useForm();

  // Fetch all data
  const fetchData = async () => {
    setLoading(true);
    try {
      const [workflowsRes, executionsRes, triggersRes, actionsRes, emailStatusRes, templatesRes] = await Promise.all([api.get(`/automation/workflows`).catch(() => ({
        data: []
      })), api.get(`/automation/executions`).catch(() => ({
        data: []
      })), api.get(`/automation/triggers`).catch(() => ({
        data: {}
      })), api.get(`/automation/actions`).catch(() => ({
        data: {}
      })), api.get(`/automation/email/status`).catch(() => ({
        data: {
          initialized: false
        }
      })), api.get(`/automation/email/templates`).catch(() => ({
        data: []
      }))]);
      setWorkflows(workflowsRes.data);
      setExecutions(executionsRes.data);
      setTriggers(triggersRes.data);
      setActions(actionsRes.data);
      setEmailStatus(emailStatusRes.data);
      setEmailTemplates(templatesRes.data);
    } catch (error) {
      message.error('Failed to load automation data');
    }
    setLoading(false);
  };
  useEffect(() => {
    fetchData();
  }, []);

  // Create workflow
  const handleCreateWorkflow = async values => {
    try {
      await api.post(`/automation/workflows`, {
        name: values.name,
        trigger: {
          type: values.triggerType
        },
        conditions: [],
        actions: [{
          type: values.actionType,
          config: {
            channel: 'notifications',
            severity: values.severity || 'info',
            titleTemplate: values.title,
            messageTemplate: values.message
          }
        }]
      });
      message.success('Workflow created');
      setCreateModalOpen(false);
      form.resetFields();
      fetchData();
    } catch (error) {
      message.error('Failed to create workflow');
    }
  };

  // Send test email
  const handleSendTestEmail = async values => {
    try {
      const result = await api.post(`/automation/email/test`, values);
      if (result.data.success) {
        message.success('Test email sent!');
        setTestEmailModalOpen(false);
        testEmailForm.resetFields();
      } else if (result.data.queued) {
        message.warning('Email queued (SMTP not configured)');
      } else {
        message.error(result.data.error || 'Failed to send email');
      }
    } catch (error) {
      message.error('Failed to send test email');
    }
  };

  // Manual trigger
  const handleManualTrigger = async values => {
    try {
      await api.post(`/automation/trigger`, {
        eventType: values.eventType,
        data: JSON.parse(values.data || '{}')
      });
      message.success('Event triggered!');
      setTriggerModalOpen(false);
      triggerForm.resetFields();
      fetchData();
    } catch (error) {
      message.error('Failed to trigger event');
    }
  };

  // Workflow columns
  const workflowColumns = [{
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name',
    render: text => <strong>{text}</strong>
  }, {
    title: t("auto.trigger"),
    dataIndex: 'trigger',
    key: 'trigger',
    render: trigger => <Tag color="blue">{trigger?.type || 'N/A'}</Tag>
  }, {
    title: t("auto.actions"),
    dataIndex: 'actionCount',
    key: 'actions',
    render: count => <Badge count={count} showZero style={{
      backgroundColor: '#52c41a'
    }} />
  }, {
    title: t("auto.executions"),
    dataIndex: 'executionCount',
    key: 'executions',
    render: count => count || 0
  }, {
    title: t("auto.last_run"),
    dataIndex: 'lastExecuted',
    key: 'lastRun',
    render: date => date ? new Date(date).toLocaleString() : 'Never'
  }];

  // Execution timeline
  const renderExecutionTimeline = () => {
    return <Timeline style={{
      maxHeight: 400,
      overflow: 'auto'
    }}>
            {executions.slice(0, 20).map((exec, index) => <Timeline.Item key={exec.executionId || index} color={exec.results?.every(r => r.success) ? 'green' : 'red'}>
                    <p style={{
          margin: 0
        }}>
                        <strong>{exec.workflowName}</strong>
                        <Tag size="small" style={{
            marginLeft: 8
          }}>{exec.trigger}</Tag>
                    </p>
                    <p style={{
          margin: 0,
          fontSize: 12,
          color: '#666'
        }}>
                        {new Date(exec.timestamp).toLocaleString()}
                    </p>
                </Timeline.Item>)}
            {executions.length === 0 && <Timeline.Item color="gray">{t("auto.no_executions_yet")}</Timeline.Item>}
        </Timeline>;
  };
  return <div style={{
    padding: 24
  }}>
            <Row gutter={[16, 16]}>
                <Col span={24}>
                    <Card title={<Space>
                                <ThunderboltOutlined style={{
            color: '#faad14'
          }} />
                                <span>{t("auto.automation_center")}</span>
                            </Space>} extra={<Space>
                                <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading}>{t("auto.refresh")}</Button>
                                <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateModalOpen(true)}>{t("auto.new_workflow")}</Button>
                            </Space>}>
                        <Row gutter={16} style={{
            marginBottom: 24
          }}>
                            <Col span={6}>
                                <Statistic title={t("auto.active_workflows")} value={workflows.length} prefix={<ThunderboltOutlined />} />
                            </Col>
                            <Col span={6}>
                                <Statistic title={t("auto.total_executions")} value={(Array.isArray(workflows) ? workflows : []).reduce((sum, w) => sum + (w.executionCount || 0), 0)} prefix={<PlayCircleOutlined />} />
                            </Col>
                            <Col span={6}>
                                <Statistic title={t("auto.email_status")} value={emailStatus.initialized ? 'Connected' : 'Not Configured'} styles={{
                content: {
                  color: emailStatus.initialized ? '#52c41a' : '#faad14'
                }
              }} prefix={<MailOutlined />} />
                            </Col>
                            <Col span={6}>
                                <Statistic title={t("auto.email_queue")} value={emailStatus.queueLength || 0} prefix={<ClockCircleOutlined />} />
                            </Col>
                        </Row>

                        <Tabs defaultActiveKey="workflows" items={[{
            key: 'workflows',
            label: <span><ThunderboltOutlined />{t("auto.workflows")}</span>,
            children: <Table dataSource={Array.isArray(workflows) ? workflows : []} columns={workflowColumns} rowKey="id" loading={loading} pagination={false} />
          }, {
            key: 'executions',
            label: <span><ClockCircleOutlined />{t("auto.execution_log")}</span>,
            children: renderExecutionTimeline()
          }, {
            key: 'email',
            label: <span><MailOutlined />{t("auto.email_settings")}</span>,
            children: <Row gutter={16}>
                                            <Col span={12}>
                                                <Card title={t("auto.email_configuration")} size="small">
                                                    {!emailStatus.initialized ? <Alert type="warning" title={t("auto.email_not_configured")} description={<div>
                                                                    <p>{t("auto.set_these_environment_variable")}</p>
                                                                    <pre style={{
                      background: '#f5f5f5',
                      padding: 8,
                      borderRadius: 4
                    }}>
                                                                        {`SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password`}
                                                                    </pre>
                                                                </div>} /> : <div>
                                                            <p><strong>{t("auto.smtp_host")}</strong> {emailStatus.config?.host}</p>
                                                            <p><strong>{t("auto.port")}</strong> {emailStatus.config?.port}</p>
                                                            <p><strong>{t("auto.from")}</strong> {emailStatus.config?.from}</p>
                                                            <Tag color="green">{t("auto.connected")}</Tag>
                                                        </div>}

                                                    <Divider />

                                                    <Button type="primary" icon={<SendOutlined />} onClick={() => setTestEmailModalOpen(true)}>{t("auto.send_test_email")}</Button>
                                                </Card>
                                            </Col>

                                            <Col span={12}>
                                                <Card title={t("auto.email_templates")} size="small">
                                                    <Table dataSource={emailTemplates} columns={[{
                    title: t("auto.template"),
                    dataIndex: 'name',
                    key: 'name'
                  }, {
                    title: t("auto.description"),
                    dataIndex: 'description',
                    key: 'description'
                  }]} rowKey="id" size="small" pagination={false} />
                                                </Card>
                                            </Col>
                                        </Row>
          }, {
            key: 'trigger',
            label: <span><PlayCircleOutlined />{t("auto.manual_trigger")}</span>,
            children: <Card title={t("auto.trigger_an_event_manually")} size="small" style={{
              maxWidth: 600
            }}>
                                            <Form form={triggerForm} layout="vertical" onFinish={handleManualTrigger}>
                                                <Form.Item name="eventType" label={t("auto.event_type")} rules={[{
                  required: true
                }]}>
                                                    <Select placeholder={t("auto.select_event_type")}>
                                                        {Object.entries(triggers).map(([key, value]) => <Option key={key} value={value}>{key}</Option>)}
                                                    </Select>
                                                </Form.Item>

                                                <Form.Item name="data" label={t("auto.event_data_json")}>
                                                    <TextArea rows={4} placeholder={t("auto._orderid_123_status_completed")} />
                                                </Form.Item>

                                                <Button type="primary" htmlType="submit" icon={<PlayCircleOutlined />}>{t("auto.trigger_event")}</Button>
                                            </Form>
                                        </Card>
          }]} />
                    </Card>
                </Col>
            </Row>

            {/* Create Workflow Modal */}
            <Modal title={t("auto.create_workflow")} open={createModalOpen} onCancel={() => setCreateModalOpen(false)} onOk={() => form.submit()} width={600}>
                <Form form={form} layout="vertical" onFinish={handleCreateWorkflow}>
                    <Form.Item name="name" label={t("auto.workflow_name")} rules={[{
          required: true
        }]}>
                        <Input placeholder={t("auto.e_g_low_stock_alert")} />
                    </Form.Item>

                    <Form.Item name="triggerType" label={t("auto.trigger_when")} rules={[{
          required: true
        }]}>
                        <Select placeholder={t("auto.select_trigger")}>
                            {Object.entries(triggers).map(([key, value]) => <Option key={key} value={value}>{key.replace(/_/g, ' ')}</Option>)}
                        </Select>
                    </Form.Item>

                    <Form.Item name="actionType" label={t("auto.action_1")} rules={[{
          required: true
        }]}>
                        <Select placeholder={t("auto.select_action")}>
                            {Object.entries(actions).map(([key, value]) => <Option key={key} value={value}>{key.replace(/_/g, ' ')}</Option>)}
                        </Select>
                    </Form.Item>

                    <Form.Item name="severity" label={t("auto.notification_severity")}>
                        <Select defaultValue="info">
                            <Option value="info">{t("auto.info")}</Option>
                            <Option value="warning">{t("auto.warning")}</Option>
                            <Option value="error">{t("auto.error")}</Option>
                            <Option value="success">{t("auto.success")}</Option>
                        </Select>
                    </Form.Item>

                    <Form.Item name="title" label={t("auto.notification_title")} rules={[{
          required: true
        }]}>
                        <Input placeholder={t("auto.e_g_low_stock_materialname")} />
                    </Form.Item>

                    <Form.Item name="message" label={t("auto.notification_message")} rules={[{
          required: true
        }]}>
                        <TextArea rows={3} placeholder={t("auto.e_g_materialname_is_below_reor")} />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Test Email Modal */}
            <Modal title={t("auto.send_test_email")} open={testEmailModalOpen} onCancel={() => setTestEmailModalOpen(false)} onOk={() => testEmailForm.submit()}>
                <Form form={testEmailForm} layout="vertical" onFinish={handleSendTestEmail}>
                    <Form.Item name="to" label={t("auto.recipient_email")} rules={[{
          required: true,
          type: 'email'
        }]}>
                        <Input placeholder={t("auto.test_example_com")} />
                    </Form.Item>

                    <Form.Item name="subject" label={t("auto.subject")}>
                        <Input placeholder={t("auto.test_email_from_bom_system")} />
                    </Form.Item>

                    <Form.Item name="message" label={t("auto.message")}>
                        <TextArea rows={3} placeholder={t("auto.this_is_a_test_email")} />
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
};
export default AutomationManager;