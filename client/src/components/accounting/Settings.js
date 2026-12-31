import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, Button, Table, Space, Typography, message, Input, Divider, Alert } from 'antd';
import { accountingAPI } from '../../services/api';
const {
  Text,
  Title
} = Typography;
const Settings = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [values, setValues] = useState({
    inventory_account: '',
    grni_account: '',
    issue_expense_account: '',
    ap_account: '',
    ar_account: '',
    bank_account: '',
    retained_earnings_account: '',
    default_payment_terms_days: 30,
    enable_due_reminders: '0',
    reminder_lead_days: 5
  });
  const [periods, setPeriods] = useState([]);
  const [periodLoading, setPeriodLoading] = useState(false);
  const [obRows, setObRows] = useState([{
    key: 1,
    account_code: '',
    currency: 'EGP',
    debit: 0,
    credit: 0,
    remarks: ''
  }]);
  const [obPeriodId, setObPeriodId] = useState(null);
  const [obLoading, setObLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getSettings();
      setValues({
        inventory_account: data.inventory_account || '',
        grni_account: data.grni_account || '',
        issue_expense_account: data.issue_expense_account || '',
        ap_account: data.ap_account || '',
        ar_account: data.ar_account || '',
        bank_account: data.bank_account || '',
        retained_earnings_account: data.retained_earnings_account || '',
        default_payment_terms_days: Number(data.default_payment_terms_days || 30),
        enable_due_reminders: String(data.enable_due_reminders || '0'),
        reminder_lead_days: Number(data.reminder_lead_days || 5)
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const loadPeriods = async () => {
    setPeriodLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getPeriods();
      setPeriods(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load periods');
    } finally {
      setPeriodLoading(false);
    }
  };
  useEffect(() => {
    loadPeriods();
  }, []);
  const save = async () => {
    setLoading(true);
    try {
      const keys = Object.keys(values);
      for (const k of keys) {
        const v = String(values[k] || '').trim();
        if (!v) continue; // allow clearing later if needed
        await accountingAPI.updateSetting(k, v);
      }
      message.success('Settings saved');
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to save settings');
    } finally {
      setLoading(false);
    }
  };
  const onChange = (key, val) => setValues(prev => ({
    ...prev,
    [key]: val
  }));
  const addObRow = () => {
    const maxKey = obRows.reduce((m, r) => Math.max(m, r.key || 0), 0);
    setObRows([...obRows, {
      key: maxKey + 1,
      account_code: '',
      currency: 'EGP',
      debit: 0,
      credit: 0,
      remarks: ''
    }]);
  };
  const removeObRow = key => setObRows(obRows.filter(r => r.key !== key));
  const updateObRow = (key, patch) => setObRows(obRows.map(r => r.key === key ? {
    ...r,
    ...patch
  } : r));
  const obTotals = obRows.reduce((acc, r) => {
    const cur = String(r.currency || 'EGP');
    if (!acc[cur]) acc[cur] = {
      debit: 0,
      credit: 0
    };
    acc[cur].debit += Number(r.debit || 0);
    acc[cur].credit += Number(r.credit || 0);
    return acc;
  }, {});
  const postOpeningBalances = async () => {
    if (!obPeriodId) {
      message.error('Select a period to post opening balances');
      return;
    }
    const lines = obRows.map(r => ({
      account_code: String(r.account_code || '').trim(),
      currency: String(r.currency || 'EGP'),
      debit: Number(r.debit || 0),
      credit: Number(r.credit || 0),
      remarks: String(r.remarks || '')
    })).filter(r => r.account_code && (r.debit > 0 || r.credit > 0));
    if (!lines.length) {
      message.error('Add at least one opening balance line');
      return;
    }
    // Client-side quick check: ensure per-currency totals balance
    const grouped = lines.reduce((acc, l) => {
      if (!acc[l.currency]) acc[l.currency] = {
        debit: 0,
        credit: 0
      };
      acc[l.currency].debit += Number(l.debit || 0);
      acc[l.currency].credit += Number(l.credit || 0);
      return acc;
    }, {});
    const unbalancedCurrencies = Object.entries(grouped).filter(([, t]) => Math.abs(Number(t.debit) - Number(t.credit)) >= 0.005).map(([cur]) => cur);
    if (unbalancedCurrencies.length) {
      message.error(`Unbalanced totals for currencies: ${unbalancedCurrencies.join(', ')}`);
      return;
    }
    setObLoading(true);
    try {
      await accountingAPI.postOpeningBalance(obPeriodId, {
        lines
      });
      message.success('Opening balances posted');
      // Reset editor after successful post
      setObRows([{
        key: 1,
        account_code: '',
        currency: 'EGP',
        debit: 0,
        credit: 0,
        remarks: ''
      }]);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post opening balances');
    } finally {
      setObLoading(false);
    }
  };
  return <Card variant="borderless" loading={loading}>
            <Title level={5}>{t("auto.account_mappings")}</Title>
            <Divider style={{
      margin: '8px 0'
    }} />
            <Space orientation="vertical" style={{
      width: '100%'
    }}>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.inventory_account_code")}</Text>
                    <Input value={values.inventory_account} onChange={e => onChange('inventory_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.grni_account_code")}</Text>
                    <Input value={values.grni_account} onChange={e => onChange('grni_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.issue_expense_account_code")}</Text>
                    <Input value={values.issue_expense_account} onChange={e => onChange('issue_expense_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.accounts_payable_ap_account_co")}</Text>
                    <Input value={values.ap_account} onChange={e => onChange('ap_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.accounts_receivable_ar_account")}</Text>
                    <Input value={values.ar_account} onChange={e => onChange('ar_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.bank_cash_account_code")}</Text>
                    <Input value={values.bank_account} onChange={e => onChange('bank_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.retained_earnings_account_code")}</Text>
                    <Input value={values.retained_earnings_account} onChange={e => onChange('retained_earnings_account', e.target.value)} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Button type="primary" onClick={save} loading={loading}>{t("auto.save_settings")}</Button>
                    <Button onClick={load} disabled={loading}>{t("auto.reload")}</Button>
                </Space>
            </Space>
            <Divider style={{
      margin: '16px 0'
    }} />
            <Title level={5}>{t("auto.payment_terms_reminders")}</Title>
            <Divider style={{
      margin: '8px 0'
    }} />
            <Space orientation="vertical" style={{
      width: '100%'
    }}>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.default_payment_terms_days")}</Text>
                    <Input value={values.default_payment_terms_days} type="number" min={1} onChange={e => onChange('default_payment_terms_days', Number(e.target.value || 0))} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.enable_due_reminders")}</Text>
                    <Select value={values.enable_due_reminders} onChange={v => onChange('enable_due_reminders', v)} style={{
          width: 240
        }} options={[{
          value: '0',
          label: t("auto.disabled")
        }, {
          value: '1',
          label: t("auto.enabled")
        }]} />
                </Space>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.reminder_lead_days_before_due")}</Text>
                    <Input value={values.reminder_lead_days} type="number" min={0} onChange={e => onChange('reminder_lead_days', Number(e.target.value || 0))} style={{
          width: 240
        }} />
                </Space>
                <Space>
                    <Button type="primary" onClick={save} loading={loading}>{t("auto.save_settings")}</Button>
                </Space>
            </Space>

            <Divider style={{
      margin: '16px 0'
    }} />
            <Title level={5}>{t("auto.opening_balances")}</Title>
            <Divider style={{
      margin: '8px 0'
    }} />
            <Space orientation="vertical" style={{
      width: '100%'
    }}>
                <Space>
                    <Text style={{
          width: 220
        }}>{t("auto.select_period")}</Text>
                    <Select style={{
          width: 260
        }} placeholder={t("auto.choose_period")} value={obPeriodId} onChange={v => setObPeriodId(v)} options={(periods || []).map(p => ({
          value: p.id,
          label: `${p.name || ''} [${p.start_date} → ${p.end_date}] (${String(p.status || 'OPEN').toUpperCase()})`
        }))} />
                </Space>
                <Table rowKey={r => r.key} dataSource={obRows} pagination={false} size="small" columns={[{
        title: t("auto.account_code"),
        dataIndex: 'account_code',
        key: 'account_code',
        width: 180,
        render: (v, r) => <Input value={v} onChange={e => updateObRow(r.key, {
          account_code: e.target.value
        })} />
      }, {
        title: t("auto.currency"),
        dataIndex: 'currency',
        key: 'currency',
        width: 120,
        render: (v, r) => <Select value={v || 'EGP'} onChange={val => updateObRow(r.key, {
          currency: val
        })} style={{
          width: '100%'
        }} options={[{
          value: 'EGP',
          label: t("auto.l_e_egp_1")
        }, {
          value: 'USD',
          label: t("auto.usd")
        }, {
          value: 'EUR',
          label: t("auto.eur")
        }, {
          value: 'GBP',
          label: t("auto.gbp")
        }]} />
      }, {
        title: t("auto.debit"),
        dataIndex: 'debit',
        key: 'debit',
        width: 140,
        render: (v, r) => <Input type="number" min={0} value={v} onChange={e => updateObRow(r.key, {
          debit: Number(e.target.value || 0)
        })} />
      }, {
        title: t("auto.credit"),
        dataIndex: 'credit',
        key: 'credit',
        width: 140,
        render: (v, r) => <Input type="number" min={0} value={v} onChange={e => updateObRow(r.key, {
          credit: Number(e.target.value || 0)
        })} />
      }, {
        title: t("auto.remarks"),
        dataIndex: 'remarks',
        key: 'remarks',
        render: (v, r) => <Input value={v} onChange={e => updateObRow(r.key, {
          remarks: e.target.value
        })} />
      }, {
        title: t("auto.actions"),
        key: 'actions',
        width: 120,
        render: (_, r) => {
          return <Button danger onClick={() => removeObRow(r.key)}>{t("auto.remove")}</Button>;
        }
      }]} />
                <Space>
                    <Button onClick={addObRow}>{t("auto.add_row")}</Button>
                    <Button type="primary" onClick={postOpeningBalances} loading={obLoading}>{t("auto.post_opening_balance")}</Button>
                </Space>
                <Alert type="info" showIcon title={t("auto.totals_per_currency")} description={Object.keys(obTotals).length ? <div>
                            {Object.entries(obTotals).map(([cur, t]) => {
          return <div key={cur}>{cur}{t("auto._debit")}{t.debit.toFixed(2)}{t("auto._credit")}{t.credit.toFixed(2)}{t("auto._diff")}{(t.debit - t.credit).toFixed(2)}</div>;
        })}
                        </div> : 'No rows yet'} />
            </Space>
        </Card>;
};
export default Settings;