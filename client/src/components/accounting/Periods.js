import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, Space, Typography, message, Modal, Input, Tag, Alert, Divider } from 'antd';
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
const Periods = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [periods, setPeriods] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const [lines, setLines] = useState([{
    key: 1,
    account_code: '',
    currency: 'EGP',
    debit: 0,
    credit: 0,
    remarks: ''
  }]);
  const [createForm] = Form.useForm();
  // Filters & sorting
  const [filterStatus, setFilterStatus] = useState('');
  const [filterRange, setFilterRange] = useState([]);
  const [searchText, setSearchText] = useState('');
  // Journal entry viewing
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryDetail, setEntryDetail] = useState(null);
  const [entriesModalOpen, setEntriesModalOpen] = useState(false);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [openingEntries, setOpeningEntries] = useState([]);
  const loadPeriods = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await accountingAPI.getPeriods();
      setPeriods(Array.isArray(data) ? data : []);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load periods');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadPeriods();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openCreate = () => {
    setCreateModalOpen(true);
    createForm.resetFields();
    const [start, end] = defaultRange();
    createForm.setFieldsValue({
      name: '',
      range: [start, end],
      status: 'OPEN'
    });
  };
  const submitCreate = async () => {
    try {
      const values = await createForm.validateFields();
      const payload = {
        name: String(values.name || '').trim(),
        start_date: formatDate(values.range?.[0]),
        end_date: formatDate(values.range?.[1]),
        status: values.status || 'OPEN'
      };
      if (!payload.name) return message.warning('Name is required');
      if (!payload.start_date || !payload.end_date) return message.warning('Start and end dates are required');
      setLoading(true);
      await accountingAPI.createPeriod(payload);
      message.success('Period created');
      setCreateModalOpen(false);
      loadPeriods();
    } catch (e) {
      if (e?.errorFields) return; // form validation
      message.error(e?.response?.data?.error || 'Failed to create period');
    } finally {
      setLoading(false);
    }
  };
  const togglePeriodStatus = async record => {
    try {
      setLoading(true);
      const st = String(record.status || '').toUpperCase();
      if (st === 'OPEN') {
        await accountingAPI.closePeriod(record.id);
        message.success('Period closed');
      } else {
        await accountingAPI.openPeriod(record.id);
        message.success('Period opened');
      }
      loadPeriods();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to update period');
    } finally {
      setLoading(false);
    }
  };
  const addLine = () => {
    setLines(prev => [...prev, {
      key: (prev[prev.length - 1]?.key || 0) + 1,
      account_code: '',
      currency: 'EGP',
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
  const currencyTotals = lines.reduce((acc, l) => {
    const cur = String(l.currency || 'EGP');
    if (!acc[cur]) acc[cur] = {
      debit: 0,
      credit: 0
    };
    acc[cur].debit += Number(l.debit || 0);
    acc[cur].credit += Number(l.credit || 0);
    return acc;
  }, {});
  const unbalancedCurrencies = Object.entries(currencyTotals).filter(([, t]) => Math.abs(Number(t.debit) - Number(t.credit)) >= 0.005).map(([cur]) => cur);
  const allBalanced = unbalancedCurrencies.length === 0;
  const openPostModal = record => {
    setSelectedPeriod(record);
    setLines([{
      key: 1,
      account_code: '',
      currency: 'EGP',
      debit: 0,
      credit: 0,
      remarks: ''
    }]);
    setPostModalOpen(true);
  };
  const postOpeningBalance = async () => {
    try {
      if (!selectedPeriod) return;
      const payload = {
        lines: lines.map(l => ({
          account_code: String(l.account_code || '').trim(),
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          currency: String(l.currency || 'EGP'),
          remarks: l.remarks || ''
        })).filter(l => l.account_code)
      };
      if (!payload.lines.length) return message.warning('Add at least one line');
      if (!allBalanced) return message.warning(`Unbalanced totals for currencies: ${unbalancedCurrencies.join(', ')}`);
      setLoading(true);
      const {
        data
      } = await accountingAPI.postOpeningBalance(selectedPeriod.id, payload);
      const created = Array.isArray(data?.created) ? data.created : [];
      message.success('Opening balance posted');
      setPostModalOpen(false);
      // Load full entry details for created opening journals and show quick access modal
      if (created.length) {
        try {
          setEntriesLoading(true);
          const details = await Promise.all(created.map(async c => {
            const resp = await accountingAPI.getJournalEntry(c.entry_id);
            return resp?.data?.entry ? resp.data.entry : {
              id: c.entry_id,
              currency: c.currency
            };
          }));
          setOpeningEntries(details);
          setSelectedPeriod(prev => prev || null);
          setEntriesModalOpen(true);
        } catch (e) {
          // ignore details load errors, entries can be viewed via list action
        } finally {
          setEntriesLoading(false);
        }
      }
      loadPeriods();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post opening balance');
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
  const viewOpeningJournals = async record => {
    try {
      setSelectedPeriod(record);
      setEntriesLoading(true);
      setEntriesModalOpen(true);
      const {
        data
      } = await accountingAPI.getJournalEntries({
        limit: 200,
        offset: 0
      });
      const entries = Array.isArray(data?.entries) ? data.entries : [];
      const filtered = entries.filter(e => String(e.source_type || '') === 'OPENING_BALANCE' && Number(e.source_id || 0) === Number(record.id));
      setOpeningEntries(filtered);
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load opening journals');
      setEntriesModalOpen(false);
    } finally {
      setEntriesLoading(false);
    }
  };
  const columns = [{
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
    sortDirections: ['ascend', 'descend']
  }, {
    title: t("auto.start"),
    dataIndex: 'start_date',
    key: 'start_date',
    width: 130,
    sorter: (a, b) => dayjs(a.start_date).unix() - dayjs(b.start_date).unix(),
    defaultSortOrder: 'ascend',
    sortDirections: ['ascend', 'descend']
  }, {
    title: t("auto.end"),
    dataIndex: 'end_date',
    key: 'end_date',
    width: 130,
    sorter: (a, b) => dayjs(a.end_date).unix() - dayjs(b.end_date).unix(),
    sortDirections: ['ascend', 'descend']
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    width: 100,
    sorter: (a, b) => String(a.status || '').localeCompare(String(b.status || '')),
    sortDirections: ['ascend', 'descend'],
    render: v => <Tag color={String(v || '').toUpperCase() === 'OPEN' ? 'green' : 'volcano'}>{String(v || '').toUpperCase()}</Tag>
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 360,
    render: (_, record) => {
      return <Space wrap>
        <Button onClick={() => togglePeriodStatus(record)}>
          {String(record.status || '').toUpperCase() === 'OPEN' ? 'Close Period' : 'Open Period'}
        </Button>
        <Button onClick={() => openPostModal(record)} disabled={String(record.status || '').toUpperCase() !== 'OPEN'}>{t("auto.post_opening_balance")}</Button>
        <Button onClick={() => viewOpeningJournals(record)}>{t("auto.view_opening_journals")}</Button>
      </Space>;
    }
  }];
  const filteredPeriods = (periods || []).filter(p => {
    const stOk = !filterStatus || String(p.status || '').toUpperCase() === String(filterStatus).toUpperCase();
    const nameOk = !searchText || String(p.name || '').toLowerCase().includes(String(searchText || '').toLowerCase());
    if (!filterRange || filterRange.length !== 2) return stOk && nameOk;
    const start = filterRange[0];
    const end = filterRange[1];
    const pStart = dayjs(p.start_date);
    const pEnd = dayjs(p.end_date);
    const overlap = pStart.isValid() && pEnd.isValid() && !(pEnd.isBefore(start) || pStart.isAfter(end));
    return stOk && nameOk && overlap;
  });
  return <Card variant="borderless">
    <Space style={{
      marginBottom: 12,
      flexWrap: 'wrap'
    }}>
      <Button type="primary" onClick={openCreate}>{t("auto.add_period")}</Button>
      <Input placeholder={t("auto.search_name")} value={searchText} onChange={e => setSearchText(e.target.value)} style={{
        width: 220
      }} />
      <Select value={filterStatus} onChange={setFilterStatus} placeholder={t("auto.filter_status")} style={{
        width: 160
      }} options={[{
        value: '',
        label: t("auto.all")
      }, {
        value: 'OPEN',
        label: t("auto.open")
      }, {
        value: 'CLOSED',
        label: t("auto.closed")
      }]} />
      <RangePicker value={filterRange} onChange={setFilterRange} />
      <Button onClick={loadPeriods}>{t("auto.refresh")}</Button>
    </Space>
    <Table rowKey={r => `${r.id}`} columns={columns} dataSource={filteredPeriods} loading={loading} pagination={{
      pageSize: 20
    }} />

    <Modal open={createModalOpen} title={t("auto.add_period")} onCancel={() => setCreateModalOpen(false)} onOk={submitCreate} okText={t("auto.create")}>
      <Form form={createForm} layout="vertical">
        <Form.Item name="name" label={t("auto.name")} rules={[{
          required: true,
          message: t("auto.name_is_required")
        }]}>
          <Input placeholder={t("auto.e_g_fy2025_q1")} />
        </Form.Item>
        <Form.Item name="range" label={t("auto.date_range")} rules={[{
          required: true,
          message: t("auto.date_range_is_required")
        }]}>
          <RangePicker />
        </Form.Item>
        <Form.Item name="status" label={t("auto.status")} initialValue="OPEN" rules={[{
          required: true
        }]}>
          <Select options={[{
            value: 'OPEN',
            label: t("auto.open")
          }, {
            value: 'CLOSED',
            label: t("auto.closed")
          }]} />
        </Form.Item>
      </Form>
    </Modal>

    <Modal open={postModalOpen} title={selectedPeriod ? `Post Opening Balance: ${selectedPeriod.name}` : 'Post Opening Balance'} onCancel={() => setPostModalOpen(false)} onOk={postOpeningBalance} okText={t("auto.post")} okButtonProps={{
      disabled: !allBalanced || !lines.some(l => l.account_code)
    }} width={900}>
      <Alert type={allBalanced ? 'success' : 'warning'} showIcon style={{
        marginBottom: 12
      }} title={allBalanced ? 'Totals are balanced per currency' : `Unbalanced totals for currencies: ${unbalancedCurrencies.join(', ') || 'None'}`} description={Object.keys(currencyTotals).length ? <div>
        {Object.entries(currencyTotals).map(([cur, t]) => {
          return <div key={cur}>{cur}{t("auto._debit")}{Number(t.debit).toFixed(2)}{t("auto._credit")}{Number(t.credit).toFixed(2)}{t("auto._diff")}{Number(t.debit - t.credit).toFixed(2)}</div>;
        })}
      </div> : 'Add lines to compute totals'} />
      <Table size="small" rowKey={r => `${r.key}`} columns={[{
        title: t("auto.account"),
        dataIndex: 'account_code',
        key: 'account_code',
        width: 220,
        render: (_, record) => <Select value={record.account_code} onChange={v => updateLine(record.key, 'account_code', v)} showSearch options={(accounts || []).map(a => ({
          value: a.code,
          label: `${a.code} ${a.name}`
        }))} style={{
          width: '100%'
        }} />
      }, {
        title: t("auto.currency"),
        dataIndex: 'currency',
        key: 'currency',
        width: 130,
        render: (_, record) => <Select value={record.currency || 'EGP'} onChange={v => updateLine(record.key, 'currency', v)} options={[{
          value: 'EGP',
          label: t("auto.l_e_egp_1")
        }, {
          value: 'USD',
          label: t("auto.usd")
        }, {
          value: 'EUR',
          label: t("auto.eur")
        }, {
          value: 'GBP',
          label: t("auto.gbp")
        }, {
          value: 'JPY',
          label: t("auto.jpy")
        }]} style={{
          width: '100%'
        }} />
      }, {
        title: t("auto.debit"),
        dataIndex: 'debit',
        key: 'debit',
        width: 130,
        render: (_, record) => <Input type="number" value={record.debit} onChange={e => updateLine(record.key, 'debit', e.target.value)} />
      }, {
        title: t("auto.credit"),
        dataIndex: 'credit',
        key: 'credit',
        width: 130,
        render: (_, record) => <Input type="number" value={record.credit} onChange={e => updateLine(record.key, 'credit', e.target.value)} />
      }, {
        title: t("auto.remarks"),
        dataIndex: 'remarks',
        key: 'remarks',
        render: (_, record) => <Input value={record.remarks} onChange={e => updateLine(record.key, 'remarks', e.target.value)} />
      }, {
        title: t("auto.remove"),
        key: 'remove',
        width: 100,
        render: (_, record) => {
          return <Button danger onClick={() => removeLine(record.key)}>{t("auto.remove")}</Button>;
        }
      }]} dataSource={lines} pagination={false} />
      <Space style={{
        marginTop: 12
      }}>
        <Button onClick={addLine}>{t("auto.add_line")}</Button>
      </Space>
    </Modal>

    <Modal open={entriesModalOpen} title={selectedPeriod ? `Opening Journals: ${selectedPeriod.name}` : 'Opening Journals'} onCancel={() => setEntriesModalOpen(false)} footer={<Button onClick={() => setEntriesModalOpen(false)}>{t("auto.close")}</Button>} width={700}>
      <Table size="small" loading={entriesLoading} rowKey={r => `${r.id}`} dataSource={openingEntries} pagination={false} columns={[{
        title: t("auto.entry"),
        dataIndex: 'id',
        key: 'id',
        width: 120,
        render: v => v ? <Button type="link" onClick={() => openEntry(v)}>#{v}</Button> : ''
      }, {
        title: t("auto.currency"),
        dataIndex: 'currency',
        key: 'currency',
        width: 120
      }, {
        title: t("auto.posting_date"),
        dataIndex: 'posting_date',
        key: 'posting_date',
        width: 160
      }, {
        title: t("auto.description"),
        dataIndex: 'description',
        key: 'description'
      }]} />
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
export default Periods;