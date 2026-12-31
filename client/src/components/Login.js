import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Card, Alert, Typography, Space, Spin } from 'antd';
import { UserOutlined, LockOutlined, LoginOutlined } from '@ant-design/icons';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import { useNavigate, useLocation } from 'react-router-dom';
import './Login.css';
const {
  Title,
  Text
} = Typography;
const Login = () => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const {
    login,
    user,
    isAuthenticated
  } = useAuth();
  const {
    t
  } = useLocalization();
  const navigate = useNavigate();
  const location = useLocation();

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated && user) {
      const from = location.state?.from?.pathname || '/';
      navigate(from, {
        replace: true
      });
    }
  }, [isAuthenticated, user, navigate, location]);
  const handleSubmit = async values => {
    setLoading(true);
    setError('');
    try {
      await login(values.username, values.password);

      // Navigation will be handled by the useEffect above
      // after the auth context updates
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };
  const handleFormChange = () => {
    // Clear error when user starts typing
    if (error) {
      setError('');
    }
  };
  return <div className="login-container">
      <div className="login-background">
        <div className="login-overlay" />
      </div>

      <Card className="login-card" variant="outlined">
        <div className="login-header">
          <Title level={2} className="login-title">
            <LoginOutlined className="login-icon" />
            {t('login.title')}
          </Title>
          <Text type="secondary" className="login-subtitle">
            {t('login.subtitle')}
          </Text>
        </div>

        {error && <Alert title={t('login.loginFailed')} description={error} type="error" showIcon closable onClose={() => setError('')} className="login-error" />}

        <Form form={form} name="login" onFinish={handleSubmit} onValuesChange={handleFormChange} layout="vertical" size="large" className="login-form">
          <Form.Item name="username" label={t('login.username')} rules={[{
          required: true,
          message: t('login.usernameRequired')
        }, {
          min: 3,
          message: t('login.usernameMinLength')
        }]}>
            <Input prefix={<UserOutlined />} placeholder={t('login.enterUsername')} autoComplete="username" disabled={loading} />
          </Form.Item>

          <Form.Item name="password" label={t('login.password')} rules={[{
          required: true,
          message: t('login.passwordRequired')
        }, {
          min: 6,
          message: t('login.passwordMinLength')
        }]}>
            <Input.Password prefix={<LockOutlined />} placeholder={t('login.enterPassword')} autoComplete="current-password" disabled={loading} />
          </Form.Item>

          <Form.Item className="login-submit">
            <Button type="primary" htmlType="submit" loading={loading} disabled={loading} block icon={loading ? <Spin size="small" /> : <LoginOutlined />}>
              {loading ? t('login.signingIn') : t('login.signIn')}
            </Button>
          </Form.Item>
        </Form>

        <div className="login-footer">
          <Space orientation="vertical" align="center" size="small">
            <Text type="secondary" className="login-help">
              {t('login.defaultCredentials')}
            </Text>
            <Text type="secondary" className="login-version">
              {t('app.version')} 1.0.0
            </Text>
          </Space>
        </div>
      </Card>
    </div>;
};
export default Login;