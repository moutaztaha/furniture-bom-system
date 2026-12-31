import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Modal, Table, Button, Space, Typography, message, Card, Row, Col, Tag, Tooltip, Divider, Timeline, Descriptions, Drawer, Form, Input, Popconfirm, Alert, Tabs, Badge, Empty, Spin, Select } from 'antd';
import { HistoryOutlined, DiffOutlined, RollbackOutlined, EyeOutlined, PlusOutlined, InfoCircleOutlined, ClockCircleOutlined, UserOutlined, EditOutlined, DeleteOutlined, CheckCircleOutlined, ExclamationCircleOutlined } from '@ant-design/icons';
import { bomsAPI } from '../services/api';
const {
  Title,
  Text,
  Paragraph
} = Typography;
const {
  TextArea
} = Input;
const {
  TabPane
} = Tabs;
const {
  Option
} = Select;
const BOMVersioning = ({
  bomId,
  visible,
  onClose,
  bomName
}) => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState([]);
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [versionDetails, setVersionDetails] = useState(null);
  const [compareVisible, setCompareVisible] = useState(false);
  const [compareVersions, setCompareVersions] = useState({
    v1: null,
    v2: null
  });
  const [comparisonData, setComparisonData] = useState(null);
  const [createVersionVisible, setCreateVersionVisible] = useState(false);
  const [changelogVisible, setChangelogVisible] = useState(false);
  const [changelog, setChangelog] = useState([]);
  const [form] = Form.useForm();

  // Load versions when modal opens
  useEffect(() => {
    if (visible && bomId) {
      loadVersions();
      loadChangelog();
    }
  }, [visible, bomId]);

  // Load BOM versions
  const loadVersions = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/boms/${bomId}/versions`);
      const data = await response.json();
      // Ensure data is an array
      setVersions(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading versions:', error);
      message.error('Failed to load BOM versions');
      setVersions([]); // Set empty array on error
    } finally {
      setLoading(false);
    }
  };

  // Load changelog
  const loadChangelog = async () => {
    try {
      const response = await fetch(`/api/boms/${bomId}/changelog`);
      const data = await response.json();
      // Ensure data is an array
      setChangelog(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading changelog:', error);
      message.error('Failed to load changelog');
      setChangelog([]); // Set empty array on error
    }
  };

  // View version details
  const handleViewVersion = async versionNumber => {
    try {
      setLoading(true);
      const response = await fetch(`/api/boms/${bomId}/versions/${versionNumber}`);
      const data = await response.json();
      setVersionDetails(data);
      setSelectedVersion(versionNumber);
    } catch (error) {
      console.error('Error loading version details:', error);
      message.error('Failed to load version details');
    } finally {
      setLoading(false);
    }
  };

  // Create new version
  const handleCreateVersion = async values => {
    try {
      setLoading(true);
      const response = await fetch(`/api/boms/${bomId}/versions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      if (!response.ok) {
        throw new Error('Failed to create version');
      }
      const result = await response.json();
      message.success(`Version ${result.versionNumber} created successfully`);
      setCreateVersionVisible(false);
      form.resetFields();
      loadVersions();
      loadChangelog();
    } catch (error) {
      console.error('Error creating version:', error);
      message.error('Failed to create version');
    } finally {
      setLoading(false);
    }
  };

  // Compare versions
  const handleCompareVersions = async () => {
    if (!compareVersions.v1 || !compareVersions.v2) {
      message.warning('Please select two versions to compare');
      return;
    }
    try {
      setLoading(true);
      const response = await fetch(`/api/boms/${bomId}/versions/${compareVersions.v1}/compare/${compareVersions.v2}`);
      const data = await response.json();
      setComparisonData(data);
    } catch (error) {
      console.error('Error comparing versions:', error);
      message.error('Failed to compare versions');
    } finally {
      setLoading(false);
    }
  };

  // Rollback to version
  const handleRollback = async versionNumber => {
    try {
      setLoading(true);
      const response = await fetch(`/api/boms/${bomId}/rollback/${versionNumber}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          changeNotes: `Rolled back to version ${versionNumber}`,
          createdBy: 'user'
        })
      });
      if (!response.ok) {
        throw new Error('Failed to rollback');
      }
      const result = await response.json();
      message.success(result.message);
      loadVersions();
      loadChangelog();
    } catch (error) {
      console.error('Error rolling back:', error);
      message.error('Failed to rollback to version');
    } finally {
      setLoading(false);
    }
  };

  // Version table columns
  const versionColumns = [{
    title: t("auto.version"),
    dataIndex: 'version_number',
    key: 'version_number',
    render: (version, record) => {
      return <Space>
        <Tag color="blue">{t("auto.v")}{version}</Tag>
        {record.change_type === 'create' && <Tag color="green">{t("auto.initial")}</Tag>}
        {record.change_type === 'auto' && <Tag color="orange">{t("auto.auto")}</Tag>}
      </Space>;
    }
  }, {
    title: t("auto.created"),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleString()
  }, {
    title: t("auto.created_by"),
    dataIndex: 'created_by',
    key: 'created_by',
    render: user => <Space>
      <UserOutlined />
      {user || 'System'}
    </Space>
  }, {
    title: t("auto.items"),
    dataIndex: 'item_count',
    key: 'item_count',
    render: count => <Badge count={count || 0} showZero color="blue" />
  }, {
    title: t("auto.change_notes"),
    dataIndex: 'change_notes',
    key: 'change_notes',
    ellipsis: true,
    render: notes => <Tooltip title={notes}>
      <Text type="secondary">{notes || 'No notes'}</Text>
    </Tooltip>
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
        <Tooltip title={t("auto.view_details")}>
          <Button size="small" icon={<EyeOutlined />} onClick={() => handleViewVersion(record.version_number)} />
        </Tooltip>

        <Tooltip title={t("auto.compare")}>
          <Button size="small" icon={<DiffOutlined />} onClick={() => {
            setCompareVersions({
              ...compareVersions,
              v1: record.version_number
            });
            setCompareVisible(true);
          }} />
        </Tooltip>

        <Tooltip title={t("auto.rollback_to_this_version")}>
          <Popconfirm title={t("auto.rollback_to_this_version_1")} description={t("auto.this_will_create_a_new_version")} onConfirm={() => handleRollback(record.version_number)} okText={t("auto.yes")} cancelText={t("auto.no")}>
            <Button size="small" icon={<RollbackOutlined />} type="primary" ghost />
          </Popconfirm>
        </Tooltip>
      </Space>;
    }
  }];

  // Version items columns
  const versionItemColumns = [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material_name',
    render: name => <Text strong>{name}</Text>
  }, {
    title: t("auto.quantity"),
    dataIndex: 'quantity',
    key: 'quantity',
    render: quantity => <Text>{quantity}</Text>
  }, {
    title: t("auto.unit_cost"),
    dataIndex: 'unit_cost',
    key: 'unit_cost',
    render: cost => <Text>${(cost || 0).toFixed(2)}</Text>
  }, {
    title: t("auto.total_cost"),
    dataIndex: 'total_cost',
    key: 'total_cost',
    render: cost => <Text strong style={{
      color: '#52c41a'
    }}>${(cost || 0).toFixed(2)}</Text>
  }, {
    title: t("auto.notes"),
    dataIndex: 'notes',
    key: 'notes',
    ellipsis: true,
    render: notes => <Text type="secondary">{notes || '-'}</Text>
  }];

  // Render comparison diff
  const renderComparisonDiff = () => {
    if (!comparisonData) return null;
    const {
      differences
    } = comparisonData;
    return <div>
      {/* Basic field differences */}
      {Object.keys(differences.basic).length > 0 && <Card title={t("auto.basic_information_changes")} style={{
        marginBottom: 16
      }}>
        {Object.entries(differences.basic).map(([field, change]) => <Row key={field} gutter={16} style={{
          marginBottom: 8
        }}>
          <Col span={6}>
            <Text strong>{field.replace('_', ' ').toUpperCase()}:</Text>
          </Col>
          <Col span={9}>
            <Text delete type="danger">{change.old || 'Empty'}</Text>
          </Col>
          <Col span={9}>
            <Text strong type="success">{change.new || 'Empty'}</Text>
          </Col>
        </Row>)}
      </Card>}

      {/* Item differences */}
      {(differences.items.added.length > 0 || differences.items.removed.length > 0 || differences.items.modified.length > 0) && <Card title={t("auto.items_changes")}>
        {differences.items.added.length > 0 && <div style={{
          marginBottom: 16
        }}>
          <Title level={5} style={{
            color: '#52c41a'
          }}>
            <PlusOutlined />{t("auto.added_items")}{differences.items.added.length})
          </Title>
          <Table size="small" dataSource={differences.items.added} columns={versionItemColumns} pagination={false} rowKey="name" />
        </div>}

        {differences.items.removed.length > 0 && <div style={{
          marginBottom: 16
        }}>
          <Title level={5} style={{
            color: '#ff4d4f'
          }}>
            <DeleteOutlined />{t("auto.removed_items")}{differences.items.removed.length})
          </Title>
          <Table size="small" dataSource={differences.items.removed} columns={versionItemColumns} pagination={false} rowKey="name" />
        </div>}

        {differences.items.modified.length > 0 && <div>
          <Title level={5} style={{
            color: '#1890ff'
          }}>
            <EditOutlined />{t("auto.modified_items")}{differences.items.modified.length})
          </Title>
          {differences.items.modified.map((item, index) => {
            return <Card key={index} size="small" style={{
              marginBottom: 8
            }}>
              <Title level={5}>{item.name}</Title>
              <Row gutter={16}>
                <Col span={12}>
                  <Text strong>{t("auto.old")}</Text> {item.old.quantity} @ ${item.old.unitCost}
                </Col>
                <Col span={12}>
                  <Text strong>{t("auto.new")}</Text> {item.new.quantity} @ ${item.new.unitCost}
                </Col>
              </Row>
            </Card>;
          })}
        </div>}
      </Card>}

      {Object.keys(differences.basic).length === 0 && differences.items.added.length === 0 && differences.items.removed.length === 0 && differences.items.modified.length === 0 && <Empty description={t("auto.no_differences_found_between_t")} />}
    </div>;
  };
  return <>
    {/* Main Versioning Modal */}
    <Modal title={<Space>
      <HistoryOutlined />{t("auto.version_history_1")}{bomName}
    </Space>} open={visible} onCancel={onClose} width={1200} footer={[<Button key="changelog" icon={<ClockCircleOutlined />} onClick={() => setChangelogVisible(true)}>{t("auto.view_changelog")}</Button>, <Button key="compare" icon={<DiffOutlined />} onClick={() => setCompareVisible(true)}>{t("auto.compare_versions")}</Button>, <Button key="create" type="primary" icon={<PlusOutlined />} onClick={() => setCreateVersionVisible(true)}>{t("auto.create_version")}</Button>, <Button key="close" onClick={onClose}>{t("auto.close")}</Button>]}>
      <Spin spinning={loading}>
        <Tabs defaultActiveKey="versions">
          <TabPane tab="Version History" key="versions">
            <Table columns={versionColumns} dataSource={versions} rowKey="id" pagination={{
              pageSize: 10
            }} size="small" />
          </TabPane>

          {selectedVersion && versionDetails && <TabPane tab={`Version ${selectedVersion} Details`} key="details">
            <Card title={`Version ${selectedVersion} - ${versionDetails.name}`} style={{
              marginBottom: 16
            }}>
              <Descriptions column={2}>
                <Descriptions.Item label={t("auto.created_1")}>{new Date(versionDetails.created_at).toLocaleString()}</Descriptions.Item>
                <Descriptions.Item label={t("auto.created_by")}>{versionDetails.created_by || 'System'}</Descriptions.Item>
                <Descriptions.Item label={t("auto.change_type")}>{versionDetails.change_type}</Descriptions.Item>
                <Descriptions.Item label={t("auto.items_count")}>{versionDetails.items?.length || 0}</Descriptions.Item>
                <Descriptions.Item label={t("auto.change_notes")} span={2}>{versionDetails.change_notes || 'No notes'}</Descriptions.Item>
              </Descriptions>
            </Card>

            <Card title={t("auto.items_in_this_version")}>
              <Table columns={versionItemColumns} dataSource={versionDetails.items || []} rowKey="id" pagination={false} size="small" />
            </Card>
          </TabPane>}
        </Tabs>
      </Spin>
    </Modal>

    {/* Create Version Modal */}
    <Modal title={t("auto.create_new_version")} open={createVersionVisible} onCancel={() => {
      setCreateVersionVisible(false);
      form.resetFields();
    }} footer={null} width={500}>
      <Alert title={t("auto.create_version")} description={t("auto.this_will_create_a_snapshot_of")} type="info" showIcon style={{
        marginBottom: 16
      }} />

      <Form form={form} layout="vertical" onFinish={handleCreateVersion}>
        <Form.Item name="changeNotes" label={t("auto.change_notes")} rules={[{
          required: true,
          message: t("auto.please_enter_change_notes")
        }]}>
          <TextArea rows={4} placeholder={t("auto.describe_what_changed_in_this")} />
        </Form.Item>

        <Form.Item name="createdBy" label={t("auto.created_by")} initialValue="user">
          <Input placeholder={t("auto.enter_your_name_or_id")} />
        </Form.Item>

        <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => {
              setCreateVersionVisible(false);
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit" loading={loading}>{t("auto.create_version")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* Compare Versions Modal */}
    <Modal title={t("auto.compare_versions")} open={compareVisible} onCancel={() => {
      setCompareVisible(false);
      setComparisonData(null);
      setCompareVersions({
        v1: null,
        v2: null
      });
    }} width={1000} footer={[<Button key="close" onClick={() => {
      setCompareVisible(false);
      setComparisonData(null);
      setCompareVersions({
        v1: null,
        v2: null
      });
    }}>{t("auto.close")}</Button>]}>
      <Row gutter={16} style={{
        marginBottom: 16
      }}>
        <Col span={10}>
          <Text strong>{t("auto.version_1")}</Text>
          <Select style={{
            width: '100%'
          }} placeholder={t("auto.select_first_version")} value={compareVersions.v1} onChange={value => setCompareVersions({
            ...compareVersions,
            v1: value
          })}>
            {versions.map(v => {
              return <Option key={v.version_number} value={v.version_number}>{t("auto.version")}{v.version_number} - {new Date(v.created_at).toLocaleDateString()}
              </Option>;
            })}
          </Select>
        </Col>

        <Col span={4} style={{
          textAlign: 'center',
          paddingTop: '30px'
        }}>
          <Button type="primary" icon={<DiffOutlined />} onClick={handleCompareVersions} disabled={!compareVersions.v1 || !compareVersions.v2} loading={loading}>{t("auto.compare")}</Button>
        </Col>

        <Col span={10}>
          <Text strong>{t("auto.version_2")}</Text>
          <Select style={{
            width: '100%'
          }} placeholder={t("auto.select_second_version")} value={compareVersions.v2} onChange={value => setCompareVersions({
            ...compareVersions,
            v2: value
          })}>
            {versions.map(v => {
              return <Option key={v.version_number} value={v.version_number}>{t("auto.version")}{v.version_number} - {new Date(v.created_at).toLocaleDateString()}
              </Option>;
            })}
          </Select>
        </Col>
      </Row>

      {comparisonData && renderComparisonDiff()}
    </Modal>

    {/* Changelog Modal */}
    < Modal title={t("auto.change_log")} open={changelogVisible} onCancel={() => setChangelogVisible(false)} width={800} footer={[<Button key="close" onClick={() => setChangelogVisible(false)}>{t("auto.close")}</Button>]} >
      <Timeline>
        {changelog.map((entry, index) => {
          const getDot = () => {
            if (entry.change_type === 'create') return <CheckCircleOutlined style={{ color: '#52c41a' }} />;
            if (entry.change_type === 'update') return <EditOutlined style={{ color: '#1890ff' }} />;
            if (entry.change_type === 'delete') return <DeleteOutlined style={{ color: '#ff4d4f' }} />;
            return <InfoCircleOutlined style={{ color: '#faad14' }} />;
          };
          return <Timeline.Item key={index} dot={getDot()}>
            <Card size="small">
              <Space orientation="vertical" style={{
                width: '100%'
              }}>
                <div>
                  <Text strong>{entry.change_notes}</Text>
                  <Tag color="blue" style={{
                    marginLeft: 8
                  }}>{t("auto.v")}{entry.version_number}</Tag>
                </div>
                <Text type="secondary">
                  {new Date(entry.changed_at).toLocaleString()}{t("auto.by")}{entry.changed_by || 'System'}
                </Text>
                {entry.change_details && <Text type="secondary" style={{
                  fontSize: '12px'
                }}>
                  {JSON.stringify(JSON.parse(entry.change_details), null, 2)}
                </Text>}
              </Space>
            </Card>
          </Timeline.Item>;
        })}
      </Timeline>

      {changelog.length === 0 && <Empty description={t("auto.no_changelog_entries_found")} />}
    </Modal >
  </>;
};
export default BOMVersioning;