import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Button, Table, Space, message, Modal, Form, Input, DatePicker, Select, Divider, Checkbox, Upload, Popconfirm, Tag, Typography } from 'antd';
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
const Invoices = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSupplierId, setFilterSupplierId] = useState(null);
  const [filterRange, setFilterRange] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form] = Form.useForm();
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryDetail, setEntryDetail] = useState(null);
  const [termsDays, setTermsDays] = useState(30);
  const [defaultTaxRate, setDefaultTaxRate] = useState(null);
  const loadSuppliers = async () => {
    try {
      const list = await suppliersAPI.getAll();
      setSuppliers(list || []);
    } catch (e) {
      // ignore
    }
  };
  const loadInvoices = async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterStatus) params.status = filterStatus;
      if (filterSupplierId) params.supplier_id = filterSupplierId;
      if (filterRange?.length === 2) {
        params.from = formatDate(filterRange[0]);
        params.to = formatDate(filterRange[1]);
      }
      const {
        data
      } = await accountingAPI.getInvoices(params);
      setInvoices(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadSuppliers();
    loadInvoices();
    (async () => {
      try {
        const {
          data
        } = await accountingAPI.getSettings();
        const d = Number(data?.default_payment_terms_days || 30);
        if (Number.isFinite(d) && d > 0) setTermsDays(d);
        const tr = Number(data?.tax_rate_percent);
        if (Number.isFinite(tr) && tr >= 0) setDefaultTaxRate(tr);
      } catch (e) {
        // ignore
      }
    })();
  }, []);
  useEffect(() => {
    loadInvoices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStatus]);
  useEffect(() => {
    loadInvoices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterSupplierId, filterRange]);
  const openCreate = () => {
    setEditId(null);
    form.resetFields();
    form.setFieldsValue({
      currency: 'EGP',
      invoice_date: dayjs(),
      is_tax_inclusive: false,
      tax_rate: defaultTaxRate != null ? defaultTaxRate : undefined
    });
    setModalOpen(true);
  };
  const openEdit = inv => {
    setEditId(inv.id);
    form.setFieldsValue({
      receipt_id: inv.receipt_id || undefined,
      supplier_id: inv.supplier_id || undefined,
      invoice_no: inv.invoice_no || '',
      invoice_date: inv.invoice_date ? dayjs(inv.invoice_date) : undefined,
      currency: inv.currency || 'EGP',
      total_amount: inv.total_amount || 0,
      subtotal_amount: inv.subtotal_amount != null ? Number(inv.subtotal_amount) : undefined,
      tax_rate: inv.tax_rate != null ? Number(inv.tax_rate) : undefined,
      tax_amount: inv.tax_amount != null ? Number(inv.tax_amount) : undefined,
      is_tax_inclusive: Number(inv.is_tax_inclusive || 0) === 1,
      tax_code: inv.tax_code || undefined
    });
    setModalOpen(true);
  };
  const recalcTax = values => {
    const inclusive = Boolean(values.is_tax_inclusive);
    const rate = Number(values.tax_rate ?? defaultTaxRate ?? 0);
    const gross = Number(values.total_amount ?? 0);
    const subIn = values.subtotal_amount;
    const hasSub = subIn != null && subIn !== '' && Number.isFinite(Number(subIn));
    let subtotal = hasSub ? Number(subIn) : undefined;
    let taxAmount = Number(values.tax_amount ?? NaN);
    if (inclusive) {
      // total is gross; derive subtotal from rate
      if (Number.isFinite(gross) && gross >= 0) {
        if (Number.isFinite(rate) && rate > 0) {
          subtotal = +(gross / (1 + rate / 100)).toFixed(2);
        } else {
          subtotal = gross;
        }
        taxAmount = +(gross - subtotal).toFixed(2);
        form.setFieldsValue({
          subtotal_amount: subtotal,
          tax_amount: taxAmount
        });
      }
    } else {
      // exclusive: subtotal + tax = total
      if (hasSub && Number.isFinite(rate)) {
        taxAmount = +(subtotal * (rate / 100)).toFixed(2);
        const newGross = +(subtotal + taxAmount).toFixed(2);
        form.setFieldsValue({
          tax_amount: taxAmount,
          total_amount: newGross
        });
      } else if (Number.isFinite(gross) && Number.isFinite(rate)) {
        subtotal = +(gross / (1 + rate / 100)).toFixed(2);
        taxAmount = +(gross - subtotal).toFixed(2);
        form.setFieldsValue({
          subtotal_amount: subtotal,
          tax_amount: taxAmount
        });
      }
    }
  };
  const handleExport = async () => {
    try {
      const data = await accountingAPI.exportInvoices();
      downloadFile(data, 'purchase_invoices.xlsx');
      message.success('Export downloaded');
    } catch (e) {
      message.error('Failed to export data');
    }
  };
  const handleDownloadTemplate = async () => {
    try {
      const data = await accountingAPI.getInvoiceTemplate();
      downloadFile(data, 'purchase_invoices_template.csv');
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
      } = await accountingAPI.importInvoices(formData);
      if (data.failed > 0) {
        message.warning(`Imported ${data.success}.Failed: ${data.failed}. Check errors.`);
        if (data.errors?.length) {
          Modal.error({
            title: t("auto.import_errors"),
            content: <ul>{data.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          });
        }
      } else {
        message.success(`Successfully imported ${data.success} items`);
      }
      loadInvoices();
    } catch (e) {
      message.error('Import failed');
    } finally {
      setLoading(false);
    }
    return false;
  };
  const onValuesChange = (_, all) => {
    recalcTax(all);
  };
  const saveInvoice = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        receipt_id: values.receipt_id || null,
        supplier_id: values.supplier_id || null,
        invoice_no: values.invoice_no || null,
        invoice_date: values.invoice_date ? formatDate(values.invoice_date) : null,
        currency: values.currency || 'EGP',
        total_amount: Number(values.total_amount || 0),
        subtotal_amount: values.subtotal_amount != null ? Number(values.subtotal_amount) : null,
        tax_rate: values.tax_rate != null ? Number(values.tax_rate) : null,
        tax_amount: values.tax_amount != null ? Number(values.tax_amount) : null,
        is_tax_inclusive: values.is_tax_inclusive ? 1 : 0,
        tax_code: values.tax_code || null
      };
      setLoading(true);
      if (editId) {
        await accountingAPI.updateInvoice(editId, payload);
        message.success('Invoice updated');
      } else {
        await accountingAPI.createInvoice(payload);
        message.success('Invoice created');
      }
      setModalOpen(false);
      loadInvoices();
    } catch (e) {
      if (e?.errorFields) return; // validation errors
      message.error(e?.response?.data?.error || 'Failed to save invoice');
    } finally {
      setLoading(false);
    }
  };
  const postInvoice = async inv => {
    setLoading(true);
    try {
      if (!inv.supplier_id) {
        message.warning('Supplier is required to post an invoice');
        setLoading(false);
        return;
      }
      await accountingAPI.postInvoice(inv.id);
      message.success('Invoice posted');
      loadInvoices();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post invoice');
    } finally {
      setLoading(false);
    }
  };
  const voidInvoice = async inv => {
    setLoading(true);
    try {
      await accountingAPI.voidInvoice(inv.id);
      message.success('Invoice voided');
      loadInvoices();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to void invoice');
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
  const exportCSV = () => {
    const header = ['ID', 'Invoice No', 'Date', 'Supplier', 'Receipt', 'Currency', 'Total', 'Status', 'Posted Entry'];
    const rows = (invoices || []).map(inv => [inv.id, inv.invoice_no || '', inv.invoice_date || '', suppliers.find(s => s.id === inv.supplier_id)?.name || '', inv.receipt_id || '', inv.currency || '', Number(inv.total_amount || 0).toFixed(2), inv.status || '', inv.posted_entry_id || '']);
    const csv = [header, ...rows].map(r => r.map(v => String(v).replace(/"/g, '""')).map(v => /[",\n]/.test(v) ? `"${v}"` : v).join(',')).join('\n');
    downloadFile('invoices.csv', csv);
  };
  const supplierOptions = (suppliers || []).map(s => ({
    value: s.id,
    label: s.name
  }));
  const columns = [{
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
    title: t("auto.supplier"),
    dataIndex: 'supplier_id',
    key: 'supplier_id',
    render: v => suppliers.find(s => s.id === v)?.name || '',
    width: 180
  }, {
    title: t("auto.receipt"),
    dataIndex: 'receipt_id',
    key: 'receipt_id',
    width: 100
  }, {
    title: t("auto.due_date"),
    key: 'due_date',
    width: 140,
    render: (_, r) => {
      const base = r.invoice_date || r.created_at || null;
      if (!base) return '';
      const due = dayjs(base).add(termsDays, 'day');
      return due.isValid() ? due.format('YYYY-MM-DD') : '';
    }
  }, {
    title: t("auto.days_overdue"),
    key: 'days_overdue',
    width: 120,
    align: 'right',
    render: (_, r) => {
      const base = r.invoice_date || r.created_at || null;
      if (!base) return 0;
      const due = dayjs(base).add(termsDays, 'day');
      const diff = dayjs().diff(due, 'day');
      return Math.max(0, diff);
    }
  }, {
    title: t("auto.currency"),
    dataIndex: 'currency',
    key: 'currency',
    width: 100
  }, {
    title: t("auto.total"),
    dataIndex: 'total_amount',
    key: 'total_amount',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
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
    width: 260,
    render: (_, record) => {
      return <Space>
        <Button onClick={() => openEdit(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT'}>{t("auto.edit")}</Button>
        <Button type="primary" onClick={() => postInvoice(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT' || !record.supplier_id}>{t("auto.post")}</Button>
        <Popconfirm title={t("auto.void_this_invoice")} onConfirm={() => voidInvoice(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT'}>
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
        <Button type="primary" onClick={openCreate} icon={<PlusOutlined />}>{t("auto.new_invoice")}</Button>
        <Button onClick={loadInvoices}>{t("auto.refresh")}</Button>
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
      <Button onClick={loadInvoices}>{t("auto.refresh")}</Button>
      <Button onClick={exportCSV}>{t("auto.export_csv")}</Button>
    </Space>

    <Table rowKey={r => `${r.id} `} columns={columns} dataSource={invoices} loading={loading} pagination={{
      pageSize: 20
    }} />

    <Modal open={modalOpen} title={editId ? 'Edit Invoice' : 'New Invoice'} onCancel={() => setModalOpen(false)} onOk={saveInvoice} okText={editId ? 'Save' : 'Create'}>
      <Form form={form} layout="vertical" onValuesChange={onValuesChange}>
        <Form.Item name="supplier_id" label={t("auto.supplier")}>
          <Select showSearch allowClear options={supplierOptions} />
        </Form.Item>
        <Form.Item name="receipt_id" label={t("auto.receipt_id")}>
          <Input placeholder={t("auto.related_receipt_optional")} />
        </Form.Item>
        <Form.Item name="invoice_no" label={t("auto.invoice_no")}>
          <Input />
        </Form.Item>
        <Form.Item name="invoice_date" label={t("auto.invoice_date")}>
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
        <Divider titlePlacement="left">{t("auto.tax")}</Divider>
        <Form.Item name="is_tax_inclusive" valuePropName="checked">
          <Checkbox>{t("auto.tax_inclusive")}</Checkbox>
        </Form.Item>
        <Form.Item name="tax_code" label={t("auto.tax_code")}>
          <Input placeholder={t("auto.e_g_vat10")} />
        </Form.Item>
        <Form.Item name="tax_rate" label={t("auto.tax_rate")}>
          <Input type="number" min={0} step="0.01" placeholder={defaultTaxRate != null ? `${defaultTaxRate} ` : 'e.g., 10'} />
        </Form.Item>
        <Form.Item name="subtotal_amount" label={t("auto.subtotal")}>
          <Input type="number" min={0} step="0.01" />
        </Form.Item>
        <Form.Item name="total_amount" label={t("auto.total_amount")} rules={[{
          required: true,
          message: t("auto.amount_is_required")
        }]}>
          <Input type="number" min={0} step="0.01" />
        </Form.Item>
        <Form.Item name="tax_amount" label={t("auto.tax_amount")}>
          <Input type="number" min={0} step="0.01" />
        </Form.Item>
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
export default Invoices;