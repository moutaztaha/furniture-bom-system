import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Button, Table, Space, message, Input, Tag } from 'antd';
import { accountingAPI, downloadFile } from '../../services/api';
const OutstandingSalesInvoices = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [customer, setCustomer] = useState('');
  const [rows, setRows] = useState([]);
  const load = async () => {
    setLoading(true);
    try {
      const params = customer ? {
        customer_name: customer.trim()
      } : {};
      const {
        data
      } = await accountingAPI.getOutstandingSalesInvoices(params);
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load outstanding sales invoices');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);
  const columns = [{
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
    title: t("auto.total"),
    dataIndex: 'total_amount',
    key: 'total_amount',
    align: 'right',
    width: 140,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.allocated"),
    dataIndex: 'allocated_amount',
    key: 'allocated_amount',
    align: 'right',
    width: 140,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.outstanding"),
    dataIndex: 'outstanding_amount',
    key: 'outstanding_amount',
    align: 'right',
    width: 140,
    render: v => Number(v || 0).toFixed(2)
  }];
  const exportCSV = () => {
    const header = ['Invoice No', 'Invoice Date', 'Customer', 'Currency', 'Total', 'Allocated', 'Outstanding'];
    const csvRows = (rows || []).map(r => [r.invoice_no || '', r.invoice_date || '', r.customer_name || '', r.currency || 'EGP', Number(r.total_amount || 0).toFixed(2), Number(r.allocated_amount || 0).toFixed(2), Number(r.outstanding_amount || 0).toFixed(2)]);
    const csv = [header, ...csvRows].map(r => r.map(v => String(v).replace(/"/g, '""')).map(v => /[",\n]/.test(v) ? `"${v}"` : v).join(',')).join('\n');
    downloadFile(csv, 'outstanding-sales-invoices.csv');
  };
  return <Card variant="borderless">
            <Space style={{
      marginBottom: 12,
      flexWrap: 'wrap'
    }}>
                <Input placeholder={t("auto.filter_by_customer")} value={customer} onChange={e => setCustomer(e.target.value)} style={{
        width: 220
      }} />
                <Button onClick={load} loading={loading}>{t("auto.refresh")}</Button>
                <Button onClick={exportCSV}>{t("auto.export_csv")}</Button>
            </Space>
            <Table rowKey={r => `${r.id}`} columns={columns} dataSource={rows} loading={loading} pagination={{
      pageSize: 20
    }} />
        </Card>;
};
export default OutstandingSalesInvoices;