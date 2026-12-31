import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Button, Table, Space, message, Modal, Form, Input, DatePicker, Select, Divider, Checkbox, Popconfirm, Tag, Alert, Typography, Upload } from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined, DownloadOutlined, UploadOutlined, FileExcelOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { accountingAPI, suppliersAPI, downloadFile } from '../../services/api';
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const {
  RangePicker
} = DatePicker;
const {
  Text
} = Typography;
const Payments = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [payments, setPayments] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [outstandingInvoices, setOutstandingInvoices] = useState([]);
  const [allocations, setAllocations] = useState({});
  const [hideFullyAllocated, setHideFullyAllocated] = useState(false);
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSupplierId, setFilterSupplierId] = useState(null);
  const [filterRange, setFilterRange] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form] = Form.useForm();
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryDetail, setEntryDetail] = useState(null);
  const watchType = Form.useWatch('type', form);
  const watchSupplierId = Form.useWatch('supplier_id', form);
  const watchCustomerName = Form.useWatch('customer_name', form);
  const watchAmount = Form.useWatch('amount', form);
  const watchCurrency = Form.useWatch('currency', form);
  const loadSuppliers = async () => {
    try {
      const list = await suppliersAPI.getAll();
      setSuppliers(list || []);
    } catch (e) {
      // ignore
    }
  };
  const loadPayments = async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterType) params.type = filterType;
      if (filterStatus) params.status = filterStatus;
      if (filterSupplierId) params.supplier_id = filterSupplierId;
      if (filterRange?.length === 2) {
        params.from = formatDate(filterRange[0]);
        params.to = formatDate(filterRange[1]);
      }
      const {
        data
      } = await accountingAPI.getPayments(params);
      setPayments(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load payments');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadSuppliers();
    loadPayments();
  }, []);
  useEffect(() => {
    loadPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterType, filterStatus]);
  useEffect(() => {
    loadPayments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSupplierId, filterRange]);
  const openCreate = () => {
    setEditId(null);
    form.resetFields();
    form.setFieldsValue({
      type: 'SUPPLIER',
      currency: 'EGP',
      payment_date: dayjs()
    });
    setOutstandingInvoices([]);
    setAllocations({});
    setModalOpen(true);
  };
  const openEdit = p => {
    setEditId(p.id);
    form.setFieldsValue({
      type: p.type || 'SUPPLIER',
      supplier_id: p.supplier_id || undefined,
      customer_name: p.customer_name || '',
      invoice_id: p.invoice_id || undefined,
      payment_date: p.payment_date ? dayjs(p.payment_date) : undefined,
      currency: p.currency || 'EGP',
      amount: p.amount || 0,
      method: p.method || '',
      reference: p.reference || '',
      notes: p.notes || ''
    });
    setOutstandingInvoices([]);
    setAllocations({});
    setModalOpen(true);
    // Preload allocations for this payment
    (async () => {
      try {
        const {
          data
        } = await accountingAPI.getPaymentAllocations(p.id);
        const allocMap = {};
        (data || []).forEach(a => {
          allocMap[a.invoice_id] = Number(a.amount || 0);
        });
        setAllocations(allocMap);
        if (p.supplier_id) {
          const out = await accountingAPI.getOutstandingInvoices({
            supplier_id: p.supplier_id
          });
          setOutstandingInvoices(Array.isArray(out.data) ? out.data : []);
        } else if (p.customer_name) {
          const out = await accountingAPI.getOutstandingSalesInvoices({
            customer_name: p.customer_name
          });
          setOutstandingInvoices(Array.isArray(out.data) ? out.data : []);
        }
      } catch (e) {
        // ignore
      }
    })();
  };
  const handleExport = async () => {
    try {
      const data = await accountingAPI.exportPayments();
      downloadFile(data, 'payments.xlsx');
      message.success('Export downloaded');
    } catch (e) {
      message.error('Failed to export data');
    }
  };
  const handleDownloadTemplate = async () => {
    try {
      const data = await accountingAPI.getPaymentTemplate();
      downloadFile(data, 'payments_template.csv');
      message.success('Template downloaded');
    } catch (e) {
      message.error('Failed to download template');
    }
  };
  const handleImport = async file => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      setLoading(true);
      const {
        data
      } = await accountingAPI.importPayments(formData);
      if (data.failed > 0) {
        message.warning(`Imported ${data.success}. Failed: ${data.failed}. Check errors.`);
        if (data.errors?.length) {
          Modal.error({
            title: t("auto.import_errors"),
            content: <ul>{data.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          });
        }
      } else {
        message.success(`Successfully imported ${data.success} items`);
      }
      loadPayments();
    } catch (e) {
      message.error('Import failed');
    } finally {
      setLoading(false);
    }
    return false;
  };
  const savePayment = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        type: values.type || 'SUPPLIER',
        supplier_id: values.type === 'SUPPLIER' ? values.supplier_id || null : null,
        customer_name: values.type === 'CLIENT' ? values.customer_name || null : null,
        invoice_id: values.invoice_id || null,
        payment_date: values.payment_date ? formatDate(values.payment_date) : null,
        currency: values.currency || 'EGP',
        amount: Number(values.amount || 0),
        method: values.method || null,
        reference: values.reference || null,
        notes: values.notes || null
      };
      // Validate allocations do not exceed payment amount
      const totalAlloc = Object.values(allocations || {}).reduce((acc, v) => acc + Number(v || 0), 0);
      if (totalAlloc > Number(values.amount || 0) + 0.0005) {
        message.error('Allocated total exceeds payment amount');
        return;
      }
      setLoading(true);
      if (editId) {
        await accountingAPI.updatePayment(editId, payload);
        // Persist allocations depending on payment type
        if (payload.type === 'SUPPLIER' || payload.type === 'CLIENT') {
          const allocArr = Object.entries(allocations || {}).map(([invoiceId, amt]) => ({
            invoice_id: Number(invoiceId),
            amount: Number(amt || 0)
          })).filter(x => Number(x.amount) > 0);
          await accountingAPI.setPaymentAllocations(editId, allocArr);
        }
        message.success('Payment updated');
      } else {
        const {
          data
        } = await accountingAPI.createPayment(payload);
        const newId = data?.id;
        if (newId && (payload.type === 'SUPPLIER' || payload.type === 'CLIENT')) {
          const allocArr = Object.entries(allocations || {}).map(([invoiceId, amt]) => ({
            invoice_id: Number(invoiceId),
            amount: Number(amt || 0)
          })).filter(x => Number(x.amount) > 0);
          if (allocArr.length) {
            await accountingAPI.setPaymentAllocations(newId, allocArr);
          }
        }
        message.success('Payment created');
      }
      setModalOpen(false);
      loadPayments();
    } catch (e) {
      if (e?.errorFields) return; // validation errors
      message.error(e?.response?.data?.error || 'Failed to save payment');
    } finally {
      setLoading(false);
    }
  };
  const postPayment = async p => {
    setLoading(true);
    try {
      if (String(p.type).toUpperCase() === 'SUPPLIER' && !p.supplier_id) {
        message.warning('Supplier is required for supplier payment');
        setLoading(false);
        return;
      }
      await accountingAPI.postPayment(p.id);
      message.success('Payment posted');
      loadPayments();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post payment');
    } finally {
      setLoading(false);
    }
  };
  const voidPayment = async p => {
    setLoading(true);
    try {
      await accountingAPI.voidPayment(p.id);
      message.success('Payment voided');
      loadPayments();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to void payment');
    } finally {
      setLoading(false);
    }
  };
  const openEntry = async entryId => {
    try {
      setLoading(true);
      setEntryDetail(null);
      setEntryModalOpen(true);
      const {
        data
      } = await accountingAPI.getJournalEntry(entryId);
      setEntryDetail({
        entry: data.entry,
        lines: data.lines
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load journal entry');
      setEntryModalOpen(false);
    } finally {
      setLoading(false);
    }
  };
  const supplierOptions = (suppliers || []).map(s => ({
    value: s.id,
    label: s.name
  }));

  // Load outstanding invoices when supplier changes in modal
  useEffect(() => {
    (async () => {
      try {
        if (watchType === 'SUPPLIER' && watchSupplierId) {
          const {
            data
          } = await accountingAPI.getOutstandingInvoices({
            supplier_id: watchSupplierId
          });
          setOutstandingInvoices(Array.isArray(data) ? data : []);
        } else if (watchType === 'CLIENT' && watchCustomerName) {
          const {
            data
          } = await accountingAPI.getOutstandingSalesInvoices({
            customer_name: watchCustomerName
          });
          setOutstandingInvoices(Array.isArray(data) ? data : []);
        } else {
          setOutstandingInvoices([]);
        }
      } catch (e) {
        // ignore
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchType, watchSupplierId, watchCustomerName]);
  const setAlloc = (invoiceId, value, max) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return;
    const capped = Math.min(Number(max || 0), n);
    setAllocations(prev => ({
      ...prev,
      [invoiceId]: capped
    }));
  };
  const allocatedTotal = Object.values(allocations || {}).reduce((acc, v) => acc + Number(v || 0), 0);
  const filteredOutstanding = hideFullyAllocated ? (outstandingInvoices || []).filter(r => {
    const remaining = Math.max(0, Number(r.outstanding_amount || 0) - Number(allocations[r.id] || 0));
    return remaining > 0.000001;
  }) : outstandingInvoices || [];
  const currencyMismatch = (filteredOutstanding || []).some(r => {
    const alloc = Number(allocations[r.id] || 0);
    if (!alloc || alloc <= 0) return false;
    if (!r.currency || !watchCurrency) return false;
    return String(r.currency) !== String(watchCurrency);
  });
  const autoSuggestAllocations = () => {
    const total = Number(watchAmount || 0);
    if (!Number.isFinite(total) || total <= 0) {
      message.warning('Enter payment amount first');
      return;
    }
    let remaining = Math.max(0, total - allocatedTotal);
    if (remaining <= 0) return;
    const next = {
      ...allocations
    };
    const sorted = [...(outstandingInvoices || [])].sort((a, b) => {
      const ad = new Date(a.invoice_date || 0).getTime();
      const bd = new Date(b.invoice_date || 0).getTime();
      return ad - bd;
    });
    for (const inv of sorted) {
      if (remaining <= 0) break;
      const current = Number(next[inv.id] || 0);
      const maxAvail = Math.max(0, Number(inv.outstanding_amount || 0) - current);
      if (maxAvail <= 0) continue;
      const add = Math.min(maxAvail, remaining);
      next[inv.id] = current + add;
      remaining -= add;
    }
    setAllocations(next);
  };
  const exportCSV = () => {
    const header = ['ID', 'Type', 'Date', 'Supplier/Customer', 'Invoice', 'Currency', 'Amount', 'Method', 'Reference', 'Status', 'Posted Entry'];
    const rows = (payments || []).map(p => [p.id, p.type || '', p.payment_date || '', String(p.type).toUpperCase() === 'SUPPLIER' ? suppliers.find(s => s.id === p.supplier_id)?.name || '' : p.customer_name || '', p.invoice_id || '', p.currency || '', Number(p.amount || 0).toFixed(2), p.method || '', p.reference || '', p.status || '', p.posted_entry_id || '']);
    const csv = [header, ...rows].map(r => r.map(v => String(v).replace(/"/g, '""')).map(v => /[",\n]/.test(v) ? `"${v}"` : v).join(',')).join('\n');
    downloadFile('payments.csv', csv);
  };
  const columns = [{
    title: t("auto.type"),
    dataIndex: 'type',
    key: 'type',
    width: 120
  }, {
    title: t("auto.date"),
    dataIndex: 'payment_date',
    key: 'payment_date',
    width: 140
  }, {
    title: t("auto.supplier_customer"),
    dataIndex: 'supplier_id',
    key: 'party',
    width: 200,
    render: (_, r) => String(r.type).toUpperCase() === 'SUPPLIER' ? suppliers.find(s => s.id === r.supplier_id)?.name || '' : r.customer_name || ''
  }, {
    title: t("auto.invoice"),
    dataIndex: 'invoice_id',
    key: 'invoice_id',
    width: 100
  }, {
    title: t("auto.currency"),
    dataIndex: 'currency',
    key: 'currency',
    width: 100
  }, {
    title: t("auto.amount"),
    dataIndex: 'amount',
    key: 'amount',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.method"),
    dataIndex: 'method',
    key: 'method',
    width: 140
  }, {
    title: t("auto.reference"),
    dataIndex: 'reference',
    key: 'reference',
    width: 160
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    width: 100
  }, {
    title: t("auto.posted_entry"),
    dataIndex: 'posted_entry_id',
    key: 'posted_entry_id',
    width: 140,
    render: v => v ? <Button type="link" onClick={() => openEntry(v)}>#{v}</Button> : ''
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 280,
    render: (_, record) => {
      return <Space>
        <Button onClick={() => openEdit(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT'}>{t("auto.edit")}</Button>
        <Button type="primary" onClick={() => postPayment(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT' || String(record.type).toUpperCase() === 'SUPPLIER' && !record.supplier_id}>{t("auto.post")}</Button>
        <Popconfirm title={t("auto.void_this_payment")} onConfirm={() => voidPayment(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT'}>
          <Button danger disabled={String(record.status).toUpperCase() !== 'DRAFT'}>{t("auto.void")}</Button>
        </Popconfirm>
      </Space>;
    }
  }];
  return <Card variant="borderless">
    <Space style={{
      marginBottom: 16,
      justifyContent: 'space-between',
      display: 'flex'
    }}>
      <Space>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>{t("auto.record_payment")}</Button>
        <Button onClick={loadPayments}>{t("auto.refresh")}</Button>
      </Space>
      <Space>
        <Button icon={<DownloadOutlined />} onClick={handleDownloadTemplate}>{t("auto.template")}</Button>
        <Upload beforeUpload={handleImport} showUploadList={false} accept=".xlsx,.xls,.csv">
          <Button icon={<UploadOutlined />}>{t("auto.import")}</Button>
        </Upload>
        <Button icon={<FileExcelOutlined />} onClick={handleExport}>{t("auto.export")}</Button>
      </Space>
    </Space>
    <Space style={{
      marginBottom: 16
    }}>
      <Select value={filterType} onChange={setFilterType} placeholder={t("auto.filter_type")} style={{
        width: 160
      }} options={[{
        value: '',
        label: t("auto.all")
      }, {
        value: 'SUPPLIER',
        label: t("auto.supplier_2")
      }, {
        value: 'CLIENT',
        label: t("auto.client")
      }]} />
      <Select value={filterStatus} onChange={setFilterStatus} placeholder={t("auto.filter_status")} style={{
        width: 160
      }} options={[{
        value: '',
        label: t("auto.all")
      }, {
        value: 'DRAFT',
        label: t("auto.draft_1")
      }, {
        value: 'POSTED',
        label: t("auto.posted")
      }, {
        value: 'VOID',
        label: t("auto.void")
      }]} />
      <Select value={filterSupplierId} onChange={setFilterSupplierId} placeholder={t("auto.filter_supplier")} allowClear showSearch style={{
        width: 220
      }} options={supplierOptions} />
      <RangePicker value={filterRange} onChange={setFilterRange} />
      <Button onClick={loadPayments}>{t("auto.refresh")}</Button>
      <Button onClick={exportCSV}>{t("auto.export_csv")}</Button>
    </Space>

    <Table rowKey={r => `${r.id}`} columns={columns} dataSource={payments} loading={loading} pagination={{
      pageSize: 20
    }} />

    <Modal open={modalOpen} title={editId ? 'Edit Payment' : 'New Payment'} onCancel={() => setModalOpen(false)} onOk={savePayment} okText={editId ? 'Save' : 'Create'}>
      <Form form={form} layout="vertical">
        <Form.Item name="type" label={t("auto.type")} rules={[{
          required: true,
          message: t("auto.type_is_required")
        }]}>
          <Select options={[{
            value: 'SUPPLIER',
            label: t("auto.supplier_2")
          }, {
            value: 'CLIENT',
            label: t("auto.client")
          }]} />
        </Form.Item>
        {Form.useWatch('type', form) === 'SUPPLIER' ? <Form.Item name="supplier_id" label={t("auto.supplier")} rules={[{
          required: true,
          message: t("auto.supplier_is_required")
        }]}>
          <Select showSearch allowClear options={supplierOptions} />
        </Form.Item> : <Form.Item name="customer_name" label={t("auto.customer_name")} rules={[{
          required: true,
          message: t("auto.customer_name_is_required")
        }]}>
          <Input />
        </Form.Item>}
        <Form.Item name="invoice_id" label={t("auto.invoice_id")}>
          <Input placeholder={t("auto.related_invoice_optional")} />
        </Form.Item>
        <Form.Item name="payment_date" label={t("auto.payment_date")}>
          <DatePicker style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item name="currency" label={t("auto.currency")} initialValue="EGP">
          <Select options={[{
            value: 'EGP',
            label: t("auto.l_e_egp_1")
          }, {
            value: 'USD',
            label: t("auto.usd")
          }]} />
        </Form.Item>
        <Form.Item name="amount" label={t("auto.amount")} rules={[{
          required: true,
          message: t("auto.amount_is_required")
        }]}>
          <Input type="number" min={0} step="0.01" />
        </Form.Item>
        <Form.Item name="method" label={t("auto.method")}>
          <Input placeholder={t("auto.e_g_bank_transfer")} />
        </Form.Item>
        <Form.Item name="reference" label={t("auto.reference")}>
          <Input />
        </Form.Item>
        <Form.Item name="notes" label={t("auto.notes")}>
          <Input.TextArea rows={3} />
        </Form.Item>
        {watchType === 'SUPPLIER' && watchSupplierId || watchType === 'CLIENT' && watchCustomerName ? <>
          <Divider titlePlacement="left">{t("auto.settle_invoices")}</Divider>
          {currencyMismatch ? <Alert type="warning" showIcon style={{
            marginBottom: 8
          }} title={`Allocations include invoices in a different currency than payment (${watchCurrency}). Verify FX/amounts.`} /> : null}
          <Space style={{
            marginBottom: 8
          }} wrap>
            <Button onClick={autoSuggestAllocations}>{t("auto.auto_allocate")}</Button>
            <Checkbox checked={hideFullyAllocated} onChange={e => setHideFullyAllocated(e.target.checked)}>{t("auto.hide_fully_allocated_zero_rema")}</Checkbox>
          </Space>
          <Table size="small" rowKey={r => `${r.id}`} columns={[{
            title: t("auto.invoice_no"),
            dataIndex: 'invoice_no',
            key: 'invoice_no',
            width: 140
          }, {
            title: t("auto.date"),
            dataIndex: 'invoice_date',
            key: 'invoice_date',
            width: 140
          }, {
            title: t("auto.total"),
            dataIndex: 'total_amount',
            key: 'total_amount',
            align: 'right',
            width: 160,
            render: (v, r) => <Space>
              <span>{Number(v || 0).toFixed(2)}</span>
              <Tag>{r.currency || watchCurrency || 'EGP'}</Tag>
            </Space>
          }, {
            title: t("auto.outstanding"),
            dataIndex: 'outstanding_amount',
            key: 'outstanding_amount',
            align: 'right',
            width: 180,
            render: (v, r) => <Space>
              <span>{Number(v || 0).toFixed(2)}</span>
              <Tag>{r.currency || watchCurrency || 'EGP'}</Tag>
            </Space>
          }, {
            title: t("auto.rem_after_alloc"),
            key: 'remaining_after',
            align: 'right',
            width: 160,
            render: (_, r) => {
              const remaining = Math.max(0, Number(r.outstanding_amount || 0) - Number(allocations[r.id] || 0));
              return <Space>
                <span>{Number(remaining).toFixed(2)}</span>
                <Tag>{r.currency || watchCurrency || 'EGP'}</Tag>
              </Space>;
            }
          }, {
            title: t("auto.allocate"),
            key: 'allocate',
            width: 180,
            render: (_, r) => {
              return <Space>
                <Input type="number" min={0} step="0.01" style={{
                  width: 120
                }} value={allocations[r.id] ?? ''} onChange={e => setAlloc(r.id, e.target.value, r.outstanding_amount)} />
                <Button onClick={() => setAlloc(r.id, r.outstanding_amount, r.outstanding_amount)}>{t("auto.max")}</Button>
              </Space>;
            }
          }]} dataSource={filteredOutstanding} pagination={false} />
          <Space style={{
            marginTop: 8
          }}>
            <Text strong>{t("auto.allocated_total")}</Text>
            <Space>
              <Text>{Number(allocatedTotal).toFixed(2)}</Text>
              <Tag>{watchCurrency || 'EGP'}</Tag>
            </Space>
            <Text strong>{t("auto.remaining")}</Text>
            <Space>
              <Text>{Number((Number(watchAmount || 0) || 0) - allocatedTotal).toFixed(2)}</Text>
              <Tag>{watchCurrency || 'EGP'}</Tag>
            </Space>
          </Space>
        </> : null}
      </Form>
    </Modal>

    <Modal open={entryModalOpen} title={t("auto.journal_entry_details")} onCancel={() => setEntryModalOpen(false)} footer={<Button onClick={() => setEntryModalOpen(false)}>{t("auto.close")}</Button>}>
      {entryDetail ? <div>
        <Divider titlePlacement="left">{t("auto.header")}</Divider>
        <Space wrap>
          <Text strong>{t("auto.description_1")}</Text><Text>{entryDetail.entry?.description || ''}</Text>
          <Text strong>{t("auto.currency_1")}</Text><Text>{entryDetail.entry?.currency || ''}</Text>
          <Text strong>{t("auto.created")}</Text><Text>{entryDetail.entry?.created_at || ''}</Text>
          <Text strong>{t("auto.source")}</Text><Text>{entryDetail.entry?.source_type || ''} #{entryDetail.entry?.source_id || ''}</Text>
        </Space>
        <Divider titlePlacement="left">{t("auto.lines")}</Divider>
        <Table size="small" columns={[{
          title: t("auto.account"),
          dataIndex: 'account_code',
          key: 'account_code',
          width: 120
        }, {
          title: t("auto.name"),
          dataIndex: 'account_name',
          key: 'account_name'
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
          title: t("auto.remarks"),
          dataIndex: 'remarks',
          key: 'remarks'
        }]} dataSource={entryDetail.lines || []} pagination={false} />
      </div> : <Text type="secondary">{t("auto.loading")}</Text>}
    </Modal>
  </Card>;
};
export default Payments;