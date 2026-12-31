import { useLocalization } from "../context/LocalizationContext";
/**
 * Permission Matrix Component
 * Interactive UI for managing role-based permissions
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Switch, Select, Button, Space, message, Tooltip, Tag, Modal, Spin, Alert, Typography, Popconfirm, Form, Input } from 'antd';
import { SafetyOutlined, CopyOutlined, ReloadOutlined, CheckCircleOutlined, CloseCircleOutlined, UserOutlined, LockOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { permissionsAPI } from '../services/api';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;

// Role display colors
const ROLE_COLORS = {
  admin: 'red',
  production_manager: 'blue',
  production_engineer: 'green',
  accountant: 'purple',
  viewer: 'default'
};
const PermissionMatrix = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schema, setSchema] = useState({
    resources: [],
    roles: []
  });
  const [matrix, setMatrix] = useState({});
  const [rolesList, setRolesList] = useState([]);
  const [selectedRole, setSelectedRole] = useState('admin');
  const [copyModalVisible, setCopyModalVisible] = useState(false);
  const [copyFromRole, setCopyFromRole] = useState(null);
  const [createRoleModalVisible, setCreateRoleModalVisible] = useState(false);
  const [newRoleForm] = Form.useForm();

  // Fetch permissions on mount
  const fetchPermissions = useCallback(async () => {
    try {
      setLoading(true);
      const [matrixData, rolesData] = await Promise.all([permissionsAPI.getMatrix(), permissionsAPI.getRoles()]);
      if (matrixData) {
        setSchema(matrixData.schema || {
          resources: [],
          roles: []
        });
        setMatrix(matrixData.matrix || {});
      }
      if (rolesData) {
        setRolesList(rolesData);
      }
    } catch (error) {
      console.error('Failed to fetch permissions:', error);
      message.error('Failed to load permissions');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    fetchPermissions();
  }, [fetchPermissions]);

  // Toggle a single permission
  const handleTogglePermission = async (resource, action, currentValue) => {
    const newValue = !currentValue;

    // Optimistic update
    setMatrix(prev => ({
      ...prev,
      [selectedRole]: {
        ...prev[selectedRole],
        [resource]: {
          ...prev[selectedRole]?.[resource],
          [action]: newValue
        }
      }
    }));
    try {
      await permissionsAPI.updatePermission({
        role: selectedRole,
        resource,
        action,
        allowed: newValue
      });
      message.success(`Permission ${newValue ? 'granted' : 'revoked'}`);
    } catch (error) {
      console.error('Failed to update permission:', error);
      message.error('Failed to update permission');
      // Revert on error
      setMatrix(prev => ({
        ...prev,
        [selectedRole]: {
          ...prev[selectedRole],
          [resource]: {
            ...prev[selectedRole]?.[resource],
            [action]: currentValue
          }
        }
      }));
    }
  };

  // Reset role to defaults
  const handleResetDefaults = async () => {
    try {
      setSaving(true);
      await permissionsAPI.reset(selectedRole);
      message.success('Permissions reset to defaults');
      await fetchPermissions();
    } catch (error) {
      console.error('Failed to reset permissions:', error);
      message.error('Failed to reset permissions');
    } finally {
      setSaving(false);
    }
  };

  // Copy permissions from another role
  const handleCopyPermissions = async () => {
    if (!copyFromRole) {
      message.warning('Please select a role to copy from');
      return;
    }
    try {
      setSaving(true);
      await permissionsAPI.copy({
        fromRole: copyFromRole,
        toRole: selectedRole
      });
      message.success(`Permissions copied successfully`);
      setCopyModalVisible(false);
      setCopyFromRole(null);
      await fetchPermissions();
    } catch (error) {
      console.error('Failed to copy permissions:', error);
      message.error('Failed to copy permissions');
    } finally {
      setSaving(false);
    }
  };

  // Create new role
  const handleCreateRole = async values => {
    try {
      setSaving(true);
      await permissionsAPI.createRole(values);
      message.success('Role created successfully');
      setCreateRoleModalVisible(false);
      newRoleForm.resetFields();
      await fetchPermissions();
    } catch (error) {
      console.error('Failed to create role:', error);
      message.error(error.message || 'Failed to create role');
    } finally {
      setSaving(false);
    }
  };

  // Delete role
  const handleDeleteRole = async () => {
    if (selectedRole === 'admin') return;
    try {
      setSaving(true);
      await permissionsAPI.deleteRole(selectedRole);
      message.success('Role deleted successfully');
      setSelectedRole('admin');
      await fetchPermissions();
    } catch (error) {
      console.error('Failed to delete role:', error);
      message.error(error.message || 'Failed to delete role');
    } finally {
      setSaving(false);
    }
  };

  // Helpers
  const getRoleLabel = roleKey => {
    const r = rolesList.find(x => x.name === roleKey);
    return r ? r.label : roleKey;
  };
  const isSystemRole = roleKey => {
    const r = rolesList.find(x => x.name === roleKey);
    return r ? r.is_system : false;
  };

  // Build table columns - collect all unique actions across all resources
  const allActions = [...new Set(schema.resources.flatMap(r => r.actions))];
  const columns = [{
    title: t("auto.resource"),
    dataIndex: 'label',
    key: 'label',
    fixed: 'left',
    width: 180,
    render: (text, record) => <Space>
                    <LockOutlined />
                    <span style={{
        fontWeight: 500
      }}>{text}</span>
                </Space>
  }, ...allActions.map(action => ({
    title: <Tooltip title={`Permission to ${action}`}>
                    <span style={{
        textTransform: 'capitalize'
      }}>{action}</span>
                </Tooltip>,
    dataIndex: action,
    key: action,
    align: 'center',
    width: 100,
    render: (_, record) => {
      const resourcePerms = matrix[selectedRole]?.[record.key] || {};
      const hasAction = record.actions?.includes(action);
      if (!hasAction) {
        return <Text type="secondary">—</Text>;
      }
      const allowed = resourcePerms[action] || false;
      return <Switch size="small" checked={allowed} onChange={() => handleTogglePermission(record.key, action, allowed)} checkedChildren={<CheckCircleOutlined />} unCheckedChildren={<CloseCircleOutlined />} disabled={loading} />;
    }
  }))];

  // Prepare table data
  const tableData = schema.resources.map(r => ({
    key: r.key,
    label: r.label,
    actions: r.actions
  }));

  // Count permissions for current role
  const countPermissions = () => {
    const rolePerms = matrix[selectedRole] || {};
    let granted = 0;
    let total = 0;
    schema.resources.forEach(r => {
      r.actions.forEach(a => {
        total++;
        if (rolePerms[r.key]?.[a]) granted++;
      });
    });
    return {
      granted,
      total
    };
  };
  const {
    granted,
    total
  } = countPermissions();
  return <Card title={<Space>
                    <SafetyOutlined style={{
      fontSize: 20
    }} />
                    <span>{t("auto.permission_management")}</span>
                </Space>} extra={<Space>
                    <Tag color={ROLE_COLORS[selectedRole] || 'blue'}>
                        <UserOutlined /> {getRoleLabel(selectedRole)}
                    </Tag>
                    <Text type="secondary">
                        {granted}/{total}{t("auto.permissions_granted")}</Text>
                </Space>}>
            {/* Role Selector and Actions */}
            <div style={{
      marginBottom: 16,
      display: 'flex',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8
    }}>
                <Space wrap>
                    <Text strong>{t("auto.select_role")}</Text>
                    <Select value={selectedRole} onChange={setSelectedRole} style={{
          width: 220
        }}>
                        {rolesList.map(role => <Option key={role.name} value={role.name}>
                                <Tag color={ROLE_COLORS[role.name] || 'blue'} style={{
              marginRight: 8
            }}>
                                    {role.label}
                                </Tag>
                            </Option>)}
                    </Select>

                    <Button icon={<PlusOutlined />} onClick={() => setCreateRoleModalVisible(true)}>{t("auto.create_role")}</Button>
                </Space>

                <Space wrap>
                    <Button icon={<CopyOutlined />} onClick={() => setCopyModalVisible(true)} disabled={selectedRole === 'admin'}>{t("auto.copy_from")}</Button>

                    <Popconfirm title={t("auto.reset_to_defaults")} description={t("auto.this_will_replace_all_current")} onConfirm={handleResetDefaults} okText={t("auto.reset")} cancelText={t("auto.cancel")} disabled={selectedRole === 'admin'} // Admin usually doesn't need this, or safe to keep
        >
                        <Button icon={<ReloadOutlined />} loading={saving}>{t("auto.reset")}</Button>
                    </Popconfirm>

                    {!isSystemRole(selectedRole) && <Popconfirm title={t("auto.delete_role")} description={t("auto.this_action_cannot_be_undone_u")} onConfirm={handleDeleteRole} okText={t("auto.delete")} cancelText={t("auto.cancel")}>
                            <Button danger icon={<DeleteOutlined />} loading={saving}>{t("auto.delete_role_1")}</Button>
                        </Popconfirm>}
                </Space>
            </div>

            {/* Admin Warning */}
            {selectedRole === 'admin' && <Alert title={t("auto.administrator_role")} description={t("auto.the_admin_role_has_full_access")} type="warning" showIcon style={{
      marginBottom: 16
    }} />}

            {/* Permission Matrix Table */}
            <Spin spinning={loading}>
                <Table columns={columns} dataSource={tableData} pagination={false} size="small" bordered scroll={{
        x: 1000
      }} rowClassName={(record, index) => index % 2 === 0 ? 'table-row-light' : 'table-row-dark'} />
            </Spin>

            {/* Copy Modal */}
            <Modal title={t("auto.copy_permissions")} open={copyModalVisible} onOk={handleCopyPermissions} onCancel={() => {
      setCopyModalVisible(false);
      setCopyFromRole(null);
    }} confirmLoading={saving}>
                <Space orientation="vertical" style={{
        width: '100%'
      }}>
                    <Text>{t("auto.copy_all_permissions_from_anot")}<Tag color={ROLE_COLORS[selectedRole]}>{getRoleLabel(selectedRole)}</Tag>
                    </Text>
                    <Select placeholder={t("auto.select_source_role")} value={copyFromRole} onChange={setCopyFromRole} style={{
          width: '100%'
        }}>
                        {rolesList.filter(r => r.name !== selectedRole).map(role => <Option key={role.name} value={role.name}>
                                <Tag color={ROLE_COLORS[role.name] || 'blue'}>{role.label}</Tag>
                                {role.label}
                            </Option>)}
                    </Select>
                    <Alert title={t("auto.warning")} description={t("auto.this_will_replace_all_existing")} type="warning" showIcon />
                </Space>
            </Modal>

            {/* Create Role Modal */}
            <Modal title={t("auto.create_new_role")} open={createRoleModalVisible} onOk={() => newRoleForm.submit()} onCancel={() => {
      setCreateRoleModalVisible(false);
      newRoleForm.resetFields();
    }} confirmLoading={saving}>
                <Form form={newRoleForm} layout="vertical" onFinish={handleCreateRole}>
                    <Form.Item name="label" label={t("auto.role_name_display_name")} rules={[{
          required: true,
          message: t("auto.please_enter_role_name")
        }]}>
                        <Input placeholder={t("auto.e_g_senior_supervisor")} />
                    </Form.Item>

                    <Form.Item name="name" label={t("auto.role_id")} tooltip={t("auto.unique_identifier_no_spaces_e")} rules={[{
          required: true,
          message: t("auto.please_enter_role_id")
        }, {
          pattern: /^[a-z0-9_]+$/,
          message: t("auto.only_lowercase_letters_numbers")
        }]}>
                        <Input placeholder={t("auto.e_g_senior_supervisor_1")} />
                    </Form.Item>

                    <Form.Item name="description" label={t("auto.description")}>
                        <Input.TextArea placeholder={t("auto.describe_what_this_role_is_for")} />
                    </Form.Item>
                </Form>
            </Modal>

            {/* CSS for alternating rows */}
            <style jsx="true">{`
        .table-row-light {
          background-color: #fafafa;
        }
        .table-row-dark {
          background-color: #ffffff;
        }
        .ant-switch-checked {
          background-color: #52c41a;
        }
      `}</style>
        </Card>;
};
export default PermissionMatrix;