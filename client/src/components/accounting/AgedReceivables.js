import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, DatePicker, Button, Table, Space, Typography, message, Input, Select, Tag } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI, downloadFile } from '../../services/api';
const {
  Text
} = Typography;
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const AgedReceivables = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [asOf, setAsOf] = useState(dayjs());
  const [termsDays, setTermsDays] = useState(30);
  const [resp, setResp] = useState(null);
  const [view, setView] = useState('summary');
  const load = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getAgedReceivables({
        as_of: formatDate(asOf),
        terms_days: termsDays
      });
      setResp(data || null);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load aged receivables');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);
  const summaryColumns = [{
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer_name',
    width: 220
  }, {
    title: t("auto.current"),
    dataIndex: 'current',
    key: 'current',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: '1–30',
    dataIndex: '1_30',
    key: '1_30',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: '31–60',
    dataIndex: '31_60',
    key: '31_60',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: '61–90',
    dataIndex: '61_90',
    key: '61_90',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: '90+',
    dataIndex: '90_plus',
    key: '90_plus',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.total"),
    dataIndex: 'total',
    key: 'total',
    align: 'right',
    width: 140,
    render: v => Number(v || 0).toFixed(2)
  }];
  const detailsColumns = [{
    title: t("auto.invoice_no"),
    dataIndex: 'invoice_no',
    key: 'invoice_no',
    width: 140
  }, {
    title: t("auto.invoice_date"),
    dataIndex: 'invoice_date',
    key: 'invoice_date',
    width: 140
  }, {
    title: t("auto.due_date"),
    dataIndex: 'due_date',
    key: 'due_date',
    width: 140
  }, {
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer_name',
    width: 220
  }, {
    title: t("auto.currency"),
    dataIndex: 'currency',
    key: 'currency',
    width: 100,
    render: v => <Tag color="blue">{v || 'EGP'}</Tag>
  }, {
    title: t("auto.outstanding"),
    dataIndex: 'outstanding_amount',
    key: 'outstanding_amount',
    align: 'right',
    width: 140,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.days_overdue"),
    dataIndex: 'days_overdue',
    key: 'days_overdue',
    align: 'right',
    width: 120
  }, {
    title: t("auto.bucket"),
    dataIndex: 'bucket',
    key: 'bucket',
    width: 120
  }];
  const exportDetailsCSV = () => {
    const header = ['Invoice No', 'Invoice Date', 'Due Date', 'Customer', 'Currency', 'Outstanding', 'Days Overdue', 'Bucket'];
    const rows = (resp?.invoices || []).map(r => [r.invoice_no || '', r.invoice_date || '', r.due_date || '', r.customer_name || '', r.currency || 'EGP', Number(r.outstanding_amount || 0).toFixed(2), r.days_overdue || 0, r.bucket || '']);
    const csv = [header, ...rows].map(r => r.map(v => String(v).replace(/"/g, '""')).map(v => /[",\n]/.test(v) ? `"${v}"` : v).join(',')).join('\n');
    downloadFile(csv, 'aged-receivables-details.csv');
  };
  return <Card variant="borderless">
            <Space style={{
      marginBottom: 12,
      flexWrap: 'wrap'
    }}>
                <DatePicker value={asOf} onChange={setAsOf} />
                <Input value={termsDays} type="number" min={1} onChange={e => setTermsDays(Number(e.target.value || 0))} style={{
        width: 160
      }} addonBefore={t("auto.terms_days_1")} />
                <Select value={view} onChange={setView} style={{
        width: 160
      }} options={[{
        value: 'summary',
        label: t("auto.summary")
      }, {
        value: 'details',
        label: t("auto.details")
      }]} />
                <Button onClick={load}>{t("auto.refresh")}</Button>
                {view === 'details' && <Button onClick={exportDetailsCSV}>{t("auto.export_csv")}</Button>}
            </Space>

            {view === 'summary' ? <Table rowKey={r => `${r.customer_name}`} columns={summaryColumns} dataSource={resp?.summary || []} loading={loading} pagination={{
      pageSize: 20
    }} summary={() => {
      const t = (resp?.summary || []).reduce((acc, r) => ({
        current: acc.current + Number(r.current || 0),
        thirty: acc.thirty + Number(r['1_30'] || 0),
        thirty60: acc.thirty60 + Number(r['31_60'] || 0),
        sixty90: acc.sixty90 + Number(r['61_90'] || 0),
        ninetyPlus: acc.ninetyPlus + Number(r['90_plus'] || 0),
        total: acc.total + Number(r.total || 0)
      }), {
        current: 0,
        thirty: 0,
        thirty60: 0,
        sixty90: 0,
        ninetyPlus: 0,
        total: 0
      });
      return <Space style={{
        padding: '8px 16px'
      }}>
                                <Text strong>{t("auto.totals_1")}</Text>
                                <Text>{t("auto.current")}{t.current.toFixed(2)}</Text>
                                <Text>1–30 {t.thirty.toFixed(2)}</Text>
                                <Text>31–60 {t.thirty60.toFixed(2)}</Text>
                                <Text>61–90 {t.sixty90.toFixed(2)}</Text>
                                <Text>90+ {t.ninetyPlus.toFixed(2)}</Text>
                                <Text>{t("auto.total")}{t.total.toFixed(2)}</Text>
                            </Space>;
    }} /> : <Table rowKey={r => `${r.invoice_id}`} columns={detailsColumns} dataSource={resp?.invoices || []} loading={loading} pagination={{
      pageSize: 20
    }} />}
        </Card>;
};
export default AgedReceivables;