import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, DatePicker, Button, Table, Space, Typography, message, Input, Radio, Tag, Alert } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI, suppliersAPI, downloadFile } from '../../services/api';
const {
  Text
} = Typography;
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const AgedPayables = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [asOf, setAsOf] = useState(dayjs());
  const [termsDays, setTermsDays] = useState(30);
  const [resp, setResp] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [view, setView] = useState('summary');
  const loadSuppliers = async () => {
    try {
      const list = await suppliersAPI.getAll();
      setSuppliers(list || []);
    } catch (e) {
      // ignore
    }
  };
  const loadSettings = async () => {
    try {
      const {
        data
      } = await accountingAPI.getSettings();
      const d = Number(data?.default_payment_terms_days || 30);
      if (Number.isFinite(d) && d > 0) setTermsDays(d);
    } catch (e) {
      // ignore
    }
  };
  const load = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getAgedPayables({
        as_of: formatDate(asOf),
        terms_days: termsDays
      });
      setResp(data || null);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load aged payables');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadSuppliers();
    loadSettings();
  }, []);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asOf, termsDays]);
  const supplierName = id => suppliers.find(s => s.id === id)?.name || (id ? `#${id}` : '');
  const summaryColumns = [{
    title: t("auto.supplier"),
    dataIndex: 'supplier_id',
    key: 'supplier_id',
    render: v => supplierName(v),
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
    width: 160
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
    title: t("auto.supplier"),
    dataIndex: 'supplier_id',
    key: 'supplier_id',
    render: v => supplierName(v),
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
    const header = ['Invoice No', 'Invoice Date', 'Due Date', 'Supplier', 'Currency', 'Outstanding', 'Days Overdue', 'Bucket'];
    const rows = (resp?.invoices || []).map(r => [r.invoice_no || '', r.invoice_date || '', r.due_date || '', supplierName(r.supplier_id), r.currency || 'EGP', Number(r.outstanding_amount || 0).toFixed(2), r.days_overdue || 0, r.bucket || '']);
    const csv = [header, ...rows].map(r => r.map(v => String(v).replace(/"/g, '""')).map(v => /[",\n]/.test(v) ? `"${v}"` : v).join(',')).join('\n');
    downloadFile(csv, 'aged-payables-details.csv');
  };
  const totals = () => {
    const s = resp?.summary || [];
    const sum = key => s.reduce((acc, r) => acc + Number(r[key] || 0), 0);
    return {
      current: sum('current'),
      one30: sum('1_30'),
      thirty60: sum('31_60'),
      sixty90: sum('61_90'),
      ninetyPlus: sum('90_plus'),
      total: sum('total')
    };
  };
  return <Card variant="borderless">
            <Space style={{
      marginBottom: 12,
      flexWrap: 'wrap'
    }}>
                <DatePicker value={asOf} onChange={setAsOf} />
                <Input style={{
        width: 160
      }} value={termsDays} type="number" min={1} onChange={e => setTermsDays(Number(e.target.value || 0))} placeholder={t("auto.terms_days")} />
                <Radio.Group value={view} onChange={e => setView(e.target.value)}>
                    <Radio.Button value="summary">{t("auto.summary")}</Radio.Button>
                    <Radio.Button value="details">{t("auto.per_invoice")}</Radio.Button>
                </Radio.Group>
                <Button onClick={load} loading={loading}>{t("auto.refresh")}</Button>
                {view === 'details' && <Button onClick={exportDetailsCSV}>{t("auto.export_csv")}</Button>}
            </Space>
            <Alert type="info" showIcon title={<span>{t("auto.as_of")}<Text strong>{resp?.as_of || formatDate(asOf)}</Text>{t("auto._terms")}<Text strong>{resp?.terms_days || termsDays}{t("auto.days")}</Text>
                </span>} style={{
      marginBottom: 12
    }} />

            {view === 'summary' ? <Table rowKey={r => `${r.supplier_id || 'unknown'}`} columns={summaryColumns} dataSource={resp?.summary || []} loading={loading} pagination={{
      pageSize: 20
    }} footer={() => {
      const t = totals();
      return <Space>
                                <Text strong>{t("auto.totals")}</Text>
                                <Text>{t("auto.current")}{t.current.toFixed(2)}</Text>
                                <Text>1–30 {t.one30.toFixed(2)}</Text>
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
export default AgedPayables;