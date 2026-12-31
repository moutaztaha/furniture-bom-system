import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Layout, Menu, Button, Typography, Space, Avatar, Dropdown, Drawer, Tooltip, ConfigProvider } from 'antd';
import ar_EG from 'antd/locale/ar_EG';
import en_US from 'antd/locale/en_US';
import {
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  ShoppingCartOutlined,
  AppstoreOutlined,
  TagsOutlined,
  BarChartOutlined,
  AuditOutlined,
  ExportOutlined,
  TeamOutlined,
  UserOutlined,
  SettingOutlined,
  LogoutOutlined,
  LineChartOutlined,
  SafetyOutlined,
  AccountBookOutlined,
  SunOutlined,
  MoonOutlined,
  ThunderboltOutlined,
  // New icons for redesigned sidebar
  ToolOutlined,
  InboxOutlined,
  ScheduleOutlined,
  ShopOutlined,
  BuildOutlined,
  DollarOutlined,
  ControlOutlined,
  SolutionOutlined,
  BoxPlotOutlined,
  ReconciliationOutlined,
  FundProjectionScreenOutlined,
  ContainerOutlined,
  ProfileOutlined,
  RocketOutlined,
  CarOutlined,
  GlobalOutlined
} from '@ant-design/icons';

import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import ApiHealthIndicator from './components/ApiHealthIndicator';
import ProfileModal from './components/ProfileModal';
import SettingsModal from './components/SettingsModal';
import ChatWidget from './components/Chat/ChatWidget';

// Context
import { AuthProvider, useAuth } from './context/AuthContext';
import { useLocalization } from './context/LocalizationContext';
import { AppProvider, useAppContext } from './context/AppContext';

// Hooks
import { useResponsive } from './hooks/useResponsive';

// Utils
import errorMonitor from './utils/errorMonitor';
import logger from './utils/logger';
import { useTheme } from './hooks/useTheme';
import './App.css';

// Components (lazy-loaded heavy pages)
const Dashboard = React.lazy(() => import(/* webpackPrefetch: true */ './components/Dashboard'));
const AdvancedDashboard = React.lazy(() => import('./components/AdvancedDashboard'));
const MRPWizard = React.lazy(() => import('./components/MRPWizard'));
const MRPRecommendations = React.lazy(() => import('./components/MRPRecommendations'));
const ProcurementPlan = React.lazy(() => import('./components/ProcurementPlan'));
const ECOEditor = React.lazy(() => import('./components/ECOEditor'));
const BackupManager = React.lazy(() => import('./components/BackupManager'));
const Materials = React.lazy(() => import(/* webpackPrefetch: true */ './components/Materials'));
const BOMs = React.lazy(() => import('./components/BOMs'));
const Orders = React.lazy(() => import(/* webpackPrefetch: true */ './components/Orders'));
const Bundles = React.lazy(() => import('./components/Bundles'));
const Categories = React.lazy(() => import('./components/Categories'));
const Reports = React.lazy(() => import('./components/Reports'));
const AuditLogs = React.lazy(() => import('./components/AuditLogs'));
const ExportManager = React.lazy(() => import('./components/ExportManager'));
const UserManagement = React.lazy(() => import('./components/UserManagement'));
const Login = React.lazy(() => import('./components/Login'));
const Inventory = React.lazy(() => import(/* webpackPrefetch: true */ './components/Inventory'));
const ReorderSystem = React.lazy(() => import('./components/ReorderSystem'));
const PerformanceMonitor = React.lazy(() => import('./components/PerformanceMonitor'));
const Suppliers = React.lazy(() => import('./components/Suppliers'));
const Requisitions = React.lazy(() => import('./components/Requisitions'));
const Purchasing = React.lazy(() => import('./components/Purchasing'));
const Accounting = React.lazy(() => import('./components/Accounting'));
const HR = React.lazy(() => import('./components/HR'));
const ProductionDashboard = React.lazy(() => import('./components/ProductionDashboard'));
const AutomationManager = React.lazy(() => import('./components/AutomationManager'));

// New hidden feature components
const OffcutsManager = React.lazy(() => import('./components/OffcutsManager'));
const CNCOptimization = React.lazy(() => import('./components/CNCOptimization'));
const CostVarianceTracker = React.lazy(() => import('./components/CostVarianceTracker'));
const ExchangeRatesManager = React.lazy(() => import('./components/ExchangeRatesManager'));
const AssemblyInstructions = React.lazy(() => import('./components/AssemblyInstructions'));
const WorkOrders = React.lazy(() => import('./components/WorkOrders'));
const QualityControl = React.lazy(() => import('./components/QualityControl'));
const ProductionScheduling = React.lazy(() => import('./components/ProductionScheduling'));
const Quotations = React.lazy(() => import('./components/Quotations'));
const DeliveryNotes = React.lazy(() => import('./components/DeliveryNotes'));
const Maintenance = React.lazy(() => import('./components/Maintenance'));
const WarrantyClaims = React.lazy(() => import('./components/WarrantyClaims'));
const AdvancedAnalytics = React.lazy(() => import('./components/AdvancedAnalytics'));
const PrintTemplatesDesigner = React.lazy(() => import('./components/PrintTemplatesDesigner'));
const BulkOperations = React.lazy(() => import('./components/BulkOperations'));

// New accounting & cost center pages
const SalesInvoices = React.lazy(() => import('./components/SalesInvoices'));
const MaterialRequisitionsPage = React.lazy(() => import('./components/MaterialRequisitionsPage'));
const CostCentersPage = React.lazy(() => import('./components/CostCentersPage'));
const AccountingSettingsPage = React.lazy(() => import('./components/AccountingSettingsPage'));
const Customers = React.lazy(() => import('./components/Customers'));

const { Header, Sider, Content } = Layout;
const { Title, Text } = Typography;

const AppContent = () => {
  const { user, logout, hasPermission } = useAuth();
  const { state: { ui }, actions } = useAppContext();
  const { theme, isDark, toggleTheme } = useTheme();
  const { t, language, toggleLanguage, isRTL, isArabic } = useLocalization();

  // Mobile breakpoint detection
  const [isMobile, setIsMobile] = React.useState(window.innerWidth <= 768);
  const [isTablet, setIsTablet] = React.useState(window.innerWidth <= 1024 && window.innerWidth > 768);

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width <= 768);
      setIsTablet(width <= 1024 && width > 768);

      // Auto-collapse sidebar on mobile
      if (width <= 768 && !ui.sidebarCollapsed) {
        actions.toggleSidebar();
      }
    };

    window.addEventListener('resize', handleResize);
    handleResize(); // Initial check

    return () => window.removeEventListener('resize', handleResize);
  }, [actions, ui.sidebarCollapsed]);

  const menuItems = [
    // 1. OVERVIEW - Dashboard & Analytics
    {
      key: 'overview',
      icon: <FundProjectionScreenOutlined />,
      label: t('nav.overview'),
      children: [
        { key: 'dashboard', icon: <DashboardOutlined />, label: t('nav.dashboard') },
        { key: 'analytics', icon: <BarChartOutlined />, label: t('nav.analytics') }
      ]
    },
    // 2. ENGINEERING - Design & Configuration
    {
      key: 'engineering',
      icon: <ToolOutlined />,
      label: t('nav.engineering'),
      children: [
        { key: 'boms', icon: <ProfileOutlined />, label: t('nav.billOfMaterials') },
        { key: 'eco', icon: <ReconciliationOutlined />, label: t('nav.ecoEditor') },
        { key: 'categories', icon: <TagsOutlined />, label: t('nav.categories') },
        { key: 'bundles', icon: <ContainerOutlined />, label: t('nav.bundlesKits') }
      ]
    },
    // 3. INVENTORY & MATERIALS
    {
      key: 'inventory-group',
      icon: <InboxOutlined />,
      label: t('nav.inventory'),
      children: [
        { key: 'materials', icon: <DatabaseOutlined />, label: t('nav.materials') },
        { key: 'inventory', icon: <BoxPlotOutlined />, label: t('nav.stockControl') },
        { key: 'offcuts', icon: <AppstoreOutlined />, label: t('nav.offcutsDefects') },
        { key: 'material-requisitions', icon: <InboxOutlined />, label: t('nav.material_requisitions', { defaultValue: 'Material Requisitions' }) },
        { key: 'requisitions', icon: <FileTextOutlined />, label: t('nav.requisitions') }
      ]
    },
    // 4. PLANNING & SCHEDULING
    {
      key: 'planning',
      icon: <ScheduleOutlined />,
      label: t('nav.planning'),
      children: [
        { key: 'mrp', icon: <LineChartOutlined />, label: t('nav.mrpPlanning') },
        { key: 'scheduling', icon: <ScheduleOutlined />, label: t('nav.production_schedule', { defaultValue: 'Production Schedule' }) },
        { key: 'reorder', icon: <SafetyOutlined />, label: t('nav.reorderSystem') }
      ]
    },
    // 5. PURCHASING & VENDORS
    {
      key: 'purchasing-group',
      icon: <ShopOutlined />,
      label: t('nav.purchasing'),
      children: [
        { key: 'suppliers', icon: <TeamOutlined />, label: t('nav.suppliers') },
        { key: 'purchasing', icon: <ShoppingCartOutlined />, label: t('nav.purchaseOrders') },
        { key: 'reports', icon: <BarChartOutlined />, label: t('nav.procurementReports') }
      ]
    },
    // 6. MANUFACTURING & PRODUCTION
    {
      key: 'manufacturing',
      icon: <BuildOutlined />,
      label: t('nav.manufacturing'),
      children: [
        { key: 'production', icon: <AppstoreOutlined />, label: t('nav.productionDashboard') },
        { key: 'work-orders', icon: <RocketOutlined />, label: t('nav.work_orders', { defaultValue: 'Work Orders' }) },
        { key: 'quality-control', icon: <SafetyOutlined />, label: t('nav.quality_control', { defaultValue: 'Quality Control' }) },
        { key: 'cost-centers', icon: <ToolOutlined />, label: t('nav.cost_centers_machines', { defaultValue: 'Cost Centers & Machines' }) },
        { key: 'cnc', icon: <SettingOutlined />, label: t('nav.cncOptimization') },
        { key: 'assembly', icon: <FileTextOutlined />, label: t('nav.assemblyInstructions') }
      ]
    },
    // 7. SALES & ORDERS
    {
      key: 'sales',
      icon: <ShoppingCartOutlined />,
      label: t('nav.sales'),
      children: [
        { key: 'orders', icon: <FileTextOutlined />, label: t('nav.customerOrders') },
        { key: 'quotations', icon: <DollarOutlined />, label: t('nav.quotations', { defaultValue: 'Quotations' }) },
        { key: 'customers', icon: <UserOutlined />, label: t('nav.customers') },
        { key: 'sales-invoices', icon: <AccountBookOutlined />, label: t('nav.sales_invoices', { defaultValue: 'Sales Invoices' }) },
        { key: 'delivery-notes', icon: <CarOutlined />, label: t('nav.delivery_notes', { defaultValue: 'Delivery Notes' }) },
        { key: 'warranty', icon: <SafetyOutlined />, label: t('nav.warranty_returns', { defaultValue: 'Warranty & Returns' }) }
      ]
    },
    // 8. FINANCE & HR
    {
      key: 'finance',
      icon: <DollarOutlined />,
      label: t('nav.financeHr'),
      children: [
        { key: 'accounting', icon: <AccountBookOutlined />, label: t('nav.accounting') },
        { key: 'accounting-settings', icon: <SettingOutlined />, label: t('nav.account_defaults', { defaultValue: 'Account Defaults' }) },
        { key: 'hr', icon: <SolutionOutlined />, label: t('nav.hrPayroll') },
        { key: 'cost-variance', icon: <BarChartOutlined />, label: t('nav.costVariance') },
        { key: 'exchange-rates', icon: <DollarOutlined />, label: t('nav.exchangeRates') }
      ]
    },
    // 9. ADMINISTRATION - Always at bottom
    {
      key: 'admin',
      icon: <ControlOutlined />,
      label: t('nav.administration'),
      children: [
        ...(hasPermission('manage_users') ? [{ key: 'users', icon: <TeamOutlined />, label: t('nav.userManagement') }] : []),
        { key: 'automation', icon: <ThunderboltOutlined />, label: t('nav.automationRules') },
        { key: 'audit', icon: <AuditOutlined />, label: t('nav.auditLogs') },
        { key: 'exports', icon: <ExportOutlined />, label: t('nav.exportManager') },
        { key: 'backup', icon: <SafetyOutlined />, label: t('nav.backupRestore') },
        { key: 'print-templates', icon: <FileTextOutlined />, label: t('nav.printTemplates') },
        { key: 'bulk-operations', icon: <DatabaseOutlined />, label: t('nav.bulkOperations') },
        { key: 'performance', icon: <LineChartOutlined />, label: t('nav.performance') },
        { key: 'maintenance', icon: <ToolOutlined />, label: t('nav.maintenance', { defaultValue: 'Maintenance' }) }
      ]
    }
  ];

  const renderContent = () => {
    switch (ui.activeTab) {
      case 'dashboard':
        return <Dashboard />;
      case 'analytics':
        return <AdvancedAnalytics />;
      case 'backup':
        return <BackupManager />;
      case 'materials':
        return (
          <ProtectedRoute requiredPermission="manage_materials">
            <Materials />
          </ProtectedRoute>
        );
      case 'boms':
        return <BOMs />;
      case 'orders':
        return <Orders />;
      case 'bundles':
        return <Bundles />;
      case 'suppliers':
        return (
          <ProtectedRoute requiredPermission="manage_materials">
            <Suppliers />
          </ProtectedRoute>
        );
      case 'requisitions':
        return <Requisitions />;
      case 'purchasing':
        return <Purchasing />;
      case 'inventory':
        return (
          <ProtectedRoute requiredPermission="manage_materials">
            <Inventory />
          </ProtectedRoute>
        );
      case 'reorder':
        return (
          <ProtectedRoute requiredPermission="manage_materials">
            <ReorderSystem />
          </ProtectedRoute>
        );
      case 'performance':
        return (
          <ProtectedRoute requiredPermission="manage_materials">
            <PerformanceMonitor />
          </ProtectedRoute>
        );
      case 'categories':
        return <Categories />;
      case 'reports':
        return <Reports />;
      case 'mrp':
        return (
          <ProtectedRoute requiredPermission="mrp">
            <div style={{ padding: 16 }}>
              <MRPWizard />
              <MRPRecommendations />
              <ProcurementPlan />
            </div>
          </ProtectedRoute>
        );
      case 'eco':
        return (
          <ProtectedRoute requiredPermission="eco">
            <ECOEditor />
          </ProtectedRoute>
        );
      case 'production':
        return <ProductionDashboard />;
      case 'work-orders':
        return <WorkOrders />;
      case 'quality-control':
        return <QualityControl />;
      case 'scheduling':
        return <ProductionScheduling />;
      case 'accounting':
        return <Accounting />;
      case 'hr':
        return <HR />;
      case 'automation':
        return <AutomationManager />;
      case 'audit':
        return <AuditLogs />;
      case 'exports':
        return <ExportManager />;
      case 'users':
        return (
          <ProtectedRoute requiredPermission="manage_users">
            <UserManagement />
          </ProtectedRoute>
        );
      // New hidden feature components
      case 'offcuts':
        return <OffcutsManager />;
      case 'cnc':
        return <CNCOptimization />;
      case 'assembly':
        return <AssemblyInstructions />;
      case 'cost-variance':
        return <CostVarianceTracker />;
      case 'exchange-rates':
        return <ExchangeRatesManager />;
      case 'print-templates':
        return <PrintTemplatesDesigner />;
      case 'bulk-operations':
        return <BulkOperations />;
      case 'sales-invoices':
        return <SalesInvoices />;
      case 'customers':
        return <Customers />;
      case 'quotations':
        return <Quotations />;
      case 'delivery-notes':
        return <DeliveryNotes />;
      case 'maintenance':
        return <Maintenance />;
      case 'warranty':
        return <WarrantyClaims />;
      case 'advanced-analytics':
        return <AdvancedAnalytics />; // backward compat
      case 'material-requisitions':
        return <MaterialRequisitionsPage />;
      case 'cost-centers':
        return <CostCentersPage />;
      case 'accounting-settings':
        return <AccountingSettingsPage />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* Mobile Navigation Drawer */}
      {isMobile ? (
        <Drawer
          title={
            <div style={{ textAlign: 'center' }}>
              <Title level={4} style={{ margin: 0, color: '#1890ff' }}>
                BOM System
              </Title>
            </div>
          }
          placement="left"
          onClose={actions.toggleSidebar}
          open={!ui.sidebarCollapsed}
          styles={{ body: { padding: 0 } }}
          width={280}
        >
          <Menu
            mode="inline"
            selectedKeys={[ui.activeTab]}
            items={menuItems}
            onClick={({ key }) => {
              actions.setActiveTab(key);
              actions.toggleSidebar(); // Close drawer after selection
            }}
            style={{ border: 'none' }}
          />
        </Drawer>
      ) : (
        /* Desktop Sidebar */
        <Sider
          trigger={null}
          collapsible
          collapsed={ui.sidebarCollapsed}
          breakpoint="lg"
          collapsedWidth={isTablet ? 0 : 80}
          style={{
            background: 'var(--sidebar-bg)',
            boxShadow: 'var(--shadow-md)',
            height: '100vh',
            position: 'sticky',
            top: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          <div style={{
            padding: ui.sidebarCollapsed ? '16px 8px' : '16px',
            textAlign: 'center',
            borderBottom: '1px solid var(--border-color)',
            flexShrink: 0
          }}>
            <Title level={4} style={{ margin: 0, color: '#1890ff' }}>
              {ui.sidebarCollapsed ? 'BOM' : t("auto.bom_system", { defaultValue: 'BOM System' })}
            </Title>
          </div>

          <div className="sidebar-menu-scroll">
            <Menu
              mode="inline"
              selectedKeys={[ui.activeTab]}
              items={menuItems}
              onClick={({ key }) => actions.setActiveTab(key)}
              style={{ border: 'none' }}
            />
          </div>
        </Sider>
      )}

      <Layout>
        <Header style={{
          background: 'var(--header-bg)',
          padding: isMobile ? '0 16px' : '0 24px',
          boxShadow: 'var(--shadow-md)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <Space>
            <Button
              type="text"
              icon={ui.sidebarCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={actions.toggleSidebar}
              style={{
                fontSize: '16px',
                minWidth: '44px',
                minHeight: '44px'
              }}
            />
            <Title
              level={isMobile ? 4 : 3}
              style={{
                margin: 0,
                fontSize: isMobile ? '18px' : '24px'
              }}
            >
              {t(`nav.${ui.activeTab}`, { defaultValue: ui.activeTab })}
            </Title>
          </Space>

          <Space>
            <ApiHealthIndicator compact={isMobile} />
            <Tooltip title={isDark ? t('header.switchToLightMode') : t('header.switchToDarkMode')}>
              <Button
                type="text"
                icon={isDark ? <SunOutlined /> : <MoonOutlined />}
                onClick={toggleTheme}
                className="theme-toggle-btn"
                style={{
                  fontSize: '18px',
                  minWidth: '44px',
                  minHeight: '44px'
                }}
              />
            </Tooltip>
            <Tooltip title={isArabic ? 'English' : 'العربية'}>
              <Button
                type="text"
                icon={<GlobalOutlined />}
                onClick={toggleLanguage}
                style={{
                  fontSize: '18px',
                  minWidth: '44px',
                  minHeight: '44px'
                }}
              >
                {!isMobile && (isArabic ? 'EN' : 'ع')}
              </Button>
            </Tooltip>
            {!isMobile && (
              <Dropdown
                menu={{
                  items: [
                    {
                      key: 'profile',
                      icon: <UserOutlined />,
                      label: t('header.profile'),
                      onClick: () => actions.setModalState('profile', true)
                    },
                    {
                      key: 'settings',
                      icon: <SettingOutlined />,
                      label: t('header.settings'),
                      onClick: () => actions.setModalState('settings', true)
                    },
                    {
                      type: 'divider'
                    },
                    {
                      key: 'logout',
                      icon: <LogoutOutlined />,
                      label: t('header.logout'),
                      onClick: logout
                    }
                  ]
                }}
                trigger={['click']}
              >
                <Button type="text" style={{ minWidth: '44px', minHeight: '44px' }}>
                  <Space>
                    <Avatar
                      size="small"
                      src={user?.avatar_url ? `http://localhost:3001${user.avatar_url}` : null}
                      icon={!user?.avatar_url && <UserOutlined />}
                    />
                    <div style={{ textAlign: isRTL ? 'right' : 'left', display: 'flex', flexDirection: 'column', lineHeight: '1.2' }}>
                      <Text strong style={{ fontSize: '13px' }}>{user?.full_name || user?.username}</Text>
                      <Text type="secondary" style={{ fontSize: '11px' }}>{t(`role.${user?.role || 'user'}`, { defaultValue: user?.role || 'User' })}</Text>
                    </div>
                  </Space>
                </Button>
              </Dropdown>
            )}
          </Space>
        </Header>

        <Content style={{
          margin: isMobile ? '16px' : '24px',
          padding: isMobile ? '16px' : '24px',
          background: 'var(--card-bg)',
          borderRadius: '8px',
          minHeight: 'calc(100vh - 112px)'
        }}>
          <React.Suspense fallback={<div style={{ padding: 16 }}>{t("auto.loading", { defaultValue: 'Loading...' })}</div>}>
            {renderContent()}
          </React.Suspense>
        </Content>
      </Layout>

      {/* Profile Modal */}
      <ProfileModal
        visible={ui.modals.profile}
        onClose={() => actions.setModalState('profile', false)}
      />

      {/* Settings Modal */}
      <SettingsModal
        visible={ui.modals.settings}
        onClose={() => actions.setModalState('settings', false)}
      />

      {/* Chat Widget */}
      <ChatWidget />
    </Layout>
  );
};

// Wrapper component to access localization for ConfigProvider
const AppWithConfig = () => {
  const { language, isRTL } = useLocalization();

  return (
    <ConfigProvider
      direction={isRTL ? 'rtl' : 'ltr'}
      locale={language === 'ar' ? ar_EG : en_US}
    >
      <Router
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        }}
      >
        <AuthProvider>
          <AppProvider>
            <React.Suspense fallback={<div style={{ padding: 24 }}>{language === 'ar' ? 'جاري التحميل...' : 'Loading...'}</div>}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route
                  path="/*"
                  element={
                    <ProtectedRoute>
                      <ErrorBoundary>
                        <AppContent />
                      </ErrorBoundary>
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </React.Suspense>
          </AppProvider>
        </AuthProvider>
      </Router>
    </ConfigProvider>
  );
};

const App = () => {
  useEffect(() => {
    // Initialize error monitoring if available
    if (errorMonitor && typeof errorMonitor.startMonitoring === 'function') {
      errorMonitor.startMonitoring();

      // Set up automatic error handling with loop prevention
      if (typeof errorMonitor.onError === 'function') {
        let errorCount = 0;
        const maxErrors = 5;
        const resetTime = 5000; // 5 seconds

        errorMonitor.onError((error) => {
          errorCount++;

          // Prevent infinite loops by limiting error callbacks
          if (errorCount <= maxErrors) {
            logger.error('Auto-detected error', error, { message: error.message });
            const suggestions = errorMonitor.autoFixSuggestions(error);
            logger.debug('Error suggestions generated', { suggestions });
          }

          // Reset error count after some time
          if (errorCount === 1) {
            setTimeout(() => {
              errorCount = 0;
            }, resetTime);
          }
        });
      }

      if (typeof errorMonitor.onWarning === 'function') {
        errorMonitor.onWarning((warning) => {
          logger.warn('Auto-detected warning', { message: warning.message });
          const suggestions = errorMonitor.autoFixSuggestions(warning);
          logger.debug('Warning suggestions generated', { suggestions });
        });
      }

      return () => {
        if (typeof errorMonitor.stopMonitoring === 'function') {
          errorMonitor.stopMonitoring();
        }
      };
    }
  }, []);

  return <AppWithConfig />;
};

export default App;
