import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, Select, message, Popconfirm, Space, Card, Typography, Tag, Tooltip, Row, Col, Statistic, Switch, DatePicker, Divider, Tabs } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, UserOutlined, TeamOutlined, KeyOutlined, EyeOutlined, LockOutlined, UnlockOutlined, SafetyOutlined } from '@ant-design/icons';
import { useAuth } from '../context/AuthContext';
import authService from '../services/authService';
import PermissionMatrix from './PermissionMatrix';
import { permissionsAPI } from '../services/api';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const UserManagement = () => {
  const {
    t
  } = useLocalization();
  const {
    hasPermission,
    user: currentUser
  } = useAuth();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form] = Form.useForm();
  const [passwordForm] = Form.useForm();
  const [userActivities, setUserActivities] = useState([]);
  const [activityModalVisible, setActivityModalVisible] = useState(false);
  useEffect(() => {
    fetchUsers();
    fetchRoles();
  }, []);
  const fetchRoles = async () => {
    try {
      const data = await permissionsAPI.getRoles();
      setRoles(data.map(r => ({
        value: r.name,
        label: r.label,
        description: r.description
      })));
    } catch (error) {
      console.error('Failed to fetch roles:', error);
      message.error('Failed to load roles');
    }
  };
  const fetchUsers = async () => {
    try {
      setLoading(true);
      const response = await authService.getUsers();
      setUsers(response.users || []);
    } catch (error) {
      message.error('Failed to fetch users');
      console.error('Error fetching users:', error);
    } finally {
      setLoading(false);
    }
  };
  const handleCreateUser = async values => {
    try {
      await authService.createUser(values);
      message.success('User created successfully');
      setModalVisible(false);
      form.resetFields();
      fetchUsers();
    } catch (error) {
      message.error(error.message || 'Failed to create user');
    }
  };
  const handleUpdateUser = async values => {
    try {
      await authService.updateUser(editingUser.id, values);
      message.success('User updated successfully');
      setModalVisible(false);
      form.resetFields();
      setEditingUser(null);
      fetchUsers();
    } catch (error) {
      message.error(error.message || 'Failed to update user');
    }
  };
  const handleDeleteUser = async userId => {
    if (userId === currentUser.id) {
      message.error('You cannot delete your own account');
      return;
    }
    try {
      await authService.deleteUser(userId);
      message.success('User deleted successfully');
      fetchUsers();
    } catch (error) {
      message.error(error.message || 'Failed to delete user');
    }
  };
  const handleToggleUserStatus = async (userId, isActive) => {
    if (userId === currentUser.id) {
      message.error('You cannot deactivate your own account');
      return;
    }
    try {
      await authService.updateUser(userId, {
        is_active: isActive
      });
      message.success(`User ${isActive ? 'activated' : 'deactivated'} successfully`);
      fetchUsers();
    } catch (error) {
      message.error(error.message || 'Failed to update user status');
    }
  };
  const handleChangePassword = async values => {
    try {
      await authService.changeUserPassword(editingUser.id, values.new_password);
      message.success('Password changed successfully');
      setPasswordModalVisible(false);
      passwordForm.resetFields();
      setEditingUser(null);
    } catch (error) {
      message.error(error.message || 'Failed to change password');
    }
  };
  const handleViewActivity = async userId => {
    try {
      setLoading(true);
      const response = await authService.getUserActivity(userId);
      setUserActivities(response.data || []);
      setActivityModalVisible(true);
    } catch (error) {
      message.error('Failed to fetch user activity');
    } finally {
      setLoading(false);
    }
  };
  const onFinish = values => {
    if (editingUser) {
      handleUpdateUser(values);
    } else {
      handleCreateUser(values);
    }
  };
  const columns = [{
    title: t('users.username'),
    dataIndex: 'username',
    key: 'username',
    render: (text, record) => {
      return <Space>
          <UserOutlined />
          <span>{text}</span>
          {record.id === currentUser.id && <Tag color="blue">{t("auto.you")}</Tag>}
        </Space>;
    }
  }, {
    title: t('users.fullName'),
    dataIndex: 'full_name',
    key: 'full_name'
  }, {
    title: t('common.email'),
    dataIndex: 'email',
    key: 'email'
  }, {
    title: t('users.role'),
    dataIndex: 'role',
    key: 'role',
    render: role => {
      const roleInfo = roles.find(r => r.value === role);
      return <Tooltip title={roleInfo?.description}>
            <Tag color={role === 'admin' ? 'red' : role === 'production_manager' ? 'blue' : role === 'accountant' ? 'green' : 'default'}>
              {roleInfo?.label || role}
            </Tag>
          </Tooltip>;
    }
  }, {
    title: t('common.status'),
    dataIndex: 'is_active',
    key: 'is_active',
    render: (isActive, record) => <Switch checked={isActive} onChange={checked => handleToggleUserStatus(record.id, checked)} disabled={record.id === currentUser.id || !hasPermission('users', 'update')} checkedChildren="Active" unCheckedChildren="Inactive" />
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('users.lastLogin'),
    dataIndex: 'last_login',
    key: 'last_login',
    render: date => date ? new Date(date).toLocaleDateString() : 'Never'
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 250,
    render: (_, record) => {
      return <Space>
          {hasPermission('users', 'update') && <Tooltip title={t("auto.edit_user")}>
              <Button type="primary" size="small" icon={<EditOutlined />} onClick={() => {
            setEditingUser(record);
            form.setFieldsValue({
              username: record.username,
              email: record.email,
              fullName: record.full_name,
              role: record.role
            });
            setModalVisible(true);
          }} />
            </Tooltip>}

          {hasPermission('users', 'update') && <Tooltip title={t("auto.change_password")}>
              <Button size="small" icon={<KeyOutlined />} onClick={() => {
            setEditingUser(record);
            setPasswordModalVisible(true);
          }} />
            </Tooltip>}

          <Tooltip title={t("auto.view_activity")}>
            <Button size="small" icon={<EyeOutlined />} onClick={() => handleViewActivity(record.id)} />
          </Tooltip>

          {hasPermission('users', 'delete') && record.id !== currentUser.id && <Tooltip title={t("auto.delete_user")}>
              <Popconfirm title={t("auto.are_you_sure_you_want_to_delet_4")} description={t("auto.this_action_cannot_be_undone")} onConfirm={() => handleDeleteUser(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
                <Button danger size="small" icon={<DeleteOutlined />} />
              </Popconfirm>
            </Tooltip>}
        </Space>;
    }
  }];
  const activityColumns = [{
    title: t("auto.action"),
    dataIndex: 'action',
    key: 'action'
  }, {
    title: t("auto.details"),
    dataIndex: 'details',
    key: 'details'
  }, {
    title: t("auto.ip_address_1"),
    dataIndex: 'ip_address',
    key: 'ip_address'
  }, {
    title: t("auto.timestamp"),
    dataIndex: 'timestamp',
    key: 'created_at',
    render: date => new Date(date).toLocaleString()
  }];

  // Calculate statistics
  const totalUsers = users.length;
  const activeUsers = users.filter(user => user.is_active).length;
  const adminUsers = users.filter(user => user.role === 'admin').length;
  return <div>
      {/* Header */}
      <div style={{
      marginBottom: '24px'
    }}>
        <Title level={2}>{t("auto.user_management")}</Title>
        <Text type="secondary">{t("auto.manage_system_users_roles_and")}</Text>
      </div>

      <Tabs defaultActiveKey="users" items={[{
      key: 'users',
      label: <span>
                <TeamOutlined />{t("auto.users")}</span>,
      children: <>
                {/* Statistics */}
                <Row gutter={16} style={{
          marginBottom: '24px'
        }}>
                  <Col span={8}>
                    <Card>
                      <Statistic title={t("auto.total_users")} value={totalUsers} prefix={<TeamOutlined />} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card>
                      <Statistic title={t("auto.active_users")} value={activeUsers} prefix={<UserOutlined />} styles={{
                content: {
                  color: '#3f8600'
                }
              }} />
                    </Card>
                  </Col>
                  <Col span={8}>
                    <Card>
                      <Statistic title={t("auto.administrators")} value={adminUsers} prefix={<LockOutlined />} styles={{
                content: {
                  color: '#cf1322'
                }
              }} />
                    </Card>
                  </Col>
                </Row>

                {/* Action Buttons */}
                {hasPermission('users', 'create') && <div style={{
          marginBottom: '16px'
        }}>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => {
            setEditingUser(null);
            form.resetFields();
            setModalVisible(true);
          }}>{t("auto.add_user")}</Button>
                  </div>}

                {/* Users Table */}
                <Table columns={columns} dataSource={users} rowKey="id" loading={loading} pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} users`
        }} />
              </>
    }, {
      key: 'permissions',
      label: <span>
                <SafetyOutlined />{t("auto.permissions")}</span>,
      children: <PermissionMatrix />
    }]} />


      {/* User Form Modal */}
      <Modal title={editingUser ? 'Edit User' : 'Add User'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      form.resetFields();
      setEditingUser(null);
    }} footer={null} width={600}>
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Form.Item name="username" label={t("auto.username")} rules={[{
          required: true,
          message: t("auto.please_enter_username")
        }, {
          min: 3,
          message: t("auto.username_must_be_at_least_3_ch")
        }]}>
            <Input placeholder={t("auto.enter_username")} />
          </Form.Item>

          <Form.Item name="fullName" label={t("auto.full_name")} rules={[{
          required: true,
          message: t("auto.please_enter_full_name")
        }]}>
            <Input placeholder={t("auto.enter_full_name")} />
          </Form.Item>

          <Form.Item name="email" label={t("auto.email")} rules={[{
          required: true,
          message: t("auto.please_enter_email")
        }, {
          type: 'email',
          message: t("auto.please_enter_a_valid_email")
        }]}>
            <Input placeholder={t("auto.enter_email_address")} />
          </Form.Item>

          {!editingUser && <Form.Item name="password" label={t("auto.password")} rules={[{
          required: true,
          message: t("auto.please_enter_password")
        }, {
          min: 6,
          message: t("auto.password_must_be_at_least_6_ch")
        }]}>
              <Input.Password placeholder={t("auto.enter_password")} />
            </Form.Item>}

          <Form.Item name="role" label={t("auto.role")} rules={[{
          required: true,
          message: t("auto.please_select_a_role")
        }]}>
            <Select placeholder={t("auto.select_user_role")}>
              {roles.map(role => <Option key={role.value} value={role.value}>
                  <div>
                    <div>{role.label}</div>
                    <Text type="secondary" style={{
                  fontSize: '12px'
                }}>
                      {role.description}
                    </Text>
                  </div>
                </Option>)}
            </Select>
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingUser ? 'Update User' : 'Create User'}
              </Button>
              <Button onClick={() => {
              setModalVisible(false);
              form.resetFields();
              setEditingUser(null);
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Password Change Modal */}
      <Modal title={t("auto.change_password")} open={passwordModalVisible} onCancel={() => {
      setPasswordModalVisible(false);
      passwordForm.resetFields();
      setEditingUser(null);
    }} footer={null}>
        <Form form={passwordForm} layout="vertical" onFinish={handleChangePassword}>
          <Form.Item name="new_password" label={t("auto.new_password")} rules={[{
          required: true,
          message: t("auto.please_enter_new_password")
        }, {
          min: 6,
          message: t("auto.password_must_be_at_least_6_ch")
        }]}>
            <Input.Password placeholder={t("auto.enter_new_password")} />
          </Form.Item>

          <Form.Item name="confirm_password" label={t("auto.confirm_password")} dependencies={['new_password']} rules={[{
          required: true,
          message: t("auto.please_confirm_password")
        }, ({
          getFieldValue
        }) => ({
          validator(_, value) {
            if (!value || getFieldValue('new_password') === value) {
              return Promise.resolve();
            }
            return Promise.reject(new Error('Passwords do not match'));
          }
        })]}>
            <Input.Password placeholder={t("auto.confirm_new_password")} />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">{t("auto.change_password")}</Button>
              <Button onClick={() => {
              setPasswordModalVisible(false);
              passwordForm.resetFields();
              setEditingUser(null);
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* User Activity Modal */}
      <Modal title={t("auto.user_activity_log")} open={activityModalVisible} onCancel={() => setActivityModalVisible(false)} footer={[<Button key="close" onClick={() => setActivityModalVisible(false)}>{t("auto.close")}</Button>]} width={800}>
        <Table columns={activityColumns} dataSource={userActivities} rowKey="id" pagination={{
        pageSize: 10,
        showSizeChanger: false
      }} size="small" />
      </Modal>
    </div>;
};
export default UserManagement;