import { useLocalization } from "../context/LocalizationContext";
/**
 * Backup Manager Component
 * Comprehensive backup management interface with scheduling, monitoring, and cloud storage
 */

import React, { useState, useEffect } from 'react';
import { Card, Table, Button, Modal, Form, Input, Select, Switch, Space, Statistic, Progress, Tag, Tooltip, Alert, Tabs, Row, Col, Divider, Typography, message, Popconfirm, Badge, Timeline, Descriptions, InputNumber, Radio } from 'antd';
import { CloudUploadOutlined, DatabaseOutlined, FolderOutlined, ScheduleOutlined, PlayCircleOutlined, DeleteOutlined, EditOutlined, SettingOutlined, CheckCircleOutlined, ExclamationCircleOutlined, ClockCircleOutlined, SyncOutlined, DownloadOutlined, CloudOutlined, SafetyOutlined, HistoryOutlined, ThunderboltOutlined, FileProtectOutlined, ClearOutlined } from '@ant-design/icons';
import BackupAPI from '../services/backupAPI';
import { apiService } from '../services/apiService';
import useResponsive from '../hooks/useResponsive';
const {
  Title,
  Text,
  Paragraph
} = Typography;
// Removed deprecated TabPane destructuring
const {
  Option
} = Select;
const BackupManager = () => {
  const {
    t
  } = useLocalization();
  const [schedules, setSchedules] = useState([]);
  const [stats, setStats] = useState({});
  const [cloudProviders, setCloudProviders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [manualBackupVisible, setManualBackupVisible] = useState(false);
  const [activeTab, setActiveTab] = useState('schedules');
  const [backups, setBackups] = useState({
    database: [],
    files: [],
    full: []
  });
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [form] = Form.useForm();
  const [manualForm] = Form.useForm();
  const {
    isMobile
  } = useResponsive();
  useEffect(() => {
    loadData();
  }, []);
  useEffect(() => {
    if (activeTab === 'activity') {
      loadData();
    }
  }, [activeTab]);
  const loadData = async () => {
    setLoading(true);
    try {
      const [schedulesData, statsData, providersData] = await Promise.all([BackupAPI.getSchedules(), BackupAPI.getBackupStats(), BackupAPI.getCloudProviders()]);
      setSchedules(schedulesData.data || []);
      setStats(statsData.data || {});
      setCloudProviders(providersData.data || []);
      await loadBackups();
    } catch (error) {
      message.error('Failed to load backup data: ' + error.message);
    } finally {
      setLoading(false);
    }
  };
  const loadBackups = async () => {
    try {
      setBackupsLoading(true);
      const result = await BackupAPI.listBackups();
      setBackups(result.data || result);
    } catch (error) {
      message.error('Failed to load backups list: ' + error.message);
    } finally {
      setBackupsLoading(false);
    }
  };
  const handleCreateSchedule = () => {
    setEditingSchedule(null);
    form.resetFields();
    setModalVisible(true);
  };
  const handleEditSchedule = schedule => {
    setEditingSchedule(schedule);
    form.setFieldsValue({
      ...schedule,
      cloudProvider: schedule.cloudStorage?.provider,
      cloudConfig: schedule.cloudStorage?.config
    });
    setModalVisible(true);
  };
  const handleDeleteSchedule = async scheduleId => {
    try {
      await BackupAPI.deleteSchedule(scheduleId);
      message.success('Backup schedule deleted successfully');
      loadData();
    } catch (error) {
      message.error('Failed to delete schedule: ' + error.message);
    }
  };
  const handleSaveSchedule = async values => {
    try {
      const scheduleData = {
        ...values,
        cloudStorage: values.cloudProvider ? {
          provider: values.cloudProvider,
          config: values.cloudConfig || {}
        } : null
      };
      if (editingSchedule) {
        await BackupAPI.updateSchedule(editingSchedule.id, scheduleData);
        message.success('Backup schedule updated successfully');
      } else {
        await BackupAPI.createSchedule(scheduleData);
        message.success('Backup schedule created successfully');
      }
      setModalVisible(false);
      loadData();
    } catch (error) {
      message.error('Failed to save schedule: ' + error.message);
    }
  };
  const handleManualBackup = async values => {
    try {
      setLoading(true);
      const result = await BackupAPI.executeManualBackup(values);
      const typeLabel = (values.type || 'database').toUpperCase();
      const url = result?.data?.publicUrl;
      if (url) {
        message.success(`Manual ${typeLabel} backup completed. File: ${url}`);
      } else {
        message.success('Manual backup completed successfully');
      }
      setManualBackupVisible(false);
      manualForm.resetFields();

      // Refresh stats after backup
      setTimeout(() => {
        loadData();
      }, 2000);
    } catch (error) {
      message.error('Failed to start manual backup: ' + error.message);
    } finally {
      setLoading(false);
    }
  };
  const handleCleanupOldBackups = async () => {
    try {
      setLoading(true);
      const result = await BackupAPI.cleanupOldBackups();
      message.success(`Cleaned up ${result.deletedCount} old backup files`);
      loadData();
    } catch (error) {
      message.error('Failed to cleanup old backups: ' + error.message);
    } finally {
      setLoading(false);
    }
  };
  const getStatusIcon = status => {
    switch (status) {
      case 'success':
        return <CheckCircleOutlined style={{
          color: '#52c41a'
        }} />;
      case 'error':
        return <ExclamationCircleOutlined style={{
          color: '#ff4d4f'
        }} />;
      case 'running':
        return <SyncOutlined spin style={{
          color: '#1890ff'
        }} />;
      default:
        return <ClockCircleOutlined style={{
          color: '#faad14'
        }} />;
    }
  };
  const getStatusColor = status => {
    switch (status) {
      case 'success':
        return 'success';
      case 'error':
        return 'error';
      case 'running':
        return 'processing';
      default:
        return 'warning';
    }
  };
  const backupColumns = type => [{
    title: t("auto.file"),
    dataIndex: 'name',
    key: 'name',
    render: name => <a href={`/backups/${type}/${name}`} target="_blank" rel="noreferrer">{name}</a>
  }, {
    title: t("auto.date"),
    dataIndex: 'timestamp',
    key: 'date',
    render: t => new Date(t).toLocaleString(),
    sorter: (a, b) => new Date(a.timestamp) - new Date(b.timestamp),
    defaultSortOrder: 'descend'
  }, {
    title: t("auto.size"),
    dataIndex: 'size',
    key: 'size',
    render: s => BackupAPI.formatFileSize(s),
    sorter: (a, b) => a.size - b.size
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
        <Button icon={<DownloadOutlined />} href={`/backups/${type}/${record.name}`}>{t("auto.download")}</Button>
        <Popconfirm title={t("auto.restore_this_type_backup", { defaultValue: `Restore this ${type} backup?`, type })} description={type === 'database' || type === 'full' ? t("auto.this_will_replace_the_current_da", { defaultValue: 'This will replace the current database. Proceed?' }) : t("auto.this_will_overwrite_files_in_upl", { defaultValue: 'This will overwrite files in uploads.' })} onConfirm={() => handleRestore(type, record.name)} okText={t("auto.yes")} cancelText={t("auto.no")}>
          <Button type="primary" icon={<HistoryOutlined />}>{t("auto.restore")}</Button>
        </Popconfirm>
      </Space>;
    }
  }];
  const handleRestore = async (type, name) => {
    try {
      setBackupsLoading(true);
      const res = await BackupAPI.restoreBackup({
        type,
        name,
        force: true
      });
      const msg = res?.message || `Restore started for ${name}`;
      message.success(msg);
      // Wait for backend to come back up after restore
      try {
        message.loading('Waiting for server to restart...', 2);
        await BackupAPI.waitForServerReady(20000, 1000);
      } catch (_) {
        // Even if health check times out, attempt to reload list
      }
      // Automatically invalidate key caches so pages show restored data
      try {
        await apiService.post('/cache/invalidate/materials');
        await apiService.post('/cache/invalidate/inventory');
        await apiService.post('/cache/invalidate/analytics');
        message.success('Materials, inventory, and analytics caches invalidated after restore.');
      } catch (e) {
        console.warn('Auto cache invalidate failed:', e);
      }
      await loadBackups();
    } catch (error) {
      message.error('Restore failed: ' + error.message);
    } finally {
      setBackupsLoading(false);
    }
  };

  // Invalidate materials cache to ensure the Materials page re-queries after restore
  const handleInvalidateMaterialsCache = async () => {
    try {
      setBackupsLoading(true);
      await apiService.post('/cache/invalidate/materials');
      message.success('Materials cache invalidated. Open the Materials tab to reload.');
    } catch (error) {
      console.error('Error invalidating materials cache:', error);
      message.error('Failed to invalidate materials cache');
    } finally {
      setBackupsLoading(false);
    }
  };
  const scheduleColumns = [{
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name',
    render: (text, record) => <Space orientation="vertical" size={0}>
      <Text strong>{text}</Text>
      <Text type="secondary" style={{
        fontSize: '12px'
      }}>
        {record.description}
      </Text>
    </Space>
  }, {
    title: t("auto.type"),
    dataIndex: 'type',
    key: 'type',
    render: type => {
      const config = {
        database: {
          icon: <DatabaseOutlined />,
          color: 'blue',
          text: t("auto.database", { defaultValue: 'Database' })
        },
        files: {
          icon: <FolderOutlined />,
          color: 'green',
          text: t("auto.files", { defaultValue: 'Files' })
        },
        full: {
          icon: <SafetyOutlined />,
          color: 'purple',
          text: t("auto.full_system", { defaultValue: 'Full System' })
        }
      };
      const {
        icon,
        color,
        text
      } = config[type] || {};
      return <Tag icon={icon} color={color}>{text}</Tag>;
    }
  }, {
    title: t("auto.schedule"),
    dataIndex: 'cronExpression',
    key: 'schedule',
    render: cron => <Tooltip title={cron}>
      <Text code>{BackupAPI.parseCronExpression(cron)}</Text>
    </Tooltip>
  }, {
    title: t("auto.status"),
    dataIndex: 'enabled',
    key: 'status',
    render: (enabled, record) => <Space>
      <Badge status={enabled ? 'processing' : 'default'} text={enabled ? t("auto.active", { defaultValue: 'Active' }) : t("auto.disabled", { defaultValue: 'Disabled' })} />
      {record.lastRun && <Tooltip title={`Last run: ${new Date(record.lastRun.timestamp).toLocaleString()}`}>
        {getStatusIcon(record.lastRun.status)}
      </Tooltip>}
    </Space>
  }, {
    title: t("auto.cloud_storage"),
    dataIndex: 'cloudStorage',
    key: 'cloudStorage',
    render: cloudStorage => {
      return cloudStorage ? <Tag icon={<CloudOutlined />} color="cyan">
        {cloudStorage.provider.toUpperCase()}
      </Tag> : <Tag color="default">{t("auto.local_only")}</Tag>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space size="small">
        <Tooltip title={t("auto.edit_schedule")}>
          <Button type="text" icon={<EditOutlined />} onClick={() => handleEditSchedule(record)} />
        </Tooltip>
        <Popconfirm title={t("auto.are_you_sure_you_want_to_delet")} onConfirm={() => handleDeleteSchedule(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
          <Tooltip title={t("auto.delete_schedule")}>
            <Button type="text" danger icon={<DeleteOutlined />} />
          </Tooltip>
        </Popconfirm>
      </Space>;
    }
  }];
  const renderStatsCards = () => {
    return <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.total_backups")} value={stats.totalBackups || 0} prefix={<FileProtectOutlined />} styles={{
            content: {
              color: '#1890ff'
            }
          }} />
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.success_rate")} value={stats.successRate || 0} suffix="%" prefix={<CheckCircleOutlined />} styles={{
            content: {
              color: '#52c41a'
            }
          }} />
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.storage_used")} value={BackupAPI.formatFileSize(stats.totalSize || 0)} prefix={<DatabaseOutlined />} styles={{
            content: {
              color: '#722ed1'
            }
          }} />
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic title={t("auto.active_schedules")} value={schedules.filter(s => s.enabled).length} prefix={<ScheduleOutlined />} styles={{
            content: {
              color: '#fa8c16'
            }
          }} />
        </Card>
      </Col>
    </Row>;
  };
  const renderRecentBackups = () => {
    if (!stats.recentBackups || stats.recentBackups.length === 0) {
      return <Text type="secondary">{t("auto.no_recent_backups_found")}</Text>;
    }
    return <Timeline>
      {stats.recentBackups.map((backup, index) => {
        return <Timeline.Item key={index} dot={getStatusIcon(backup.status)} color={BackupAPI.getBackupStatusColor(backup.status)}>
          <Space orientation="vertical" size={0}>
            <Text strong>{backup.name}</Text>
            <Text type="secondary">
              {new Date(backup.timestamp).toLocaleString()}
            </Text>
            <Text type="secondary">{t("auto.size")}{BackupAPI.formatFileSize(backup.size)}{t("auto._duration")}{BackupAPI.formatDuration(backup.duration)}
            </Text>
          </Space>
        </Timeline.Item>;
      })}
    </Timeline>;
  };
  return <div style={{
    padding: isMobile ? 16 : 24
  }}>
    <div style={{
      marginBottom: 24
    }}>
      <Title level={2}>
        <SafetyOutlined />{t("auto.backup_manager")}</Title>
      <Paragraph>{t("auto.manage_automated_backup_schedu")}</Paragraph>
    </div>

    {renderStatsCards()}

    <Card>
      <Tabs activeKey={activeTab} onChange={setActiveTab} items={[{
        key: 'schedules',
        label: <span>
          <ScheduleOutlined />{t("auto.backup_schedules")}</span>,
        children: <>
          <div style={{
            marginBottom: 16
          }}>
            <Space>
              <Button type="primary" icon={<ScheduleOutlined />} onClick={handleCreateSchedule}>{t("auto.create_schedule")}</Button>
              <Button icon={<PlayCircleOutlined />} onClick={() => setManualBackupVisible(true)}>{t("auto.manual_backup")}</Button>
              <Popconfirm title={t("auto.this_will_delete_old_backup_fi")} onConfirm={handleCleanupOldBackups} okText={t("auto.yes")} cancelText={t("auto.no")}>
                <Button icon={<DeleteOutlined />}>{t("auto.cleanup_old_backups")}</Button>
              </Popconfirm>
            </Space>
          </div>

          <Table columns={scheduleColumns} dataSource={schedules} rowKey="id" loading={loading} pagination={{
            pageSize: 10
          }} scroll={{
            x: 800
          }} />
        </>
      }, {
        key: 'activity',
        label: <span>
          <HistoryOutlined />{t("auto.recent_activity")}</span>,
        children: <Card title={t("auto.recent_backups")} size="small">
          {renderRecentBackups()}
        </Card>
      }, {
        key: 'restore',
        label: <span>
          <FileProtectOutlined />{t("auto.backups_restore")}</span>,
        children: <>
          <Space style={{
            marginBottom: 16
          }}>
            <Button onClick={loadBackups} loading={backupsLoading}>{t("auto.refresh_list")}</Button>
            <Button icon={<ClearOutlined />} onClick={handleInvalidateMaterialsCache} loading={backupsLoading}>{t("auto.refresh_materials_after_restor")}</Button>
          </Space>
          <Tabs items={[{
            key: 'database',
            label: <span><DatabaseOutlined />{t("auto.database")}</span>,
            children: <Table columns={backupColumns('database')} dataSource={(backups.database || []).map((b, i) => ({
              key: i,
              ...b
            }))} loading={backupsLoading} pagination={{
              pageSize: 8
            }} />
          }, {
            key: 'files',
            label: <span><FolderOutlined />{t("auto.files")}</span>,
            children: <Table columns={backupColumns('files')} dataSource={(backups.files || []).map((b, i) => ({
              key: i,
              ...b
            }))} loading={backupsLoading} pagination={{
              pageSize: 8
            }} />
          }, {
            key: 'full',
            label: <span><SafetyOutlined />{t("auto.full_system")}</span>,
            children: <Table columns={backupColumns('full')} dataSource={(backups.full || []).map((b, i) => ({
              key: i,
              ...b
            }))} loading={backupsLoading} pagination={{
              pageSize: 8
            }} />
          }]} />
        </>
      }, {
        key: 'cloud',
        label: <span>
          <CloudOutlined />{t("auto.cloud_storage")}</span>,
        children: <>
          <Row gutter={[16, 16]}>
            {cloudProviders.map(provider => {
              return <Col xs={24} sm={12} lg={8} key={provider.id}>
                <Card title={<Space>
                  <CloudOutlined />
                  {provider.name}
                </Space>} extra={<Tag color={provider.configured ? 'success' : 'default'}>
                  {provider.configured ? t("auto.configured", { defaultValue: 'Configured' }) : t("auto.not_configured", { defaultValue: 'Not Configured' })}
                </Tag>} size="small">
                  <Descriptions column={1} size="small">
                    <Descriptions.Item label={t("auto.type")}>
                      {provider.type}
                    </Descriptions.Item>
                    <Descriptions.Item label={t("auto.status")}>
                      <Badge status={provider.configured ? 'success' : 'default'} text={provider.configured ? t("auto.ready", { defaultValue: 'Ready' }) : t("auto.setup_required", { defaultValue: 'Setup Required' })} />
                    </Descriptions.Item>
                  </Descriptions>
                  {provider.configured && <Button size="small" type="link" onClick={() => BackupAPI.testCloudProvider(provider.id)}>{t("auto.test_connection")}</Button>}
                </Card>
              </Col>;
            })}
          </Row>

          {cloudProviders.length === 0 && <Alert title={t("auto.no_cloud_storage_providers")} description={t("auto.configure_cloud_storage_provid")} type="info" showIcon />}
        </>
      }]} />
    </Card>

    {/* Create/Edit Schedule Modal */}
    <Modal title={editingSchedule ? t("auto.edit_backup_schedule", { defaultValue: 'Edit Backup Schedule' }) : t("auto.create_backup_schedule", { defaultValue: 'Create Backup Schedule' })} open={modalVisible} onCancel={() => setModalVisible(false)} footer={null} width={600}>
      <Form form={form} layout="vertical" onFinish={handleSaveSchedule}>
        <Form.Item name="name" label={t("auto.schedule_name")} rules={[{
          required: true,
          message: t("auto.please_enter_a_schedule_name")
        }]}>
          <Input placeholder={t("auto.e_g_daily_database_backup")} />
        </Form.Item>

        <Form.Item name="description" label={t("auto.description")}>
          <Input.TextArea placeholder={t("auto.optional_description_of_this_b")} rows={2} />
        </Form.Item>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="type" label={t("auto.backup_type")} rules={[{
              required: true,
              message: t("auto.please_select_backup_type")
            }]}>
              <Select placeholder={t("auto.select_backup_type")}>
                <Option value="database">
                  <Space>
                    <DatabaseOutlined />{t("auto.database_only")}</Space>
                </Option>
                <Option value="files">
                  <Space>
                    <FolderOutlined />{t("auto.files_only")}</Space>
                </Option>
                <Option value="full">
                  <Space>
                    <SafetyOutlined />{t("auto.full_system")}</Space>
                </Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="cronExpression" label={t("auto.schedule_cron")} rules={[{
              required: true,
              message: t("auto.please_enter_cron_expression")
            }]}>
              <Input placeholder="0 2 * * *" />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item name="enabled" label={t("auto.enable_schedule")} valuePropName="checked" initialValue={true}>
          <Switch />
        </Form.Item>

        <Divider>{t("auto.retention_policy")}</Divider>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name={['retention', 'local']} label={t("auto.local_retention_days")} initialValue={7}>
              <InputNumber min={1} max={365} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name={['retention', 'cloud']} label={t("auto.cloud_retention_days")} initialValue={30}>
              <InputNumber min={1} max={365} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>

        <Divider>{t("auto.cloud_storage_optional")}</Divider>

        <Form.Item name="cloudProvider" label={t("auto.cloud_provider")}>
          <Select placeholder={t("auto.select_cloud_provider")} allowClear>
            {cloudProviders.filter(p => p.configured).map(provider => <Option key={provider.id} value={provider.id}>
              <Space>
                <CloudOutlined />
                {provider.name}
              </Space>
            </Option>)}
          </Select>
        </Form.Item>

        <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => setModalVisible(false)}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">
              {editingSchedule ? t("auto.update", { defaultValue: 'Update' }) : t("auto.create", { defaultValue: 'Create' })}{t("auto.schedule")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* Manual Backup Modal */}
    <Modal title={t("auto.execute_manual_backup")} open={manualBackupVisible} onCancel={() => setManualBackupVisible(false)} footer={null} width={500}>
      <Form form={manualForm} layout="vertical" onFinish={handleManualBackup}>
        <Form.Item name="type" label={t("auto.backup_type")} rules={[{
          required: true,
          message: t("auto.please_select_backup_type")
        }]} initialValue="database">
          <Radio.Group>
            <Radio.Button value="database">
              <Space>
                <DatabaseOutlined />{t("auto.database")}</Space>
            </Radio.Button>
            <Radio.Button value="files">
              <Space>
                <FolderOutlined />{t("auto.files")}</Space>
            </Radio.Button>
            <Radio.Button value="full">
              <Space>
                <SafetyOutlined />{t("auto.full_system")}</Space>
            </Radio.Button>
          </Radio.Group>
        </Form.Item>

        <Form.Item name="cloudProvider" label={t("auto.upload_to_cloud")}>
          <Select placeholder={t("auto.optional_select_cloud_provider")} allowClear>
            {cloudProviders.filter(p => p.configured).map(provider => <Option key={provider.id} value={provider.id}>
              <Space>
                <CloudOutlined />
                {provider.name}
              </Space>
            </Option>)}
          </Select>
        </Form.Item>

        <Alert title={t("auto.manual_backup")} description={t("auto.this_will_create_an_immediate")} type="info" showIcon style={{
          marginBottom: 16
        }} />

        <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => setManualBackupVisible(false)}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit" icon={<ThunderboltOutlined />} loading={loading}>{t("auto.start_backup")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default BackupManager;