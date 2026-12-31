import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Modal, Form, Switch, Select, Button, Space, Typography, Row, Col, Card, Divider, message, InputNumber, Radio, Slider, Alert } from 'antd';
import { SettingOutlined, SaveOutlined, ReloadOutlined, BellOutlined, EyeOutlined, DatabaseOutlined, SecurityScanOutlined, GlobalOutlined, ClearOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useAppContext } from '../context/AppContext';
import { cacheAPI, preferencesAPI } from '../services/api';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const SettingsModal = ({
  visible,
  onClose
}) => {
  const {
    t
  } = useLocalization();
  const {
    state,
    actions
  } = useAppContext();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  // Default settings
  const defaultSettings = {
    // UI Preferences
    theme: 'light',
    sidebarCollapsed: false,
    compactMode: false,
    showAnimations: true,
    // Data & Performance
    pageSize: 10,
    autoRefresh: true,
    autoRefreshInterval: 30,
    cacheEnabled: true,
    // Notifications
    enableNotifications: true,
    soundEnabled: true,
    emailNotifications: false,
    // Export Settings
    defaultExportFormat: 'xlsx',
    includeImages: true,
    // Security
    sessionTimeout: 60,
    requirePasswordChange: false,
    // Language & Locale
    language: 'en',
    dateFormat: 'MM/DD/YYYY',
    currency: 'EGP',
    timezone: 'UTC'
  };
  const [settings, setSettings] = useState(() => {
    const savedSettings = localStorage.getItem('appSettings');
    return savedSettings ? {
      ...defaultSettings,
      ...JSON.parse(savedSettings)
    } : defaultSettings;
  });

  // Cache management state
  const [cacheStats, setCacheStats] = useState(null);
  const [cacheLoading, setCacheLoading] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const loadCacheStats = useCallback(async () => {
    setCacheLoading(true);
    try {
      const result = await cacheAPI.getStats();
      setCacheStats(result?.data || null);
    } catch (_) {
      setCacheStats(null);
    } finally {
      setCacheLoading(false);
    }
  }, []);
  useEffect(() => {
    if (visible) {
      form.setFieldsValue(settings);
      setHasChanges(false);
      loadCacheStats();
      // Try to load settings from backend
      preferencesAPI.get('appSettings').then(res => {
        if (res?.value) {
          const merged = {
            ...defaultSettings,
            ...res.value
          };
          setSettings(merged);
          form.setFieldsValue(merged);
          localStorage.setItem('appSettings', JSON.stringify(merged));
        }
      }).catch(() => {/* fallback to localStorage */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const handleSave = async values => {
    try {
      setLoading(true);

      // Save settings to localStorage and backend
      const newSettings = {
        ...settings,
        ...values
      };
      localStorage.setItem('appSettings', JSON.stringify(newSettings));
      setSettings(newSettings);

      // Persist to backend (fire-and-forget, don't block UI)
      preferencesAPI.save('appSettings', newSettings).catch(() => { });

      // Apply some settings immediately
      if (values.sidebarCollapsed !== undefined && values.sidebarCollapsed !== state.ui.sidebarCollapsed) {
        actions.toggleSidebar();
      }
      message.success('Settings saved successfully');
      setHasChanges(false);

      // Close modal after a brief delay
      setTimeout(() => {
        onClose();
      }, 1000);
    } catch (error) {
      console.error('Settings save error:', error);
      message.error('Failed to save settings');
    } finally {
      setLoading(false);
    }
  };
  const handleReset = () => {
    form.setFieldsValue(defaultSettings);
    setHasChanges(true);
    message.info('Settings reset to defaults');
  };
  const handleFormChange = () => {
    setHasChanges(true);
  };
  return <Modal title={<Space>
    <SettingOutlined />{t("auto.application_settings")}</Space>} open={visible} onCancel={onClose} width={700} footer={[<Button key="reset" icon={<ReloadOutlined />} onClick={handleReset}>{t("auto.reset_to_defaults_1")}</Button>, <Button key="cancel" onClick={onClose}>{t("auto.cancel")}</Button>, <Button key="save" type="primary" icon={<SaveOutlined />} loading={loading} disabled={!hasChanges} onClick={() => form.submit()}>{t("auto.save_settings")}</Button>]}>
    <Form form={form} layout="vertical" onFinish={handleSave} onValuesChange={handleFormChange}>
      {/* UI Preferences */}
      <Card size="small" title={<Space><EyeOutlined />{t("auto.ui_preferences")}</Space>} style={{
        marginBottom: '16px'
      }}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="theme" label={t("auto.theme")}>
              <Radio.Group>
                <Radio value="light">{t("auto.light")}</Radio>
                <Radio value="dark">{t("auto.dark")}</Radio>
              </Radio.Group>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="compactMode" label={t("auto.compact_mode")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="sidebarCollapsed" label={t("auto.collapse_sidebar")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="showAnimations" label={t("auto.show_animations")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      {/* Data & Performance */}
      <Card size="small" title={<Space><DatabaseOutlined />{t("auto.data_performance")}</Space>} style={{
        marginBottom: '16px'
      }}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="pageSize" label={t("auto.default_page_size")}>
              <Select>
                <Option value={10}>{t("auto.10_items")}</Option>
                <Option value={25}>{t("auto.25_items")}</Option>
                <Option value={50}>{t("auto.50_items")}</Option>
                <Option value={100}>{t("auto.100_items")}</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="cacheEnabled" label={t("auto.enable_caching")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="autoRefresh" label={t("auto.auto_refresh_data")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="autoRefreshInterval" label={t("auto.refresh_interval_seconds")}>
              <InputNumber min={10} max={300} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card size="small" title={<Space><ClearOutlined />{t("auto.cache_management")}</Space>} style={{ marginBottom: '16px' }}>
        <Row gutter={16} align="middle">
          <Col span={16}>
            {cacheLoading ? (
              <Text type="secondary">{t("auto.loading_cache_stats")}</Text>
            ) : cacheStats ? (
              <Space orientation="vertical" size={0}>
                <Text>{t("auto.entries")}<Text strong>{cacheStats.keys?.length || cacheStats.totalEntries || 0}</Text></Text>
                <Text>{t("auto.hit_rate_1")}<Text strong>{cacheStats.hitRate ? `${cacheStats.hitRate}%` : 'N/A'}</Text></Text>
              </Space>
            ) : (
              <Text type="secondary">{t("auto.cache_stats_unavailable")}</Text>
            )}
          </Col>
          <Col span={8} style={{ textAlign: 'right' }}>
            <Button
              icon={clearingCache ? <CheckCircleOutlined /> : <ClearOutlined />}
              loading={clearingCache}
              onClick={async () => {
                setClearingCache(true);
                try {
                  await cacheAPI.clearAll();
                  message.success('All caches cleared');
                  loadCacheStats();
                } catch (_) {
                  message.error('Failed to clear caches');
                } finally {
                  setClearingCache(false);
                }
              }}
            >
              {t("auto.clear_all_caches")}
            </Button>
          </Col>
        </Row>
      </Card>

      <Card size="small" title={<Space><BellOutlined />{t("auto.notifications")}</Space>} style={{ marginBottom: '16px' }}>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="enableNotifications" label={t("auto.enable_notifications")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="soundEnabled" label={t("auto.sound_alerts")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="emailNotifications" label={t("auto.email_notifications")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card size="small" title={t("auto.export_settings")} style={{ marginBottom: '16px' }}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="defaultExportFormat" label={t("auto.default_export_format")}>
              <Select>
                <Option value="xlsx">{t("auto.excel_xlsx")}</Option>
                <Option value="csv">{t("auto.csv_csv")}</Option>
                <Option value="pdf">{t("auto.pdf_pdf")}</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="includeImages" label={t("auto.include_images_in_exports")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      {/* Security */}
      <Card size="small" title={<Space><SecurityScanOutlined />{t("auto.security")}</Space>} style={{
        marginBottom: '16px'
      }}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="sessionTimeout" label={t("auto.session_timeout_minutes")}>
              <Slider min={15} max={480} marks={{
                15: '15m',
                60: '1h',
                240: '4h',
                480: '8h'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="requirePasswordChange" label={t("auto.require_periodic_password_chan")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      {/* Language & Locale */}
      <Card size="small" title={<Space><GlobalOutlined />{t("auto.language_locale")}</Space>}>
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item name="language" label={t("auto.language")}>
              <Select>
                <Option value="en">{t("auto.english")}</Option>
                <Option value="ar">{t("auto._arabic")}</Option>
                <Option value="es">{t("auto.espa_ol")}</Option>
                <Option value="fr">{t("auto.fran_ais")}</Option>
                <Option value="de">{t("auto.deutsch")}</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="dateFormat" label={t("auto.date_format")}>
              <Select>
                <Option value="MM/DD/YYYY">{t("auto.mm_dd_yyyy")}</Option>
                <Option value="DD/MM/YYYY">{t("auto.dd_mm_yyyy")}</Option>
                <Option value="YYYY-MM-DD">{t("auto.yyyy_mm_dd")}</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name="currency" label={t("auto.currency")}>
              <Select>
                <Option value="EGP">{t("auto.l_e_e")}</Option>
                <Option value="USD">{t("auto.usd")}</Option>
                <Option value="EUR">{t("auto.eur")}</Option>
                <Option value="GBP">{t("auto.gbp_1")}</Option>
                <Option value="JPY">{t("auto.jpy")}</Option>
              </Select>
            </Form.Item>
          </Col>
        </Row>
      </Card>

      {hasChanges && <Alert title={t("auto.you_have_unsaved_changes")} description={t("auto.don_t_forget_to_save_your_sett")} type="warning" showIcon style={{
        marginTop: '16px'
      }} />}
    </Form>
  </Modal>;
};
export default SettingsModal;