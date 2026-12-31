import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Button, Table, Space, message, Modal, Form, Input, DatePicker, Select, Divider, Checkbox, Popconfirm, Upload } from 'antd';
import { PlusOutlined, DownloadOutlined, UploadOutlined, FileExcelOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { accountingAPI, downloadFile } from '../../services/api';
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const SalesInvoices = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form] = Form.useForm();
  const [defaultTaxRate, setDefaultTaxRate] = useState(null);
  const loadInvoices = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getSalesInvoices();
      setInvoices(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load sales invoices');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadInvoices();
    (async () => {
      try {
        const {
          data
        } = await accountingAPI.getSettings();
        const tr = Number(data?.tax_rate_percent);
        if (Number.isFinite(tr) && tr >= 0) setDefaultTaxRate(tr);
      } catch (e) {
        // ignore
      }
    })();
  }, []);
  const openCreate = () => {
    setEditId(null);
    form.resetFields();
    form.setFieldsValue({
      currency: 'EGP',
      invoice_date: dayjs(),
      status: 'DRAFT',
      is_tax_inclusive: false,
      tax_rate: defaultTaxRate != null ? defaultTaxRate : undefined
    });
    setModalOpen(true);
  };
  const openEdit = inv => {
    setEditId(inv.id);
    form.setFieldsValue({
      customer_name: inv.customer_name || '',
      invoice_no: inv.invoice_no || '',
      invoice_date: inv.invoice_date ? dayjs(inv.invoice_date) : undefined,
      currency: inv.currency || 'EGP',
      total_amount: inv.total_amount || 0,
      subtotal_amount: inv.subtotal_amount != null ? Number(inv.subtotal_amount) : undefined,
      tax_rate: inv.tax_rate != null ? Number(inv.tax_rate) : undefined,
      tax_amount: inv.tax_amount != null ? Number(inv.tax_amount) : undefined,
      is_tax_inclusive: Number(inv.is_tax_inclusive || 0) === 1,
      tax_code: inv.tax_code || undefined,
      status: inv.status || 'DRAFT'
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
  const onValuesChange = (_, all) => {
    recalcTax(all);
  };
  const saveInvoice = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        customer_name: values.customer_name || null,
        invoice_no: values.invoice_no || null,
        invoice_date: values.invoice_date ? formatDate(values.invoice_date) : null,
        currency: values.currency || 'EGP',
        total_amount: Number(values.total_amount || 0),
        subtotal_amount: values.subtotal_amount != null ? Number(values.subtotal_amount) : null,
        tax_rate: values.tax_rate != null ? Number(values.tax_rate) : null,
        tax_amount: values.tax_amount != null ? Number(values.tax_amount) : null,
        is_tax_inclusive: values.is_tax_inclusive ? 1 : 0,
        tax_code: values.tax_code || null,
        status: values.status || 'DRAFT'
      };
      setLoading(true);
      if (editId) {
        await accountingAPI.updateSalesInvoice(editId, payload);
        message.success('Sales invoice updated');
      } else {
        await accountingAPI.createSalesInvoice(payload);
        message.success('Sales invoice created');
      }
      setModalOpen(false);
      loadInvoices();
    } catch (e) {
      if (e?.errorFields) return;
      message.error(e?.response?.data?.error || 'Failed to save sales invoice');
    } finally {
      setLoading(false);
    }
  };
  const postInvoice = async inv => {
    setLoading(true);
    try {
      await accountingAPI.postSalesInvoice(inv.id);
      message.success('Sales invoice posted');
      loadInvoices();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post sales invoice');
    } finally {
      setLoading(false);
    }
  };
  const voidInvoice = async inv => {
    setLoading(true);
    try {
      await accountingAPI.voidSalesInvoice(inv.id);
      message.success('Sales invoice voided');
      loadInvoices();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to void sales invoice');
    } finally {
      setLoading(false);
    }
  };
  const handleExport = async () => {
    try {
      const data = await accountingAPI.exportSalesInvoices();
      downloadFile(data, 'sales_invoices.xlsx');
      message.success('Export downloaded');
    } catch (e) {
      message.error('Failed to export data');
    }
  };
  const handleDownloadTemplate = async () => {
    try {
      const data = await accountingAPI.getSalesInvoiceTemplate();
      downloadFile(data, 'sales_invoices_template.csv');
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
      } = await accountingAPI.importSalesInvoices(formData);
      if (data.failed > 0) {
        message.warning(`Imported ${data.success}. Failed: ${data.failed}. Check errors.`);
        if (data.errors?.length) {
          Modal.error({
            title: t("auto.import_errors"),
            content: <div style={{
              maxHeight: '300px',
              overflow: 'auto'
            }}>
              <ul>{data.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
            </div>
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
    title: t("auto.customer"),
    dataIndex: 'customer_name',
    key: 'customer_name',
    width: 200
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
    render: v => v ? <Button type="link">#{v}</Button> : ''
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 260,
    render: (_, record) => {
      return <Space>
        <Button onClick={() => openEdit(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT'}>{t("auto.edit")}</Button>
        <Button type="primary" onClick={() => postInvoice(record)} disabled={String(record.status).toUpperCase() !== 'DRAFT'}>{t("auto.post")}</Button>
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
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreate()}>{t("auto.new_invoice")}</Button>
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
    <Table rowKey={r => `${r.id}`} columns={columns} dataSource={invoices} loading={loading} pagination={{
      pageSize: 20
    }} />

    <Modal open={modalOpen} title={editId ? 'Edit Sales Invoice' : 'New Sales Invoice'} onCancel={() => setModalOpen(false)} onOk={saveInvoice} okText={editId ? 'Save' : 'Create'}>
      <Form form={form} layout="vertical" onValuesChange={onValuesChange}>
        <Form.Item name="customer_name" label={t("auto.customer_name")} rules={[{
          required: true,
          message: t("auto.customer_name_is_required")
        }]}>
          <Input />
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
          <Input type="number" min={0} step="0.01" placeholder={defaultTaxRate != null ? `${defaultTaxRate}` : 'e.g., 10'} />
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
        <Form.Item name="status" label={t("auto.status")} initialValue="DRAFT">
          <Select options={[{
            value: 'DRAFT',
            label: t("auto.draft_1")
          }, {
            value: 'VOID',
            label: t("auto.void")
          }]} />
        </Form.Item>
      </Form>
    </Modal>
  </Card>;
};
export default SalesInvoices;