import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, Space, Typography, message, Divider } from 'antd';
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
const ProfitLoss = () => {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [revenues, setRevenues] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [totals, setTotals] = useState({
    revenue: 0,
    expense: 0,
    net_income: 0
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
      } = await accountingAPI.getProfitLoss({
        currency: values.currency || 'EGP',
        from,
        to
      });
      setRevenues(data.revenues || []);
      setExpenses(data.expenses || []);
      setTotals(data.totals || {
        revenue: 0,
        expense: 0,
        net_income: 0
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load profit & loss');
    } finally {
      setLoading(false);
    }
  };
  const cols = [{
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code',
    width: 100
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.period_total"),
    dataIndex: 'period_total',
    key: 'period_total',
    align: 'right',
    render: v => Number(v || 0).toFixed(2)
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
      marginBottom: 12,
      flexWrap: 'wrap'
    }}>
                <Text strong>{t("auto.totals")}</Text>
                <Text>{t("auto.revenue")}{Number(totals.revenue || 0).toFixed(2)}</Text>
                <Text>{t("auto.expense")}{Number(totals.expense || 0).toFixed(2)}</Text>
                <Text>{t("auto.net_income")}{Number(totals.net_income || 0).toFixed(2)}</Text>
            </Space>

            <Divider titlePlacement="left">{t("auto.revenue")}</Divider>
            <Table rowKey={r => `${r.code}`} columns={cols} dataSource={revenues} loading={loading} pagination={{
      pageSize: 20
    }} />

            <Divider titlePlacement="left">{t("auto.expenses")}</Divider>
            <Table rowKey={r => `${r.code}`} columns={cols} dataSource={expenses} loading={loading} pagination={{
      pageSize: 20
    }} />
        </Card>;
};
export default ProfitLoss;