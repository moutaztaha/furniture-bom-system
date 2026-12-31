import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Table, Button, Form, Input, Space, Typography, message, Card, Tag, Tooltip, Alert, Divider, Row, Col } from 'antd';
import { EditOutlined, SaveOutlined, CloseOutlined, SettingOutlined, AccountBookOutlined } from '@ant-design/icons';
const {
  Title,
  Text
} = Typography;

// Describes what each account key does and what auto-JE uses it
const ACCOUNT_HINTS = {
  INVENTORY_RAW_MATERIALS: 'Credited when raw materials are issued (via Material Requisition)',
  INVENTORY_FINISHED_GOODS: 'Debited when finished goods are received into stock',
  ACCOUNTS_RECEIVABLE: 'Debited when a Sales Invoice is posted (revenue side)',
  GR_IR_CLEARING: 'Used during Goods Receipt before supplier invoice matching',
  ACCOUNTS_PAYABLE: 'Credited when a Purchase Invoice is posted',
  SALARY_PAYABLE: 'Credited when payroll is processed',
  COGS: 'Debited when a Sales Invoice is posted (cost side)',
  SALARY_EXPENSE: 'Debited when payroll is processed',
  WIP: 'Debited when PRODUCTION materials are issued from warehouse',
  INVENTORY_ADJUSTMENT: 'Used for inventory count adjustments',
  REVENUE: 'Credited when a Sales Invoice is posted',
  LABOR_EXPENSE: 'BOM labor operations cost → flows into COGS on invoice post',
  MANUFACTURING_OVERHEAD: 'BOM machine/overhead operations → flows into COGS',
  CONSUMABLE_TOOLS: 'Debited when CONSUMABLE_TOOL materials issued via requisition',
  MACHINE_MAINTENANCE: 'Debited when MAINTENANCE materials issued via requisition',
  CONSUMABLE_TOOLS_INV: 'Credited when consumable tools are issued from inventory',
  MAINTENANCE_SUPPLIES_INV: 'Credited when maintenance supplies are issued from inventory'
};
const AccountingSettingsPage = () => {
  const {
    t
  } = useLocalization();
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editingKey, setEditingKey] = useState(null);
  const [editForm] = Form.useForm();
  const loadAccounts = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/accounting/default-accounts');
      const data = await res.json();
      setAccounts(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error('Failed to load default accounts');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);
  const handleEdit = record => {
    setEditingKey(record.account_key);
    editForm.setFieldsValue({
      account_code: record.account_code,
      description: record.description
    });
  };
  const handleCancel = () => {
    setEditingKey(null);
    editForm.resetFields();
  };
  const handleSave = async key => {
    try {
      const values = await editForm.validateFields();
      const res = await fetch(`/api/accounting/default-accounts/${key}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(values)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      message.success(`Updated ${key} → ${values.account_code}`);
      setEditingKey(null);
      loadAccounts();
    } catch (e) {
      message.error(e.message);
    }
  };
  const columns = [{
    title: t("auto.account_key"),
    dataIndex: 'account_key',
    key: 'account_key',
    width: 250,
    render: v => <Text strong code>{v}</Text>
  }, {
    title: t("auto.gl_account_code"),
    dataIndex: 'account_code',
    key: 'account_code',
    width: 150,
    render: (v, r) => {
      if (editingKey === r.account_key) {
        return <Form.Item name="account_code" style={{
          margin: 0
        }} rules={[{
          required: true,
          message: t("auto.required")
        }]}>
                            <Input style={{
            width: 120
          }} />
                        </Form.Item>;
      }
      return <Tag color="blue" style={{
        fontSize: 14,
        padding: '2px 8px'
      }}>{v}</Tag>;
    }
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description',
    render: (v, r) => {
      if (editingKey === r.account_key) {
        return <Form.Item name="description" style={{
          margin: 0
        }}>
                            <Input />
                        </Form.Item>;
      }
      return v || '-';
    }
  }, {
    title: t("auto.auto_je_usage"),
    key: 'hint',
    width: 350,
    render: (_, r) => {
      const hint = ACCOUNT_HINTS[r.account_key];
      return hint ? <Tooltip title={hint}><Text type="secondary" style={{
          fontSize: 12
        }}>{hint}</Text></Tooltip> : <Text type="secondary">—</Text>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 100,
    render: (_, r) => {
      if (editingKey === r.account_key) {
        return <Space>
                            <Button size="small" type="primary" icon={<SaveOutlined />} onClick={() => handleSave(r.account_key)} />
                            <Button size="small" icon={<CloseOutlined />} onClick={handleCancel} />
                        </Space>;
      }
      return <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(r)} />;
    }
  }];

  // Group by category
  const assetKeys = accounts.filter(a => ['INVENTORY_RAW_MATERIALS', 'INVENTORY_FINISHED_GOODS', 'ACCOUNTS_RECEIVABLE', 'GR_IR_CLEARING', 'WIP', 'CONSUMABLE_TOOLS_INV', 'MAINTENANCE_SUPPLIES_INV'].includes(a.account_key));
  const liabilityKeys = accounts.filter(a => ['ACCOUNTS_PAYABLE', 'SALARY_PAYABLE'].includes(a.account_key));
  const expenseKeys = accounts.filter(a => ['COGS', 'SALARY_EXPENSE', 'INVENTORY_ADJUSTMENT', 'LABOR_EXPENSE', 'MANUFACTURING_OVERHEAD', 'CONSUMABLE_TOOLS', 'MACHINE_MAINTENANCE'].includes(a.account_key));
  const revenueKeys = accounts.filter(a => ['REVENUE'].includes(a.account_key));
  const otherKeys = accounts.filter(a => ![...assetKeys, ...liabilityKeys, ...expenseKeys, ...revenueKeys].find(x => x.id === a.id));
  return <div>
            <div style={{
      marginBottom: 24
    }}>
                <Title level={2}><SettingOutlined />{t("auto.accounting_settings")}</Title>
                <Text type="secondary">{t("auto.configure_default_gl_account_c")}</Text>
            </div>

            <Alert type="info" showIcon style={{
      marginBottom: 24
    }} title={t("auto.how_it_works")} description={t("auto.these_account_codes_are_used_w")} />

            <Form form={editForm}>
                <Card title={<span><AccountBookOutlined />{t("auto.assets")}</span>} style={{
        marginBottom: 16
      }}>
                    <Table dataSource={assetKeys} rowKey="account_key" columns={columns} pagination={false} size="small" loading={loading} />
                </Card>

                <Card title={t("auto.liabilities")} style={{
        marginBottom: 16
      }}>
                    <Table dataSource={liabilityKeys} rowKey="account_key" columns={columns} pagination={false} size="small" loading={loading} />
                </Card>

                <Card title={t("auto.expenses_cogs")} style={{
        marginBottom: 16
      }}>
                    <Table dataSource={expenseKeys} rowKey="account_key" columns={columns} pagination={false} size="small" loading={loading} />
                </Card>

                <Card title={t("auto.revenue")} style={{
        marginBottom: 16
      }}>
                    <Table dataSource={revenueKeys} rowKey="account_key" columns={columns} pagination={false} size="small" loading={loading} />
                </Card>

                {otherKeys.length > 0 && <Card title={t("auto.other")} style={{
        marginBottom: 16
      }}>
                        <Table dataSource={otherKeys} rowKey="account_key" columns={columns} pagination={false} size="small" loading={loading} />
                    </Card>}
            </Form>
        </div>;
};
export default AccountingSettingsPage;