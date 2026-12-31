import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, Button, Table, Space, message, Modal, Input, Popconfirm, Upload } from 'antd';
import { UploadOutlined, DownloadOutlined, FileExcelOutlined } from '@ant-design/icons';
import { accountingAPI, downloadFile } from '../../services/api';
const ChartOfAccounts = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [currentCode, setCurrentCode] = useState('');
  const [form] = Form.useForm();
  const TYPES = [{
    value: 'ASSET',
    label: t("auto.asset_general")
  }, {
    value: 'FIXED_ASSET',
    label: t("auto.fixed_asset")
  }, {
    value: 'CURRENT_ASSET',
    label: t("auto.current_asset")
  }, {
    value: 'INTANGIBLE_ASSET',
    label: t("auto.intangible_asset")
  }, {
    value: 'LIABILITY',
    label: t("auto.liability_general")
  }, {
    value: 'CURRENT_LIABILITY',
    label: t("auto.current_liability")
  }, {
    value: 'LONG_TERM_LIABILITY',
    label: t("auto.long_term_liability")
  }, {
    value: 'EQUITY',
    label: t("auto.equity_1")
  }, {
    value: 'REVENUE',
    label: t("auto.revenue_1")
  }, {
    value: 'EXPENSE',
    label: t("auto.expense_1")
  }];
  const loadAccounts = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getAccounts();
      setAccounts(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load accounts');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadAccounts();
  }, []);
  const openCreate = () => {
    setEditMode(false);
    setCurrentCode('');
    form.resetFields();
    form.setFieldsValue({
      type: 'ASSET'
    });
    setModalOpen(true);
  };
  const openEdit = record => {
    setEditMode(true);
    setCurrentCode(record.code);
    form.setFieldsValue({
      code: record.code,
      name: record.name,
      type: record.type
    });
    setModalOpen(true);
  };
  const submitAccount = async () => {
    try {
      const values = await form.validateFields();
      if (editMode) {
        await accountingAPI.updateAccount(currentCode, {
          name: values.name,
          type: values.type
        });
        message.success('Account updated');
      } else {
        await accountingAPI.createAccount({
          code: values.code,
          name: values.name,
          type: values.type
        });
        message.success('Account created');
      }
      setModalOpen(false);
      loadAccounts();
    } catch (e) {
      if (e?.errorFields) return; // form validation error
      message.error(e?.response?.data?.error || 'Failed to save account');
    }
  };
  const toggleActive = async record => {
    try {
      const next = record.is_active ? 0 : 1;
      await accountingAPI.updateAccount(record.code, {
        is_active: next
      });
      message.success(next ? 'Account activated' : 'Account deactivated');
      loadAccounts();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to update status');
    }
  };
  const deleteAccount = async record => {
    try {
      await accountingAPI.deleteAccount(record.code);
      message.success('Account deactivated');
      loadAccounts();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to deactivate account');
    }
  };
  const handleExport = async () => {
    try {
      const data = await accountingAPI.exportAccounts();
      downloadFile(data, 'chart_of_accounts.xlsx');
      message.success('Export downloaded');
    } catch (e) {
      message.error('Failed to export accounts');
    }
  };
  const handleDownloadTemplate = async () => {
    try {
      const data = await accountingAPI.getAccountTemplate();
      downloadFile(data, 'accounts_template.csv');
      message.success('Template downloaded');
    } catch (e) {
      message.error('Failed to download template');
    }
  };
  const handleImport = async file => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      setLoading(true);
      const {
        data
      } = await accountingAPI.importAccounts(formData);
      if (data.failed > 0) {
        message.warning(`Imported ${data.success} accounts. Failed: ${data.failed}. Check errors in console/response.`);
        if (data.errors?.length) {
          console.error('Import errors:', data.errors);
          Modal.error({
            title: t("auto.import_errors"),
            content: <div style={{
              maxHeight: '300px',
              overflow: 'auto'
            }}>
                                <ul>{data.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                            </div>
          });
        }
      } else {
        message.success(`Successfully imported ${data.success} accounts`);
      }
      loadAccounts();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to import accounts');
    } finally {
      setLoading(false);
    }
    return false; // Prevent default upload behavior
  };
  const columns = [{
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code',
    width: 100
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.type"),
    dataIndex: 'type',
    key: 'type',
    width: 140
  }, {
    title: t("auto.active"),
    dataIndex: 'is_active',
    key: 'is_active',
    width: 100,
    render: v => v ? 'Yes' : 'No'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 240,
    render: (_, record) => {
      return <Space>
                    <Button onClick={() => openEdit(record)}>{t("auto.edit")}</Button>
                    <Button onClick={() => toggleActive(record)}>{record.is_active ? 'Deactivate' : 'Activate'}</Button>
                    <Popconfirm title={t("auto.deactivate_this_account")} onConfirm={() => deleteAccount(record)}>
                        <Button danger>{t("auto.delete")}</Button>
                    </Popconfirm>
                </Space>;
    }
  }];
  return <Card variant="borderless">
            <Space style={{
      marginBottom: 12,
      display: 'flex',
      justifyContent: 'space-between',
      width: '100%'
    }}>
                <Space>
                    <Button type="primary" onClick={openCreate}>{t("auto.add_account")}</Button>
                    <Button onClick={loadAccounts}>{t("auto.refresh")}</Button>
                </Space>
                <Space>
                    <Button icon={<DownloadOutlined />} onClick={handleDownloadTemplate}>{t("auto.template")}</Button>
                    <Upload beforeUpload={handleImport} showUploadList={false} accept=".xlsx,.xls,.csv">
                        <Button icon={<UploadOutlined />}>{t("auto.import")}</Button>
                    </Upload>
                    <Button icon={<FileExcelOutlined />} onClick={handleExport}>{t("auto.export")}</Button>
                </Space>
            </Space>
            <Table rowKey={r => `${r.code}`} columns={columns} dataSource={accounts} loading={loading} pagination={{
      pageSize: 20
    }} />

            <Modal open={modalOpen} title={editMode ? `Edit Account ${currentCode}` : 'Add Account'} onCancel={() => setModalOpen(false)} onOk={submitAccount} okText={editMode ? 'Save' : 'Create'}>
                <Form form={form} layout="vertical">
                    {!editMode && <Form.Item name="code" label={t("auto.code")} rules={[{
          required: true,
          message: t("auto.code_is_required")
        }]}>
                            <Input placeholder={t("auto.e_g_1000")} />
                        </Form.Item>}
                    <Form.Item name="name" label={t("auto.name")} rules={[{
          required: true,
          message: t("auto.name_is_required")
        }]}>
                        <Input placeholder={t("auto.e_g_cash")} />
                    </Form.Item>
                    <Form.Item name="type" label={t("auto.type")} rules={[{
          required: true,
          message: t("auto.type_is_required")
        }]}>
                        <Select options={TYPES} style={{
            width: '100%'
          }} />
                    </Form.Item>
                </Form>
            </Modal>
        </Card>;
};
export default ChartOfAccounts;