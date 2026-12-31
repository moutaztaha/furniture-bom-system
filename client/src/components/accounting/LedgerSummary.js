import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, message, Input } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI } from '../../services/api';
const {
  RangePicker
} = DatePicker;
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const defaultRange = () => {
  const now = dayjs();
  const start = now.startOf('year');
  return [start, now];
};
const LedgerSummary = () => {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const [from, to] = defaultRange();
    form.setFieldsValue({
      currency: 'EGP',
      range: [from, to]
    });
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const load = async () => {
    try {
      const values = await form.getFieldsValue();
      const from = formatDate(values.range?.[0]);
      const to = formatDate(values.range?.[1]);
      setLoading(true);
      const {
        data
      } = await accountingAPI.getLedger({
        currency: values.currency || 'EGP',
        from,
        to,
        account_code_prefix: values.prefix || undefined
      });
      setRows(data.rows || []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load ledger summary');
    } finally {
      setLoading(false);
    }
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
    width: 120
  }, {
    title: t("auto.normal_side"),
    dataIndex: 'normal_side',
    key: 'normal_side',
    width: 120
  }, {
    title: t("auto.opening"),
    dataIndex: 'opening_balance',
    key: 'opening_balance',
    align: 'right',
    render: v => Number(v).toFixed(2)
  }, {
    title: t("auto.debit"),
    dataIndex: 'total_debit',
    key: 'total_debit',
    align: 'right',
    render: v => Number(v).toFixed(2)
  }, {
    title: t("auto.credit"),
    dataIndex: 'total_credit',
    key: 'total_credit',
    align: 'right',
    render: v => Number(v).toFixed(2)
  }, {
    title: t("auto.closing"),
    dataIndex: 'closing_balance',
    key: 'closing_balance',
    align: 'right',
    render: v => Number(v).toFixed(2)
  }];
  return <Card variant="borderless">
            <Form form={form} layout="inline" onFinish={load} style={{
      marginBottom: 16
    }}>
                <Form.Item name="currency" label={t("auto.currency")} initialValue="EGP">
                    <Select style={{
          width: 160
        }} options={[{
          value: 'EGP',
          label: t("auto.l_e_egp_1")
        }, {
          value: 'USD',
          label: t("auto.usd")
        }]} />
                </Form.Item>
                <Form.Item name="range" label={t("auto.period")}>
                    <RangePicker />
                </Form.Item>
                <Form.Item name="prefix" label={t("auto.code_prefix")}>
                    <Input placeholder={t("auto.e_g_1_for_assets")} style={{
          width: 160
        }} />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit" loading={loading}>{t("auto.load")}</Button>
                </Form.Item>
            </Form>

            <Table rowKey={r => `${r.code}`} columns={columns} dataSource={rows} loading={loading} pagination={{
      pageSize: 20
    }} />
        </Card>;
};
export default LedgerSummary;