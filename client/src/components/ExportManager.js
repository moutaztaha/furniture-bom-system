import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Card, Tabs, Table, Button, Modal, Form, Input, Select, DatePicker, Switch, Space, message, Upload, Divider, Tag, Tooltip, Progress, Statistic, Row, Col, Alert, Collapse, TimePicker, InputNumber } from 'antd';
import { DownloadOutlined, ScheduleOutlined, SettingOutlined, PlayCircleOutlined, PauseCircleOutlined, DeleteOutlined, EditOutlined, EyeOutlined, FileExcelOutlined, FilePdfOutlined, FileTextOutlined, ClockCircleOutlined, CheckCircleOutlined, ExclamationCircleOutlined, PlusOutlined, CopyOutlined } from '@ant-design/icons';
import moment from 'moment';

// Removed deprecated TabPane destructuring
const {
  Option
} = Select;
const {
  Panel
} = Collapse;
const {
  RangePicker
} = DatePicker;
const ExportManager = () => {
  const {
    t
  } = useLocalization();
  const [activeTab, setActiveTab] = useState('templates');
  const [templates, setTemplates] = useState({});
  const [schedules, setSchedules] = useState([]);
  const [scheduleStats, setScheduleStats] = useState({});
  const [exportHistory, setExportHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  // Modal states
  const [templateModalVisible, setTemplateModalVisible] = useState(false);
  const [scheduleModalVisible, setScheduleModalVisible] = useState(false);
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [previewModalVisible, setPreviewModalVisible] = useState(false);
  const [cloneModalVisible, setCloneModalVisible] = useState(false);

  // Form instances
  const [templateForm] = Form.useForm();
  const [scheduleForm] = Form.useForm();
  const [exportForm] = Form.useForm();
  const [cloneForm] = Form.useForm();

  // Selected items
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [templatePreview, setTemplatePreview] = useState(null);
  useEffect(() => {
    loadTemplates();
    loadSchedules();
    loadExportHistory();
  }, []);
  const loadTemplates = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/exports/templates');
      const data = await response.json();
      if (data.success) {
        setTemplates(data.templates);
      } else {
        message.error('Failed to load templates');
      }
    } catch (error) {
      console.error('Error loading templates:', error);
      message.error('Failed to load templates');
    } finally {
      setLoading(false);
    }
  };
  const loadSchedules = async () => {
    try {
      const response = await fetch('/api/exports/schedules');
      const data = await response.json();
      if (data.success) {
        setSchedules(data.schedules);
        setScheduleStats(data.stats);
      } else {
        message.error('Failed to load schedules');
      }
    } catch (error) {
      console.error('Error loading schedules:', error);
      message.error('Failed to load schedules');
    }
  };
  const loadExportHistory = async () => {
    try {
      const response = await fetch('/api/exports/history');
      const data = await response.json();
      if (data.success) {
        setExportHistory(data.exports);
      }
    } catch (error) {
      console.error('Error loading export history:', error);
    }
  };
  const handleExport = async values => {
    try {
      setLoading(true);
      // Normalize date range to from/to ISO strings for backend
      const filters = {
        ...(values.filters || {})
      };
      if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
        const [from, to] = filters.dateRange;
        filters.from = from && typeof from.toISOString === 'function' ? from.toISOString() : filters.from;
        filters.to = to && typeof to.toISOString === 'function' ? to.toISOString() : filters.to;
      }
      const response = await fetch(`/api/exports/generate/${values.type}/${values.format}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          templateId: values.templateId,
          filters,
          options: values.options || {}
        })
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = response.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '') || 'export.file';
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        message.success('Export completed successfully');
        setExportModalVisible(false);
        exportForm.resetFields();
        loadExportHistory();
      } else {
        const errorData = await response.json();
        message.error(errorData.message || 'Export failed');
      }
    } catch (error) {
      console.error('Error exporting:', error);
      message.error('Export failed');
    } finally {
      setLoading(false);
    }
  };
  const handleCreateSchedule = async values => {
    try {
      setLoading(true);
      // Normalize date range to from/to ISO strings for backend in schedules
      const scheduleFilters = {
        ...(values.filters || {})
      };
      if (Array.isArray(scheduleFilters.dateRange) && scheduleFilters.dateRange.length === 2) {
        const [from, to] = scheduleFilters.dateRange;
        scheduleFilters.from = from && typeof from.toISOString === 'function' ? from.toISOString() : scheduleFilters.from;
        scheduleFilters.to = to && typeof to.toISOString === 'function' ? to.toISOString() : scheduleFilters.to;
      }
      const scheduleData = {
        ...values,
        cronExpression: generateCronExpression(values.schedule),
        delivery: {
          method: values.deliveryMethod,
          recipients: values.recipients || [],
          subject: values.emailSubject,
          body: values.emailBody
        },
        filters: scheduleFilters
      };
      const response = await fetch('/api/exports/schedules', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(scheduleData)
      });
      const data = await response.json();
      if (data.success) {
        message.success('Schedule created successfully');
        setScheduleModalVisible(false);
        scheduleForm.resetFields();
        loadSchedules();
      } else {
        message.error(data.message || 'Failed to create schedule');
      }
    } catch (error) {
      console.error('Error creating schedule:', error);
      message.error('Failed to create schedule');
    } finally {
      setLoading(false);
    }
  };
  const handleTestSchedule = async scheduleId => {
    try {
      setLoading(true);
      const response = await fetch(`/api/exports/schedules/${scheduleId}/test`, {
        method: 'POST'
      });
      const data = await response.json();
      if (data.success) {
        message.success('Schedule test completed successfully');
      } else {
        message.error(data.message || 'Schedule test failed');
      }
    } catch (error) {
      console.error('Error testing schedule:', error);
      message.error('Failed to test schedule');
    } finally {
      setLoading(false);
    }
  };
  const handleDeleteSchedule = async scheduleId => {
    try {
      const response = await fetch(`/api/exports/schedules/${scheduleId}`, {
        method: 'DELETE'
      });
      const data = await response.json();
      if (data.success) {
        message.success('Schedule deleted successfully');
        loadSchedules();
      } else {
        message.error(data.message || 'Failed to delete schedule');
      }
    } catch (error) {
      console.error('Error deleting schedule:', error);
      message.error('Failed to delete schedule');
    }
  };
  const showTemplatePreview = async (type, format) => {
    try {
      const response = await fetch(`/api/exports/templates/${type}/${format}/preview`);
      const data = await response.json();
      if (data.success) {
        setTemplatePreview(data.preview);
        setPreviewModalVisible(true);
      } else {
        message.error('Failed to load template preview');
      }
    } catch (error) {
      console.error('Error loading preview:', error);
      message.error('Failed to load template preview');
    }
  };
  const handleCloneTemplate = async template => {
    setSelectedTemplate(template);
    cloneForm.setFieldsValue({
      newName: `${template.name} (Copy)`,
      newType: template.type,
      newFormat: template.format
    });
    setCloneModalVisible(true);
  };
  const submitCloneTemplate = async () => {
    try {
      const values = await cloneForm.validateFields();
      setLoading(true);
      const response = await fetch(`/api/exports/templates/${selectedTemplate.type}/${selectedTemplate.format}/clone`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await response.json();
      if (data.success) {
        message.success('Template cloned successfully');
        setCloneModalVisible(false);
        cloneForm.resetFields();
        loadTemplates();
      } else {
        message.error(data.message || 'Failed to clone template');
      }
    } catch (error) {
      console.error('Error cloning template:', error);
      message.error('Failed to clone template');
    } finally {
      setLoading(false);
    }
  };
  const generateCronExpression = schedule => {
    const {
      frequency,
      time,
      dayOfWeek,
      dayOfMonth
    } = schedule;
    switch (frequency) {
      case 'daily':
        return `0 ${time.hour()} ${time.minute()} * * *`;
      case 'weekly':
        return `0 ${time.hour()} ${time.minute()} * * ${dayOfWeek}`;
      case 'monthly':
        return `0 ${time.hour()} ${time.minute()} ${dayOfMonth} * *`;
      default:
        return '0 0 9 * * *';
      // Default: daily at 9 AM
    }
  };
  const getFormatIcon = format => {
    switch (format) {
      case 'excel':
        return <FileExcelOutlined style={{
          color: '#52c41a'
        }} />;
      case 'pdf':
        return <FilePdfOutlined style={{
          color: '#f5222d'
        }} />;
      case 'csv':
        return <FileTextOutlined style={{
          color: '#1890ff'
        }} />;
      default:
        return <FileTextOutlined />;
    }
  };
  const getStatusColor = status => {
    switch (status) {
      case 'active':
        return 'green';
      case 'inactive':
        return 'default';
      case 'error':
        return 'red';
      default:
        return 'default';
    }
  };
  const templateColumns = [{
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.type"),
    dataIndex: 'type',
    key: 'type',
    render: type => <Tag color="blue">{type.toUpperCase()}</Tag>
  }, {
    title: t("auto.format"),
    dataIndex: 'format',
    key: 'format',
    render: format => <Space>
          {getFormatIcon(format)}
          {format.toUpperCase()}
        </Space>
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description',
    ellipsis: true
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
          <Tooltip title={t("auto.preview")}>
            <Button type="text" icon={<EyeOutlined />} onClick={() => showTemplatePreview(record.type, record.format)} />
          </Tooltip>
          <Tooltip title={t("auto.use_template")}>
            <Button type="text" icon={<DownloadOutlined />} onClick={() => {
            setSelectedTemplate(record);
            setExportModalVisible(true);
          }} />
          </Tooltip>
          <Tooltip title={t("auto.clone_template")}>
            <Button type="text" icon={<CopyOutlined />} onClick={() => handleCloneTemplate(record)} />
          </Tooltip>
        </Space>;
    }
  }];
  const scheduleColumns = [{
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.report_type"),
    dataIndex: 'reportType',
    key: 'reportType',
    render: type => <Tag color="blue">{type.toUpperCase()}</Tag>
  }, {
    title: t("auto.schedule"),
    dataIndex: 'cronExpression',
    key: 'schedule',
    render: (cron, record) => <Tooltip title={`Next run: ${moment(record.nextRun).format('YYYY-MM-DD HH:mm')}`}>
          <Tag icon={<ClockCircleOutlined />}>
            {record.cronExpression}
          </Tag>
        </Tooltip>
  }, {
    title: t("auto.status"),
    dataIndex: 'active',
    key: 'status',
    render: (active, record) => <Tag color={getStatusColor(active ? 'active' : 'inactive')} icon={active ? <CheckCircleOutlined /> : <PauseCircleOutlined />}>
          {active ? 'Active' : 'Inactive'}
        </Tag>
  }, {
    title: t("auto.runs"),
    dataIndex: 'runCount',
    key: 'runCount',
    render: (count, record) => {
      return <Space orientation="vertical" size="small">
          <span>{t("auto.success_1")}{count}</span>
          {record.errorCount > 0 && <span style={{
          color: '#f5222d'
        }}>{t("auto.errors_1")}{record.errorCount}</span>}
        </Space>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
          <Tooltip title={t("auto.test_schedule")}>
            <Button type="text" icon={<PlayCircleOutlined />} onClick={() => handleTestSchedule(record.id)} />
          </Tooltip>
          <Tooltip title={t("auto.edit_schedule")}>
            <Button type="text" icon={<EditOutlined />} onClick={() => {
            setSelectedSchedule(record);
            scheduleForm.setFieldsValue(record);
            setScheduleModalVisible(true);
          }} />
          </Tooltip>
          <Tooltip title={t("auto.delete_schedule")}>
            <Button type="text" danger icon={<DeleteOutlined />} onClick={() => {
            Modal.confirm({
              title: t("auto.delete_schedule"),
              content: 'Are you sure you want to delete this schedule?',
              onOk: () => handleDeleteSchedule(record.id)
            });
          }} />
          </Tooltip>
        </Space>;
    }
  }];
  const renderTemplatesTab = () => {
    const templateData = [];
    Object.entries(templates).forEach(([type, formats]) => {
      Object.entries(formats).forEach(([format, template]) => {
        templateData.push({
          key: `${type}_${format}`,
          type,
          format,
          ...template
        });
      });
    });
    return <div>
        <div style={{
        marginBottom: 16
      }}>
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setTemplateModalVisible(true)}>{t("auto.create_template")}</Button>
            <Button icon={<DownloadOutlined />} onClick={() => setExportModalVisible(true)}>{t("auto.quick_export")}</Button>
          </Space>
        </div>

        <Table columns={templateColumns} dataSource={templateData} loading={loading} pagination={{
        pageSize: 10
      }} />
      </div>;
  };
  const renderSchedulesTab = () => {
    return <div>
      <Row gutter={16} style={{
        marginBottom: 24
      }}>
        <Col span={6}>
          <Card>
            <Statistic title={t("auto.total_schedules")} value={scheduleStats.total || 0} prefix={<ScheduleOutlined />} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title={t("auto.active_schedules")} value={scheduleStats.active || 0} styles={{
              content: {
                color: '#3f8600'
              }
            }} prefix={<CheckCircleOutlined />} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title={t("auto.total_runs")} value={scheduleStats.totalRuns || 0} prefix={<PlayCircleOutlined />} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title={t("auto.error_rate")} value={scheduleStats.totalRuns > 0 ? ((scheduleStats.totalErrors || 0) / scheduleStats.totalRuns * 100).toFixed(1) : 0} suffix="%" styles={{
              content: {
                color: scheduleStats.totalErrors > 0 ? '#cf1322' : '#3f8600'
              }
            }} prefix={<ExclamationCircleOutlined />} />
          </Card>
        </Col>
      </Row>

      <div style={{
        marginBottom: 16
      }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setScheduleModalVisible(true)}>{t("auto.create_schedule")}</Button>
      </div>

      <Table columns={scheduleColumns} dataSource={schedules} loading={loading} pagination={{
        pageSize: 10
      }} />
    </div>;
  };
  const renderHistoryTab = () => {
    return <div>
      <Alert title={t("auto.export_history")} description={t("auto.view_and_track_all_export_acti")} type="info" showIcon style={{
        marginBottom: 16
      }} />

      <Table columns={[{
        title: t("auto.export_time"),
        dataIndex: 'timestamp',
        key: 'timestamp',
        render: time => moment(time).format('YYYY-MM-DD HH:mm:ss')
      }, {
        title: t("auto.type"),
        dataIndex: 'type',
        key: 'type',
        render: type => <Tag color="blue">{type}</Tag>
      }, {
        title: t("auto.format"),
        dataIndex: 'format',
        key: 'format',
        render: format => <Space>
                {getFormatIcon(format)}
                {format.toUpperCase()}
              </Space>
      }, {
        title: t("auto.records_1"),
        dataIndex: 'recordCount',
        key: 'recordCount'
      }, {
        title: t("auto.file_size"),
        dataIndex: 'fileSize',
        key: 'fileSize',
        render: size => `${(size / 1024).toFixed(2)} KB`
      }, {
        title: t("auto.status"),
        dataIndex: 'status',
        key: 'status',
        render: status => <Tag color={status === 'success' ? 'green' : 'red'}>
                {status.toUpperCase()}
              </Tag>
      }]} dataSource={exportHistory} loading={loading} pagination={{
        pageSize: 10
      }} />
    </div>;
  };
  return <div style={{
    padding: 24
  }}>
      <Card title={t("auto.export_manager")} extra={<SettingOutlined />}>
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={[{
        key: 'templates',
        label: t("auto.templates"),
        children: renderTemplatesTab()
      }, {
        key: 'schedules',
        label: t("auto.schedules"),
        children: renderSchedulesTab()
      }, {
        key: 'history',
        label: t("auto.history"),
        children: renderHistoryTab()
      }]} />
      </Card>

      {/* Export Modal */}
      <Modal title={t("auto.export_data")} open={exportModalVisible} onCancel={() => setExportModalVisible(false)} footer={null} width={600}>
        <Form form={exportForm} layout="vertical" onFinish={handleExport}>
          <Form.Item name="type" label={t("auto.report_type")} rules={[{
          required: true,
          message: t("auto.please_select_report_type")
        }]}>
            <Select placeholder={t("auto.select_report_type")}>
              <Option value="materials">{t("auto.materials_1")}</Option>
              <Option value="boms">{t("auto.boms_1")}</Option>
              <Option value="orders">{t("auto.orders_1")}</Option>
              <Option value="inventory">{t("auto.inventory")}</Option>
              <Option value="trial_balance">{t("auto.trial_balance")}</Option>
              <Option value="balance_sheet">{t("auto.balance_sheet")}</Option>
              <Option value="profit_loss">{t("auto.profit_loss")}</Option>
              <Option value="cash_flow">{t("auto.cash_flow")}</Option>
            </Select>
          </Form.Item>

          <Form.Item name="format" label={t("auto.export_format")} rules={[{
          required: true,
          message: t("auto.please_select_format")
        }]}>
            <Select placeholder={t("auto.select_format")}>
              <Option value="csv">{t("auto.csv")}</Option>
              <Option value="excel">{t("auto.excel")}</Option>
              <Option value="pdf">{t("auto.pdf")}</Option>
            </Select>
          </Form.Item>

          <Form.Item name="templateId" label={t("auto.template_optional")}>
            <Select placeholder={t("auto.select_template")} allowClear>
              {Object.entries(templates).map(([type, formats]) => Object.entries(formats).map(([format, template]) => <Option key={`${type}_${format}`} value={`${type}_${format}`}>
                    {template.name} ({format.toUpperCase()})
                  </Option>))}
            </Select>
          </Form.Item>

          <Collapse ghost>
            <Panel header="Advanced Filters" key="filters">
              <Form.Item name={['filters', 'dateRange']} label={t("auto.date_range")}>
                <RangePicker />
              </Form.Item>

              <Form.Item name={['filters', 'currency']} label={t("auto.currency")} initialValue="EGP">
                <Select placeholder={t("auto.select_currency")} allowClear>
                  <Option value="EGP">{t("auto.egp")}</Option>
                  <Option value="USD">{t("auto.usd_1")}</Option>
                  <Option value="EUR">{t("auto.eur_1")}</Option>
                  <Option value="GBP">{t("auto.gbp")}</Option>
                </Select>
              </Form.Item>

              <Form.Item name={['filters', 'mode']} label={t("auto.mode")} initialValue="functional">
                <Select placeholder={t("auto.select_mode")}>
                  <Option value="functional">{t("auto.functional")}</Option>
                  <Option value="txn">{t("auto.transactional")}</Option>
                </Select>
              </Form.Item>

              <Form.Item name={['filters', 'categoryId']} label={t("auto.category")}>
                <Select placeholder={t("auto.select_category")} allowClear>
                  {/* Add category options */}
                </Select>
              </Form.Item>
            </Panel>
          </Collapse>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" loading={loading}>{t("auto.export")}</Button>
              <Button onClick={() => setExportModalVisible(false)}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Schedule Modal */}
      <Modal title={selectedSchedule ? "Edit Schedule" : "Create Schedule"} open={scheduleModalVisible} onCancel={() => {
      setScheduleModalVisible(false);
      setSelectedSchedule(null);
      scheduleForm.resetFields();
    }} footer={null} width={700}>
        <Form form={scheduleForm} layout="vertical" onFinish={handleCreateSchedule}>
          <Form.Item name="name" label={t("auto.schedule_name")} rules={[{
          required: true,
          message: t("auto.please_enter_schedule_name")
        }]}>
            <Input placeholder={t("auto.enter_schedule_name")} />
          </Form.Item>

          <Form.Item name="description" label={t("auto.description")}>
            <Input.TextArea placeholder={t("auto.enter_description")} />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="reportType" label={t("auto.report_type")} rules={[{
              required: true,
              message: t("auto.please_select_report_type")
            }]}>
                <Select placeholder={t("auto.select_report_type")}>
                  <Option value="materials">{t("auto.materials_1")}</Option>
                  <Option value="boms">{t("auto.boms_1")}</Option>
                  <Option value="orders">{t("auto.orders_1")}</Option>
                  <Option value="inventory">{t("auto.inventory")}</Option>
                  <Option value="trial_balance">{t("auto.trial_balance")}</Option>
                  <Option value="balance_sheet">{t("auto.balance_sheet")}</Option>
                  <Option value="profit_loss">{t("auto.profit_loss")}</Option>
                  <Option value="cash_flow">{t("auto.cash_flow")}</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="template" label={t("auto.template")} rules={[{
              required: true,
              message: t("auto.please_select_template")
            }]}>
                <Select placeholder={t("auto.select_template")}>
                  {Object.entries(templates).map(([type, formats]) => Object.entries(formats).map(([format, template]) => <Option key={`${type}_${format}`} value={{
                  type,
                  format,
                  ...template
                }}>
                        {template.name} ({format.toUpperCase()})
                      </Option>))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Divider>{t("auto.schedule_configuration")}</Divider>

          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name={['schedule', 'frequency']} label={t("auto.frequency")} rules={[{
              required: true,
              message: t("auto.please_select_frequency")
            }]}>
                <Select placeholder={t("auto.select_frequency")}>
                  <Option value="daily">{t("auto.daily")}</Option>
                  <Option value="weekly">{t("auto.weekly")}</Option>
                  <Option value="monthly">{t("auto.monthly")}</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name={['schedule', 'time']} label={t("auto.time")} rules={[{
              required: true,
              message: t("auto.please_select_time")
            }]}>
                <TimePicker format="HH:mm" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name={['schedule', 'timezone']} label={t("auto.timezone")}>
                <Select placeholder={t("auto.select_timezone")} defaultValue="UTC">
                  <Option value="UTC">{t("auto.utc")}</Option>
                  <Option value="America/New_York">{t("auto.eastern_time")}</Option>
                  <Option value="America/Chicago">{t("auto.central_time")}</Option>
                  <Option value="America/Denver">{t("auto.mountain_time")}</Option>
                  <Option value="America/Los_Angeles">{t("auto.pacific_time")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Divider>{t("auto.filters")}</Divider>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name={['filters', 'dateRange']} label={t("auto.date_range")}>
                <RangePicker />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name={['filters', 'currency']} label={t("auto.currency")} initialValue="EGP">
                <Select placeholder={t("auto.currency")}>
                  <Option value="EGP">{t("auto.egp")}</Option>
                  <Option value="USD">{t("auto.usd_1")}</Option>
                  <Option value="EUR">{t("auto.eur_1")}</Option>
                  <Option value="GBP">{t("auto.gbp")}</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name={['filters', 'mode']} label={t("auto.mode")} initialValue="functional">
                <Select placeholder={t("auto.mode")}>
                  <Option value="functional">{t("auto.functional")}</Option>
                  <Option value="txn">{t("auto.transactional")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Divider>{t("auto.delivery_options")}</Divider>

          <Form.Item name="deliveryMethod" label={t("auto.delivery_method")} rules={[{
          required: true,
          message: t("auto.please_select_delivery_method")
        }]}>
            <Select placeholder={t("auto.select_delivery_method")}>
              <Option value="file">{t("auto.save_to_file")}</Option>
              <Option value="email">{t("auto.email")}</Option>
              <Option value="ftp">{t("auto.ftp_upload")}</Option>
              <Option value="webhook">{t("auto.webhook")}</Option>
            </Select>
          </Form.Item>

          <Form.Item name="active" label={t("auto.active")} valuePropName="checked" initialValue={true}>
            <Switch />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" loading={loading}>
                {selectedSchedule ? 'Update' : 'Create'}{t("auto.schedule")}</Button>
              <Button onClick={() => setScheduleModalVisible(false)}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Template Preview Modal */}
      <Modal title={t("auto.template_preview")} open={previewModalVisible} onCancel={() => setPreviewModalVisible(false)} footer={[<Button key="close" onClick={() => setPreviewModalVisible(false)}>{t("auto.close")}</Button>]} width={800}>
        {templatePreview && <div>
            <h3>{templatePreview.name}</h3>
            <p>{templatePreview.description}</p>
            <Tag color="blue">{templatePreview.format}</Tag>

            {templatePreview.fields && <div style={{
          marginTop: 16
        }}>
                <h4>{t("auto.fields")}</h4>
                <div>
                  {templatePreview.fields.map((field, index) => <Tag key={index} style={{
              margin: 4
            }}>
                      {field}
                    </Tag>)}
                </div>
              </div>}

            {templatePreview.sheets && <div style={{
          marginTop: 16
        }}>
                <h4>{t("auto.sheets")}</h4>
                {templatePreview.sheets.map((sheet, index) => <div key={index} style={{
            marginBottom: 8
          }}>
                    <strong>{sheet.name}:</strong>
                    <div>
                      {sheet.fields.map((field, fieldIndex) => <Tag key={fieldIndex} style={{
                margin: 2
              }}>
                          {field}
                        </Tag>)}
                    </div>
                  </div>)}
              </div>}

            {templatePreview.sections && <div style={{
          marginTop: 16
        }}>
                <h4>{t("auto.sections")}</h4>
                {templatePreview.sections.map((section, index) => <div key={index} style={{
            marginBottom: 4
          }}>
                    <Tag color="green">{section.type}</Tag>
                    <span style={{
              marginLeft: 8
            }}>{section.title}</span>
                  </div>)}
              </div>}
          </div>}
      </Modal>

      {/* Clone Template Modal */}
      <Modal title={t("auto.clone_template")} open={cloneModalVisible} onCancel={() => setCloneModalVisible(false)} onOk={submitCloneTemplate} confirmLoading={loading}>
        <Form form={cloneForm} layout="vertical">
          <Form.Item name="newName" label={t("auto.template_name")} rules={[{
          required: true,
          message: t("auto.please_enter_template_name")
        }]}>
            <Input placeholder={t("auto.enter_template_name")} />
          </Form.Item>

          <Form.Item name="newType" label={t("auto.template_type")} rules={[{
          required: true,
          message: t("auto.please_select_template_type")
        }]}>
            <Select placeholder={t("auto.select_template_type")}>
              <Option value="materials">{t("auto.materials_1")}</Option>
              <Option value="orders">{t("auto.orders_1")}</Option>
              <Option value="inventory">{t("auto.inventory")}</Option>
              <Option value="boms">{t("auto.boms_1")}</Option>
              <Option value="reports">{t("auto.reports")}</Option>
            </Select>
          </Form.Item>

          <Form.Item name="newFormat" label={t("auto.export_format")} rules={[{
          required: true,
          message: t("auto.please_select_export_format")
        }]}>
            <Select placeholder={t("auto.select_export_format")}>
              <Option value="excel">{t("auto.excel_xlsx")}</Option>
              <Option value="pdf">{t("auto.pdf_pdf")}</Option>
              <Option value="csv">{t("auto.csv_csv")}</Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>;
};
export default ExportManager;