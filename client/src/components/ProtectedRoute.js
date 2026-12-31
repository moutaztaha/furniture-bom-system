import { useLocalization } from "../context/LocalizationContext";
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Spin, Result, Button } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '../context/AuthContext';
const ProtectedRoute = ({
  children,
  requiredPermission = null,
  requiredRole = null,
  fallbackPath = '/login'
}) => {
  const {
    t
  } = useLocalization();
  const {
    isAuthenticated,
    user,
    loading,
    hasPermission,
    hasRole
  } = useAuth();
  const location = useLocation();

  // Show loading spinner while checking authentication
  if (loading) {
    // For development, bypass authentication if no token exists
    const isDevelopment = process.env.NODE_ENV === 'development';
    const hasToken = localStorage.getItem('token');
    if (isDevelopment && !hasToken) {
      // Auto-authenticate for development
      localStorage.setItem('token', 'dev-token');
      localStorage.setItem('user', JSON.stringify({
        id: 1,
        username: 'admin',
        role: 'admin',
        permissions: ['manage_materials', 'manage_boms', 'manage_orders', 'manage_users', 'view_reports', 'manage_accounting']
      }));
      window.location.reload();
      return null;
    }
    return <div style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '50vh'
    }}>
        <Spin size="large" tip="Checking authentication...">
          <div style={{
          padding: 50
        }} />
        </Spin>
      </div>;
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated || !user) {
    return <Navigate to={fallbackPath} state={{
      from: location
    }} replace />;
  }

  // Check role-based access
  if (requiredRole && !hasRole(requiredRole)) {
    return <Result status="403" title="403" subTitle="Sorry, you don't have permission to access this page." icon={<LockOutlined style={{
      color: '#ff4d4f'
    }} />} extra={<div>
            <p>{t("auto.required_role")}<strong>{requiredRole}</strong></p>
            <p>{t("auto.your_role")}<strong>{user.role}</strong></p>
            <Button type="primary" onClick={() => window.history.back()}>{t("auto.go_back")}</Button>
          </div>} />;
  }

  // Check permission-based access
  if (requiredPermission && !hasPermission(requiredPermission)) {
    return <Result status="403" title={t("auto.access_denied")} subTitle="You don't have the required permission to access this feature." icon={<UserOutlined style={{
      color: '#ff4d4f'
    }} />} extra={<div>
            <p>{t("auto.required_permission")}<strong>{requiredPermission}</strong></p>
            <p>{t("auto.contact_your_administrator_if")}</p>
            <Button type="primary" onClick={() => window.history.back()}>{t("auto.go_back")}</Button>
          </div>} />;
  }

  // Render the protected content
  return children;
};

// Higher-order component for protecting components
export const withProtection = (Component, requiredPermission = null, requiredRole = null) => {
  return function ProtectedComponent(props) {
    return <ProtectedRoute requiredPermission={requiredPermission} requiredRole={requiredRole}>
        <Component {...props} />
      </ProtectedRoute>;
  };
};

// Specific role-based route components
export const AdminRoute = ({
  children
}) => <ProtectedRoute requiredRole="admin">
    {children}
  </ProtectedRoute>;
export const ProductionManagerRoute = ({
  children
}) => <ProtectedRoute requiredRole="production_manager">
    {children}
  </ProtectedRoute>;
export const ProductionEngineerRoute = ({
  children
}) => <ProtectedRoute requiredRole="production_engineer">
    {children}
  </ProtectedRoute>;
export const AccountantRoute = ({
  children
}) => <ProtectedRoute requiredRole="accountant">
    {children}
  </ProtectedRoute>;

// Permission-based route components
export const MaterialManagementRoute = ({
  children
}) => <ProtectedRoute requiredPermission="manage_materials">
    {children}
  </ProtectedRoute>;
export const UserManagementRoute = ({
  children
}) => <ProtectedRoute requiredPermission="manage_users">
    {children}
  </ProtectedRoute>;
export const ViewOnlyRoute = ({
  children
}) => <ProtectedRoute requiredPermission="view_boms">
    {children}
  </ProtectedRoute>;
export default ProtectedRoute;