import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, Space, Typography, message, Input } from 'antd';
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
const AccountLedger = () => {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({
    account: null,
    opening_balance: 0,
    closing_balance: 0,
    totals: {
      debit: 0,
      credit: 0
    },
    lines: []
  });
  const [pagination, setPagination] = useState({
    limit: 200,
    offset: 0
  });
  useEffect(() => {
    const [from, to] = defaultRange();
    form.setFieldsValue({
      currency: 'EGP',
      range: [from, to],
      code: ''
    });
  }, [form]);
  const load = async (resetOffset = true) => {
    try {
      const values = await form.getFieldsValue();
      const from = formatDate(values.range?.[0]);
      const to = formatDate(values.range?.[1]);
      const code = String(values.code || '').trim();
      if (!code) {
        message.warning('Enter an account code');
        return;
      }
      const limit = pagination.limit;
      const offset = resetOffset ? 0 : pagination.offset;
      setLoading(true);
      const {
        data: resp
      } = await accountingAPI.getAccountLedger(code, {
        currency: values.currency || 'EGP',
        from,
        to,
        limit,
        offset
      });
      setData(resp);
      setPagination({
        limit,
        offset
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load account ledger');
    } finally {
      setLoading(false);
    }
  };
  const loadMore = async () => {
    const values = await form.getFieldsValue();
    const from = formatDate(values.range?.[0]);
    const to = formatDate(values.range?.[1]);
    const code = String(values.code || '').trim();
    const nextOffset = pagination.offset + pagination.limit;
    setLoading(true);
    try {
      const {
        data: resp
      } = await accountingAPI.getAccountLedger(code, {
        currency: values.currency || 'EGP',
        from,
        to,
        limit: pagination.limit,
        offset: nextOffset
      });
      setData(prev => ({
        ...resp,
        lines: [...(prev.lines || []), ...(resp.lines || [])]
      }));
      setPagination({
        limit: pagination.limit,
        offset: nextOffset
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load more ledger lines');
    } finally {
      setLoading(false);
    }
  };
  const columns = [{
    title: t("auto.date"),
    dataIndex: 'created_at',
    key: 'created_at',
    width: 160
  }, {
    title: t("auto.source"),
    dataIndex: 'source_type',
    key: 'source_type',
    width: 140
  }, {
    title: t("auto.source_id"),
    dataIndex: 'source_id',
    key: 'source_id',
    width: 100
  }, {
    title: t("auto.remarks"),
    dataIndex: 'remarks',
    key: 'remarks'
  }, {
    title: t("auto.debit"),
    dataIndex: 'debit',
    key: 'debit',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.credit"),
    dataIndex: 'credit',
    key: 'credit',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.running"),
    dataIndex: 'running_balance',
    key: 'running_balance',
    align: 'right',
    width: 140,
    render: v => Number(v || 0).toFixed(2)
  }];
  return <Card variant="borderless">
            <Form form={form} layout="inline" onFinish={() => load(true)} style={{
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
                <Form.Item name="code" label={t("auto.account_code")}>
                    <Input placeholder={t("auto.e_g_1200")} style={{
          width: 160
        }} />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit" loading={loading}>{t("auto.load")}</Button>
                </Form.Item>
            </Form>

            <Space style={{
      marginBottom: 12
    }}>
                <Text strong>{t("auto.opening")}</Text><Text>{Number(data.opening_balance || 0).toFixed(2)}</Text>
                <Text strong>{t("auto.closing")}</Text><Text>{Number(data.closing_balance || 0).toFixed(2)}</Text>
                <Text strong>{t("auto.totals")}</Text>
                <Text>{t("auto.debit")}{Number(data.totals?.debit || 0).toFixed(2)}</Text>
                <Text>{t("auto.credit")}{Number(data.totals?.credit || 0).toFixed(2)}</Text>
            </Space>

            <Table rowKey={r => `${r.id}`} columns={columns} dataSource={data.lines || []} loading={loading} pagination={false} />

            <Space style={{
      marginTop: 12
    }}>
                <Button onClick={loadMore} disabled={loading}>{t("auto.load_more")}</Button>
            </Space>
        </Card>;
};
export default AccountLedger;