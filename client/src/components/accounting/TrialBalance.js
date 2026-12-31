import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, Space, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI } from '../../services/api';
const {
  Text
} = Typography;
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
const TrialBalance = () => {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState({
    debit: 0,
    credit: 0,
    balanced: true
  });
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
      } = await accountingAPI.getTrialBalance({
        currency: values.currency || 'EGP',
        from,
        to
      });
      setRows(data.rows || []);
      setTotals(data.totals || {
        debit: 0,
        credit: 0,
        balanced: true
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load trial balance');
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
    title: t("auto.closing_balance"),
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
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>{t("auto.load")}</Button>
        </Form.Item>
      </Form>

      <Space style={{
      marginBottom: 12
    }}>
        <Text strong>{t("auto.totals")}</Text>
        <Text>{t("auto.debit")}{Number(totals.debit || 0).toFixed(2)}</Text>
        <Text>{t("auto.credit")}{Number(totals.credit || 0).toFixed(2)}</Text>
        <Text type={totals.balanced ? 'success' : 'danger'}>{totals.balanced ? 'Balanced' : 'Unbalanced'}</Text>
      </Space>

      <Table rowKey={r => `${r.code}`} columns={columns} dataSource={rows} loading={loading} pagination={{
      pageSize: 20
    }} />
    </Card>;
};
export default TrialBalance;