import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, Space, Typography, message, Modal, Input, Tag, Divider, Alert } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI } from '../../services/api';
const {
  Text
} = Typography;
const formatDate = d => {
  if (!d) return null;
  return typeof d.format === 'function' ? d.format('YYYY-MM-DD') : new Date(d).toISOString().slice(0, 10);
};
const BankReconciliation = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [statements, setStatements] = useState([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [current, setCurrent] = useState(null);
  const [unmatched, setUnmatched] = useState([]);
  const [csvText, setCsvText] = useState('');
  const [createForm] = Form.useForm();
  const [lineForm] = Form.useForm();
  const [matchInputs, setMatchInputs] = useState({});
  const loadStatements = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getBankStatements();
      setStatements(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load bank statements');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadStatements();
  }, []);
  const openCreate = () => {
    setCreateOpen(true);
    createForm.resetFields();
    createForm.setFieldsValue({
      currency: 'EGP',
      statement_start_date: dayjs(),
      statement_end_date: dayjs(),
      opening_balance: 0,
      closing_balance: 0
    });
  };
  const createStatement = async () => {
    try {
      const v = await createForm.validateFields();
      const payload = {
        bank_account_code: v.bank_account_code || null,
        currency: v.currency || 'EGP',
        statement_start_date: v.statement_start_date ? formatDate(v.statement_start_date) : null,
        statement_end_date: v.statement_end_date ? formatDate(v.statement_end_date) : null,
        opening_balance: Number(v.opening_balance || 0),
        closing_balance: Number(v.closing_balance || 0)
      };
      setLoading(true);
      await accountingAPI.createBankStatement(payload);
      message.success('Bank statement created');
      setCreateOpen(false);
      loadStatements();
    } catch (e) {
      if (e?.errorFields) return;
      message.error(e?.response?.data?.error || 'Failed to create statement');
    } finally {
      setLoading(false);
    }
  };
  const viewStatement = async stmtId => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getBankStatement(stmtId);
      setCurrent(data || null);
      setViewOpen(true);
      try {
        const {
          data: unmatchedRows
        } = await accountingAPI.getUnmatchedBankLines(stmtId);
        setUnmatched(Array.isArray(unmatchedRows) ? unmatchedRows : []);
      } catch (_) {
        setUnmatched([]);
      }
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load statement');
    } finally {
      setLoading(false);
    }
  };
  const addLine = async () => {
    try {
      const v = await lineForm.validateFields();
      const payload = {
        lines: [{
          txn_date: v.txn_date ? formatDate(v.txn_date) : null,
          description: v.description || null,
          amount: Number(v.amount || 0),
          reference: v.reference || null
        }]
      };
      setLoading(true);
      await accountingAPI.addBankStatementLine(current.id, payload);
      message.success('Line added');
      viewStatement(current.id);
      lineForm.resetFields();
    } catch (e) {
      if (e?.errorFields) return;
      message.error(e?.response?.data?.error || 'Failed to add line');
    } finally {
      setLoading(false);
    }
  };
  const importCsv = async () => {
    if (!current?.id) return;
    if (!csvText || !csvText.trim()) {
      message.warning('Paste CSV text first');
      return;
    }
    setLoading(true);
    try {
      await accountingAPI.importBankStatement(current.id, csvText);
      message.success('CSV imported');
      setCsvText('');
      viewStatement(current.id);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to import CSV');
    } finally {
      setLoading(false);
    }
  };
  const matchLine = async line => {
    const entryIdStr = matchInputs[line.id];
    const entryId = Number(entryIdStr);
    if (!Number.isFinite(entryId) || entryId <= 0) {
      message.warning('Enter a valid entry ID');
      return;
    }
    setLoading(true);
    try {
      await accountingAPI.matchBankStatementLine(current.id, {
        line_id: line.id,
        entry_id: entryId
      });
      message.success(`Matched line #${line.id} to entry #${entryId}`);
      setMatchInputs(s => ({
        ...s,
        [line.id]: ''
      }));
      viewStatement(current.id);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to match line');
    } finally {
      setLoading(false);
    }
  };
  const columns = [{
    title: 'ID',
    dataIndex: 'id',
    key: 'id',
    width: 80
  }, {
    title: t("auto.bank_account"),
    dataIndex: 'bank_account_code',
    key: 'bank_account_code',
    width: 140
  }, {
    title: t("auto.currency"),
    dataIndex: 'currency',
    key: 'currency',
    width: 100
  }, {
    title: t("auto.start"),
    dataIndex: 'statement_start_date',
    key: 'statement_start_date',
    width: 160
  }, {
    title: t("auto.end"),
    dataIndex: 'statement_end_date',
    key: 'statement_end_date',
    width: 160
  }, {
    title: t("auto.opening"),
    dataIndex: 'opening_balance',
    key: 'opening_balance',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.closing"),
    dataIndex: 'closing_balance',
    key: 'closing_balance',
    align: 'right',
    width: 120,
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 220,
    render: (_, record) => {
      return <Space>
        <Button type="primary" onClick={() => viewStatement(record.id)}>{t("auto.view")}</Button>
      </Space>;
    }
  }];
  const downloadTemplate = async () => {
    try {
      const blob = await accountingAPI.getBankStatementTemplate();
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'bank_statement_template.csv');
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (e) {
      message.error('Failed to download template');
    }
  };
  const exportData = async () => {
    try {
      const blob = await accountingAPI.exportBankStatements();
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'bank_statements.xlsx');
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
    } catch (e) {
      message.error('Failed to export data');
    }
  };
  const handleFileUpload = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setLoading(true);
    try {
      const res = await accountingAPI.importBankStatements(formData);
      message.success(res.data?.message || 'Import successful');
      loadStatements();
    } catch (error) {
      message.error(error?.response?.data?.error || 'Import failed');
    } finally {
      setLoading(false);
      e.target.value = null;
    }
  };
  return <Card variant="borderless">
    <Space style={{
      marginBottom: 12
    }}>
      <Button type="primary" onClick={openCreate}>{t("auto.new_statement")}</Button>
      <Button onClick={loadStatements}>{t("auto.refresh")}</Button>
      <Button onClick={downloadTemplate}>{t("auto.template")}</Button>
      <Button onClick={() => document.getElementById('import-file-bank').click()}>{t("auto.import")}</Button>
      <Button onClick={exportData}>{t("auto.export")}</Button>
      <input type="file" id="import-file-bank" style={{
        display: 'none'
      }} accept=".xlsx,.xls,.csv" onChange={handleFileUpload} />
    </Space>
    <Table rowKey={r => `${r.id}`} columns={columns} dataSource={statements} loading={loading} pagination={{
      pageSize: 20
    }} />

    <Modal open={createOpen} title={t("auto.create_bank_statement")} onCancel={() => setCreateOpen(false)} onOk={createStatement} okText={t("auto.create")}>
      <Form form={createForm} layout="vertical">
        <Form.Item name="bank_account_code" label={t("auto.bank_account_code")}>
          <Input placeholder={t("auto.leave_blank_to_use_settings")} />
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
        <Form.Item name="statement_start_date" label={t("auto.start_date")}>
          <DatePicker style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item name="statement_end_date" label={t("auto.end_date")}>
          <DatePicker style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item name="opening_balance" label={t("auto.opening_balance")} initialValue={0}>
          <Input type="number" step="0.01" />
        </Form.Item>
        <Form.Item name="closing_balance" label={t("auto.closing_balance")} initialValue={0}>
          <Input type="number" step="0.01" />
        </Form.Item>
      </Form>
    </Modal>

    <Modal open={viewOpen} title={current ? `Statement #${current.id}` : 'Statement'} width={900} onCancel={() => {
      setViewOpen(false);
      setCurrent(null);
      setUnmatched([]);
      setCsvText('');
      setMatchInputs({});
    }} footer={<Button onClick={() => {
      setViewOpen(false);
      setCurrent(null);
    }}>{t("auto.close")}</Button>}>
      {current ? <div>
        <Space wrap style={{
          marginBottom: 8
        }}>
          <Tag color="blue">{t("auto.bank")}{current.bank_account_code || 'Default'}</Tag>
          <Tag color="geekblue">{t("auto.currency_1")}{current.currency || 'EGP'}</Tag>
          <Tag color="green">{t("auto.period_1")}{current.statement_start_date} → {current.statement_end_date}</Tag>
        </Space>
        <Divider titlePlacement="left">{t("auto.lines")}</Divider>
        <Table size="small" columns={[{
          title: t("auto.date"),
          dataIndex: 'txn_date',
          key: 'txn_date',
          width: 140
        }, {
          title: t("auto.description"),
          dataIndex: 'description',
          key: 'description'
        }, {
          title: t("auto.amount"),
          dataIndex: 'amount',
          key: 'amount',
          align: 'right',
          width: 120,
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.currency"),
          dataIndex: 'currency',
          key: 'currency',
          width: 100
        }, {
          title: t("auto.matched"),
          dataIndex: 'matched',
          key: 'matched',
          width: 90,
          render: v => {
            return v ? <Tag color="green">{t("auto.yes")}</Tag> : <Tag color="red">{t("auto.no")}</Tag>;
          }
        }, {
          title: t("auto.entry"),
          dataIndex: 'matched_entry_id',
          key: 'matched_entry_id',
          width: 120,
          render: v => v ? <Button type="link">#{v}</Button> : ''
        }]} dataSource={current.lines || []} pagination={false} />

        <Divider titlePlacement="left">{t("auto.add_line")}</Divider>
        <Form form={lineForm} layout="inline" style={{
          marginBottom: 8
        }}>
          <Form.Item name="txn_date" label={t("auto.date")} rules={[{
            required: true,
            message: t("auto.date_required")
          }]}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="description" label={t("auto.description")} rules={[{
            required: true,
            message: t("auto.description_required")
          }]}>
            <Input style={{
              width: 200
            }} />
          </Form.Item>
          <Form.Item name="amount" label={t("auto.amount")} rules={[{
            required: true,
            message: t("auto.amount_required")
          }]}>
            <Input type="number" step="0.01" style={{
              width: 140
            }} />
          </Form.Item>
          <Form.Item name="reference" label={t("auto.reference")}>
            <Input style={{
              width: 160
            }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" onClick={addLine}>{t("auto.add")}</Button>
          </Form.Item>
        </Form>

        <Divider titlePlacement="left">{t("auto.import_csv")}</Divider>
        <Alert type="info" showIcon title={t("auto.csv_format_date_description_am")} style={{
          marginBottom: 8
        }} />
        <Input.TextArea value={csvText} onChange={e => setCsvText(e.target.value)} rows={6} placeholder={t("auto.paste_csv_here")} />
        <Space style={{
          marginTop: 8
        }}>
          <Button onClick={() => setCsvText('')}>{t("auto.clear")}</Button>
          <Button type="primary" onClick={importCsv}>{t("auto.import")}</Button>
        </Space>

        <Divider titlePlacement="left" style={{
          marginTop: 16
        }}>{t("auto.unmatched_lines")}</Divider>
        <Table size="small" columns={[{
          title: t("auto.date"),
          dataIndex: 'txn_date',
          key: 'txn_date',
          width: 120
        }, {
          title: t("auto.description"),
          dataIndex: 'description',
          key: 'description'
        }, {
          title: t("auto.amount"),
          dataIndex: 'amount',
          key: 'amount',
          align: 'right',
          width: 120,
          render: v => Number(v || 0).toFixed(2)
        }, {
          title: t("auto.match_entry"),
          key: 'match',
          width: 260,
          render: (_, row) => {
            return <Space>
              <Input placeholder={t("auto.entry_id")} value={matchInputs[row.id] || ''} onChange={e => setMatchInputs(s => ({
                ...s,
                [row.id]: e.target.value
              }))} style={{
                width: 120
              }} />
              <Button type="primary" onClick={() => matchLine(row)}>{t("auto.match")}</Button>
            </Space>;
          }
        }]} dataSource={unmatched} pagination={false} />
      </div> : <Text type="secondary">{t("auto.select_a_statement_to_view_det")}</Text>}
    </Modal>
  </Card>;
};
export default BankReconciliation;