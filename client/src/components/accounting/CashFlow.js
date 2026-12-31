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
const CashFlow = () => {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [totals, setTotals] = useState({
    operating_inflows: 0,
    operating_outflows: 0,
    other_inflows: 0,
    other_outflows: 0,
    net_change: 0
  });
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
      const data = await accountingAPI.getCashFlow({
        currency: values.currency || 'EGP',
        from,
        to
      });
      setTotals(data?.totals || {
        operating_inflows: 0,
        operating_outflows: 0,
        other_inflows: 0,
        other_outflows: 0,
        net_change: 0
      });
      setRows((data?.details || []).map(r => ({
        date: r.date,
        entry_id: r.entry_id,
        description: r.description,
        source_type: r.source_type,
        source_id: r.source_id,
        category: r.category,
        subtype: r.subtype,
        inflow: Number(r.inflow || 0),
        outflow: Number(r.outflow || 0)
      })));
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load cash flow');
    } finally {
      setLoading(false);
    }
  };
  const columns = [{
    title: t("auto.date"),
    dataIndex: 'date',
    key: 'date',
    width: 160
  }, {
    title: t("auto.entry"),
    dataIndex: 'entry_id',
    key: 'entry_id',
    width: 100
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t("auto.source"),
    dataIndex: 'source_type',
    key: 'source_type',
    width: 120
  }, {
    title: t("auto.subtype"),
    dataIndex: 'subtype',
    key: 'subtype',
    width: 100,
    render: v => v || ''
  }, {
    title: t("auto.category"),
    dataIndex: 'category',
    key: 'category',
    width: 120
  }, {
    title: t("auto.inflow"),
    dataIndex: 'inflow',
    key: 'inflow',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.outflow"),
    dataIndex: 'outflow',
    key: 'outflow',
    align: 'right',
    width: 120,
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
                <Text>{t("auto.operating_inflows")}{Number(totals.operating_inflows || 0).toFixed(2)}</Text>
                <Text>{t("auto.operating_outflows")}{Number(totals.operating_outflows || 0).toFixed(2)}</Text>
                <Text>{t("auto.other_inflows")}{Number(totals.other_inflows || 0).toFixed(2)}</Text>
                <Text>{t("auto.other_outflows")}{Number(totals.other_outflows || 0).toFixed(2)}</Text>
                <Text strong>{t("auto.net_change")}{Number(totals.net_change || 0).toFixed(2)}</Text>
            </Space>

            <Table rowKey={r => `${r.entry_id}-${r.date}`} columns={columns} dataSource={rows} loading={loading} pagination={{
      pageSize: 20
    }} />
        </Card>;
};
export default CashFlow;