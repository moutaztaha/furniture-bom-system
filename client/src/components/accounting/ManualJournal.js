import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, Button, Table, Space, message, Input, DatePicker, Upload, Modal } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI, downloadFile } from '../../services/api';
import { MinusCircleOutlined, PlusOutlined, DownloadOutlined, UploadOutlined, FileExcelOutlined } from '@ant-design/icons';
import { Typography } from 'antd';
const {
  Text
} = Typography;
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const ManualJournal = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [lines, setLines] = useState([{
    key: 1,
    account_code: '',
    debit: 0,
    credit: 0,
    remarks: ''
  }]);
  const [form] = Form.useForm();
  useEffect(() => {
    form.setFieldsValue({
      currency: 'EGP',
      description: ''
    });
    (async () => {
      try {
        const {
          data
        } = await accountingAPI.getAccounts();
        setAccounts(Array.isArray(data) ? data : []);
      } catch (e) {
        // ignore
      }
    })();
  }, [form]);
  const addLine = () => {
    setLines(prev => [...prev, {
      key: (prev[prev.length - 1]?.key || 0) + 1,
      account_code: '',
      debit: 0,
      credit: 0,
      remarks: ''
    }]);
  };
  const removeLine = key => {
    setLines(prev => prev.filter(l => l.key !== key));
  };
  const updateLine = (key, field, value) => {
    setLines(prev => prev.map(l => l.key === key ? {
      ...l,
      [field]: value
    } : l));
  };
  const postJournal = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        description: values.description || '',
        currency: values.currency || 'EGP',
        posting_date: formatDate(values.posting_date),
        lines: lines.map(l => ({
          account_code: String(l.account_code || '').trim(),
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          remarks: l.remarks || ''
        })).filter(l => l.account_code)
      };
      if (!payload.lines.length) return message.warning('Add at least one line');
      setLoading(true);
      await accountingAPI.createManualJournal(payload);
      message.success('Journal posted');
      // reset
      setLines([{
        key: 1,
        account_code: '',
        debit: 0,
        credit: 0,
        remarks: ''
      }]);
      form.setFieldsValue({
        description: ''
      });
    } catch (e) {
      if (e?.errorFields) return; // form validation
      message.error(e?.response?.data?.error || 'Failed to post journal');
    } finally {
      setLoading(false);
    }
  };
  const handleExport = async () => {
    try {
      const data = await accountingAPI.exportJournals();
      downloadFile(data, 'journal_entries.xlsx');
      message.success('Export downloaded');
    } catch (e) {
      message.error('Failed to export data');
    }
  };
  const handleDownloadTemplate = async () => {
    try {
      const data = await accountingAPI.getJournalTemplate();
      downloadFile(data, 'journal_template.csv');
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
      } = await accountingAPI.importJournals(formData);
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
    } catch (e) {
      message.error('Import failed');
    } finally {
      setLoading(false);
    }
    return false;
  };
  const columns = [{
    title: t("auto.account"),
    dataIndex: 'account_code',
    key: 'account_code',
    width: 200,
    render: (_, record) => <Select value={record.account_code} onChange={v => updateLine(record.key, 'account_code', v)} showSearch options={(accounts || []).map(a => ({
      value: a.code,
      label: `${a.code} ${a.name}`
    }))} style={{
      width: '100%'
    }} />
  }, {
    title: t("auto.debit"),
    dataIndex: 'debit',
    key: 'debit',
    width: 140,
    render: (_, record) => <Input type="number" value={record.debit} onChange={e => updateLine(record.key, 'debit', e.target.value)} />
  }, {
    title: t("auto.credit"),
    dataIndex: 'credit',
    key: 'credit',
    width: 140,
    render: (_, record) => <Input type="number" value={record.credit} onChange={e => updateLine(record.key, 'credit', e.target.value)} />
  }, {
    title: t("auto.remarks"),
    dataIndex: 'remarks',
    key: 'remarks',
    render: (_, record) => <Input value={record.remarks} onChange={e => updateLine(record.key, 'remarks', e.target.value)} />
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 100,
    render: (_, record) => {
      return <Button danger onClick={() => removeLine(record.key)}>{t("auto.remove")}</Button>;
    }
  }];
  const totalDebit = lines.reduce((sum, l) => sum + Number(l.debit || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + Number(l.credit || 0), 0);
  return <Card variant="borderless">
            <Form form={form} layout="inline" style={{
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
                <Form.Item name="posting_date" label={t("auto.posting_date")} initialValue={dayjs()}>
                    <DatePicker style={{
          width: 160
        }} />
                </Form.Item>
                <Form.Item name="description" label={t("auto.description")} rules={[{
        required: true,
        message: t("auto.description_is_required")
      }]}>
                    <Input placeholder={t("auto.e_g_manual_adjustment")} style={{
          width: 260
        }} />
                </Form.Item>
                <Form.Item>
                    <Space>
                        <Button onClick={addLine}>{t("auto.add_line")}</Button>
                    </Space>
                </Form.Item>
                <Form.Item>
                    <Space>
                        <Button type="primary" onClick={postJournal} loading={loading}>{t("auto.post_journal")}</Button>
                        <Button icon={<DownloadOutlined />} onClick={handleDownloadTemplate}>{t("auto.template")}</Button>
                        <Upload beforeUpload={handleImport} showUploadList={false} accept=".xlsx,.xls,.csv">
                            <Button icon={<UploadOutlined />}>{t("auto.import")}</Button>
                        </Upload>
                        <Button icon={<FileExcelOutlined />} onClick={handleExport}>{t("auto.export")}</Button>
                    </Space>
                </Form.Item>
            </Form>

            <Table rowKey={r => `${r.key}`} columns={columns} dataSource={lines} pagination={false} />

            <Space style={{
      marginTop: 12
    }}>
                <Text strong>{t("auto.totals")}</Text>
                <Text>{t("auto.debit")}{Number(totalDebit).toFixed(2)}</Text>
                <Text>{t("auto.credit")}{Number(totalCredit).toFixed(2)}</Text>
                <Text type={Math.abs(Number(totalDebit) - Number(totalCredit)) < 0.001 ? 'success' : 'danger'}>
                    {Number(totalDebit).toFixed(2) === Number(totalCredit).toFixed(2) ? 'Balanced' : 'Unbalanced'}
                </Text>
            </Space>
        </Card>;
};
export default ManualJournal;