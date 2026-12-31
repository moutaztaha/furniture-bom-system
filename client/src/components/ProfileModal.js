import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Modal, Form, Input, Button, Space, Avatar, Typography, Row, Col, Card, Divider, message, Descriptions, Tag, Upload } from 'antd';
import { UserOutlined, EditOutlined, SaveOutlined, CloseOutlined, MailOutlined, PhoneOutlined, CalendarOutlined, CameraOutlined, LoadingOutlined } from '@ant-design/icons';
import { useAuth } from '../context/AuthContext';
import authService from '../services/authService';
const {
  Title,
  Text
} = Typography;
const ProfileModal = ({
  visible,
  onClose
}) => {
  const {
    t
  } = useLocalization();
  const {
    user,
    updateUser,
    getCurrentUser
  } = useAuth();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);

  // Fetch fresh user data when modal opens
  useEffect(() => {
    if (visible && getCurrentUser) {
      getCurrentUser();
    }
  }, [visible, getCurrentUser]);
  useEffect(() => {
    // Only set form values when editing mode is active (form is rendered)
    // AND form has not been touched by user (to prevent overwriting input)
    if (visible && user && editing && !form.isFieldsTouched()) {
      form.setFieldsValue({
        username: user.username,
        email: user.email,
        full_name: user.full_name || '',
        phone: user.phone || '',
        department: user.department || ''
      });
    }
  }, [visible, user, form, editing]);
  const handleSave = async values => {
    try {
      setLoading(true);

      // Update user profile
      const response = await authService.updateProfile(values);
      if (response.success) {
        message.success('Profile updated successfully');
        updateUser(response.user);
        setEditing(false);
      } else {
        message.error(response.message || 'Failed to update profile');
      }
    } catch (error) {
      console.error('Profile update error:', error);
      message.error('Failed to update profile');
    } finally {
      setLoading(false);
    }
  };
  const handleCancel = () => {
    if (editing) {
      form.setFieldsValue({
        username: user.username,
        email: user.email,
        full_name: user.full_name || '',
        phone: user.phone || '',
        department: user.department || ''
      });
      setEditing(false);
    } else {
      onClose();
    }
  };
  const getRoleColor = role => {
    switch (role) {
      case 'admin':
        return 'red';
      case 'production_manager':
        return 'blue';
      case 'accountant':
        return 'green';
      default:
        return 'default';
    }
  };
  const getRoleLabel = role => {
    switch (role) {
      case 'admin':
        return t("auto.administrator", { defaultValue: 'Administrator' });
      case 'production_manager':
        return t("auto.production_manager", { defaultValue: 'Production Manager' });
      case 'accountant':
        return t("auto.accountant", { defaultValue: 'Accountant' });
      case 'viewer':
        return t("auto.viewer", { defaultValue: 'Viewer' });
      default:
        return role;
    }
  };
  return <Modal title={<Space>
    <UserOutlined />{t("auto.user_profile")}</Space>} open={visible} onCancel={handleCancel} width={600} footer={[
      <Button key="cancel" onClick={handleCancel}>
        {editing ? t("common.cancel") : t("common.close")}
      </Button>,
      editing ? (
        <Button key="save" type="primary" icon={<SaveOutlined />} loading={loading} onClick={() => form.submit()}>
          {t("auto.save_changes")}
        </Button>
      ) : (
        <Button key="edit" type="primary" icon={<EditOutlined />} onClick={() => setEditing(true)}>
          {t("auto.edit_profile")}
        </Button>
      )
    ]}>
    <div style={{
      textAlign: 'center',
      marginBottom: '24px'
    }}>
      <Upload name="avatar" showUploadList={false} beforeUpload={async file => {
        const isImage = file.type.startsWith('image/');
        if (!isImage) {
          message.error('You can only upload image files!');
          return false;
        }
        const isLt5M = file.size / 1024 / 1024 < 5;
        if (!isLt5M) {
          message.error('Image must be smaller than 5MB!');
          return false;
        }
        try {
          const result = await authService.uploadAvatar(file);
          if (result.avatar_url) {
            updateUser({
              avatar_url: result.avatar_url
            });
            message.success('Avatar updated!');
          }
        } catch (err) {
          message.error('Failed to upload avatar');
        }
        return false; // Prevent default upload
      }}>
        <div style={{
          position: 'relative',
          display: 'inline-block',
          cursor: 'pointer'
        }}>
          <Avatar size={100} src={user?.avatar_url ? `http://localhost:3001${user.avatar_url}` : null} icon={!user?.avatar_url && <UserOutlined />} style={{
            marginBottom: '16px',
            objectFit: 'cover',
            objectPosition: 'center top'
          }} />
          <div style={{
            position: 'absolute',
            bottom: 12,
            right: -4,
            background: '#1890ff',
            borderRadius: '50%',
            padding: 4,
            border: '2px solid white'
          }}>
            <CameraOutlined style={{
              color: 'white',
              fontSize: 12
            }} />
          </div>
        </div>
      </Upload>
      <Title level={4} style={{
        margin: 0
      }}>
        {user?.full_name || user?.username}
      </Title>
      <Tag color={getRoleColor(user?.role)} style={{
        marginTop: '8px'
      }}>
        {getRoleLabel(user?.role)}
      </Tag>
    </div>

    <Divider />

    {!editing ? <Descriptions column={1} bordered size="small">
      <Descriptions.Item label={t("auto.username")}>
        <Space>
          <UserOutlined />
          {user?.username}
        </Space>
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.email")}>
        <Space>
          <MailOutlined />
          {user?.email}
        </Space>
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.full_name")}>
        {user?.full_name || 'Not provided'}
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.phone")}>
        <Space>
          <PhoneOutlined />
          {user?.phone || 'Not provided'}
        </Space>
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.department")}>
        {user?.department || 'Not provided'}
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.role")}>
        <Tag color={getRoleColor(user?.role)}>
          {getRoleLabel(user?.role)}
        </Tag>
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.account_created")}>
        <Space>
          <CalendarOutlined />
          {user?.created_at ? new Date(user.created_at).toLocaleDateString() : 'Unknown'}
        </Space>
      </Descriptions.Item>
      <Descriptions.Item label={t("auto.last_login")}>
        <Space>
          <CalendarOutlined />
          {user?.last_login ? new Date(user.last_login).toLocaleString() : 'Never'}
        </Space>
      </Descriptions.Item>
    </Descriptions> : <Form form={form} layout="vertical" onFinish={handleSave}>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item name="username" label={t("auto.username")} rules={[{
            required: true,
            message: t("auto.please_enter_username")
          }, {
            min: 3,
            message: t("auto.username_must_be_at_least_3_ch")
          }]}>
            <Input prefix={<UserOutlined />} placeholder={t("auto.enter_username")} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item name="email" label={t("auto.email")} rules={[{
            required: true,
            message: t("auto.please_enter_email")
          }, {
            type: 'email',
            message: t("auto.please_enter_a_valid_email")
          }]}>
            <Input prefix={<MailOutlined />} placeholder={t("auto.enter_email")} />
          </Form.Item>
        </Col>
      </Row>

      <Form.Item name="full_name" label={t("auto.full_name")}>
        <Input placeholder={t("auto.enter_full_name")} />
      </Form.Item>

      <Row gutter={16}>
        <Col span={12}>
          <Form.Item name="phone" label={t("auto.phone")}>
            <Input prefix={<PhoneOutlined />} placeholder={t("auto.enter_phone_number")} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item name="department" label={t("auto.department")}>
            <Input placeholder={t("auto.enter_department")} />
          </Form.Item>
        </Col>
      </Row>

      <Card size="small" style={{
        backgroundColor: '#f6f6f6'
      }}>
        <Text type="secondary">
          <strong>{t("auto.note")}</strong>{t("auto.your_role_and_account_creation")}</Text>
      </Card>
    </Form>}
  </Modal>;
};
export default ProfileModal;