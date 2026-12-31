import React, { useEffect, useState } from 'react';
import { Table, Button, Space, Typography, Tag, message, Modal, InputNumber, Input, Select, Drawer } from 'antd';
import { requisitionsAPI } from '../services/api';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
function Requisitions() {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState([]);
  const [approveModal, setApproveModal] = useState({
    open: false,
    requisition: null,
    items: []
  });
  const [issueModal, setIssueModal] = useState({
    open: false,
    requisition: null,
    items: []
  });
  // Create requisition modal state
  const [createVisible, setCreateVisible] = useState(false);
  const [createDept, setCreateDept] = useState('');
  const [createNotes, setCreateNotes] = useState('');
  const [createItems, setCreateItems] = useState([{
    material_id: null,
    requested_qty: 0,
    unit: '',
    remarks: ''
  }]);
  const [materials, setMaterials] = useState([]);
  // Details drawer state for partial approve/issue
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailReq, setDetailReq] = useState(null);
  const [detailItems, setDetailItems] = useState([]);
  const [approvalMap, setApprovalMap] = useState({});
  const [issueMap, setIssueMap] = useState({});
  // Edit requisition state
  const [editVisible, setEditVisible] = useState(false);
  const [editRec, setEditRec] = useState(null);
  const [editDept, setEditDept] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editItems, setEditItems] = useState([{
    material_id: null,
    requested_qty: 0,
    unit: '',
    remarks: ''
  }]);
  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await requisitionsAPI.getAll();
      setData(res || []);
    } catch (e) {
      message.error('Failed to load requisitions');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    // Fetch all materials for dropdown (includes zero stock)
    fetch('/api/materials?page=1&pageSize=1000&sortField=name&sortOrder=ascend').then(res => res.json()).then(d => setMaterials(Array.isArray(d) ? d : d?.data || [])).catch(() => { });
  }, []);
  useEffect(() => {
    fetchData();
  }, []);
  const submitRequisition = async record => {
    try {
      await requisitionsAPI.submit(record.id);
      message.success('Requisition submitted');
      fetchData();
    } catch (e) {
      message.error('Submit failed');
    }
  };
  const openApproveAll = async record => {
    try {
      const res = await requisitionsAPI.getById(record.id);
      setApproveModal({
        open: true,
        requisition: record,
        items: res.items || []
      });
    } catch (e) {
      message.error('Failed to load requisition details');
    }
  };
  const confirmApproveAll = async () => {
    const {
      requisition,
      items
    } = approveModal;
    try {
      const approvals = {
        approvals: items.map(it => ({
          item_id: it.id,
          approved_qty: it.requested_qty
        })),
        approved_by: 'auto-approve-ui'
      };
      await requisitionsAPI.approve(requisition.id, approvals);
      message.success('Approved (all items)');
      setApproveModal({
        open: false,
        requisition: null,
        items: []
      });
      fetchData();
    } catch (e) {
      message.error('Approve failed');
    }
  };
  const openIssueAll = async record => {
    try {
      const res = await requisitionsAPI.getById(record.id);
      setIssueModal({
        open: true,
        requisition: record,
        items: res.items || []
      });
    } catch (e) {
      message.error('Failed to load requisition details');
    }
  };
  const confirmIssueAll = async () => {
    const {
      requisition,
      items
    } = issueModal;
    try {
      const issues = {
        issues: items.map(it => ({
          item_id: it.id,
          issue_qty: Math.min(it.approved_qty || 0, it.requested_qty || 0)
        })),
        issued_by: 'auto-issue-ui'
      };
      await requisitionsAPI.issue(requisition.id, issues);
      message.success('Issued (all items)');
      setIssueModal({
        open: false,
        requisition: null,
        items: []
      });
      fetchData();
    } catch (e) {
      message.error('Issue failed');
    }
  };
  const downloadIssueSlip = async record => {
    try {
      const response = await requisitionsAPI.exportIssuePDF(record.id);
      const data = response?.data || response;
      const blob = new Blob([data], {
        type: 'application/pdf'
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `requisition_issue_${record.req_no || record.id}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      message.success('Issue slip downloaded');
    } catch (e) {
      console.error(e);
      message.error('Failed to download issue slip');
    }
  };

  // Open details drawer for partial approve/issue
  const openDetails = async record => {
    try {
      const res = await requisitionsAPI.getById(record.id);
      const items = res.items || [];
      const initialApprovals = {};
      const initialIssues = {};
      items.forEach(it => {
        initialApprovals[it.id] = Number(it.approved_qty || 0);
        initialIssues[it.id] = 0;
      });
      setDetailReq(record);
      setDetailItems(items);
      setApprovalMap(initialApprovals);
      setIssueMap(initialIssues);
      setDetailVisible(true);
    } catch (e) {
      message.error('Failed to load requisition details');
    }
  };
  const setApprovalQty = (itemId, val, max) => {
    const v = Math.max(0, Math.min(Number(val || 0), Number(max || Infinity)));
    setApprovalMap(prev => ({
      ...prev,
      [itemId]: v
    }));
  };
  const setIssueQty = (itemId, val, maxApproved) => {
    const v = Math.max(0, Math.min(Number(val || 0), Number(maxApproved || 0)));
    setIssueMap(prev => ({
      ...prev,
      [itemId]: v
    }));
  };
  const approveSelected = async () => {
    if (!detailReq) return;
    const payload = {
      approvals: Object.entries(approvalMap).map(([item_id, qty]) => ({
        item_id: Number(item_id),
        approved_qty: Number(qty || 0)
      })).filter(x => x.approved_qty > 0),
      approved_by: 'ui'
    };
    if (payload.approvals.length === 0) {
      message.warning('Set at least one approved quantity');
      return;
    }
    try {
      await requisitionsAPI.approve(detailReq.id, payload);
      message.success('Selected items approved');
      const res = await requisitionsAPI.getById(detailReq.id);
      setDetailItems(res.items || []);
    } catch (e) {
      message.error('Approve selected failed');
    }
  };
  const issueSelected = async () => {
    if (!detailReq) return;
    const payload = {
      issues: Object.entries(issueMap).map(([item_id, qty]) => ({
        item_id: Number(item_id),
        issue_qty: Number(qty || 0)
      })).filter(x => x.issue_qty > 0),
      issued_by: 'ui'
    };
    if (payload.issues.length === 0) {
      message.warning('Set at least one issue quantity');
      return;
    }
    try {
      await requisitionsAPI.issue(detailReq.id, payload);
      message.success('Selected items issued');
      const res = await requisitionsAPI.getById(detailReq.id);
      setDetailItems(res.items || []);
    } catch (e) {
      message.error('Issue selected failed');
    }
  };

  // === Edit & Delete handlers ===
  const openEdit = async record => {
    try {
      const full = await requisitionsAPI.getById(record.id);
      setEditRec(record);
      setEditDept(full.department || record.department || '');
      setEditNotes(full.notes || record.notes || '');
      const items = (full.items || []).map(it => ({
        material_id: it.material_id,
        requested_qty: Number(it.requested_qty || 0),
        unit: it.unit || '',
        remarks: it.remarks || ''
      }));
      setEditItems(items.length ? items : [{
        material_id: null,
        requested_qty: 0,
        unit: '',
        remarks: ''
      }]);
      setEditVisible(true);
    } catch (e) {
      message.error('Failed to load requisition for edit');
    }
  };
  const saveEdit = async () => {
    if (!editRec) return;
    try {
      const items = editItems.filter(it => Number(it.requested_qty) > 0 && it.material_id);
      const payload = {
        department: editDept,
        notes: editNotes,
        items
      };
      await requisitionsAPI.update(editRec.id, payload);
      message.success('Requisition updated');
      setEditVisible(false);
      setEditRec(null);
      setEditDept('');
      setEditNotes('');
      setEditItems([{
        material_id: null,
        requested_qty: 0,
        unit: '',
        remarks: ''
      }]);
      fetchData();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to update requisition');
    }
  };
  const deleteRequisition = async record => {
    Modal.confirm({
      title: t("auto.delete_requisition"),
      content: `Are you sure you want to delete requisition #${record.req_no || record.id}? This cannot be undone.`,
      okText: 'Delete',
      okButtonProps: {
        danger: true
      },
      onOk: async () => {
        try {
          await requisitionsAPI.delete(record.id);
          message.success('Requisition deleted');
          fetchData();
        } catch (e) {
          message.error(e?.response?.data?.error || 'Delete failed');
        }
      }
    });
  };
  const columns = [{
    title: t('common.id'),
    dataIndex: 'id',
    key: 'id',
    width: 80
  }, {
    title: t('requisitions.reqNo'),
    dataIndex: 'req_no',
    key: 'req_no',
    width: 140
  }, {
    title: t('hr.department'),
    dataIndex: 'department',
    key: 'department',
    width: 180
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    width: 150,
    render: s => <Tag color={s === 'APPROVED' ? 'green' : s?.startsWith('PARTLY') ? 'orange' : 'blue'}>{s}</Tag>
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    width: 180,
    render: d => new Date(d).toLocaleString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 760,
    render: (_, record) => {
      return <Space>
        {record.status === 'DRAFT' && <Button type="primary" onClick={() => submitRequisition(record)}>{t("auto.submit")}</Button>}
        <Button onClick={() => openApproveAll(record)} disabled={record.status === 'APPROVED'}>{t("auto.approve_all")}</Button>
        <Button onClick={() => openIssueAll(record)} disabled={record.status !== 'APPROVED' && record.status !== 'PARTLY_APPROVED'}>{t("auto.issue_all")}</Button>
        <Button onClick={() => downloadIssueSlip(record)} disabled={!['ISSUED', 'PARTLY_ISSUED'].includes(record.status)}>{t("auto.print_issue_slip")}</Button>
        <Button onClick={() => openDetails(record)}>{t("auto.details")}</Button>
        {/* Edit/Delete enabled for all statuses */}
        <>
          <Button onClick={() => openEdit(record)}>{t("auto.edit")}</Button>
          <Button danger onClick={() => deleteRequisition(record)}>{t("auto.delete")}</Button>
        </>
      </Space>;
    }
  }];
  return <div style={{
    padding: 24
  }}>
    <Space orientation="vertical" style={{
      width: '100%'
    }} size="middle">
      <div>
        <Title level={2}>{t('requisitions.title')}</Title>
        <Text type="secondary">{t('requisitions.pageDescription')}</Text>
        <div style={{
          marginTop: 12
        }}>
          <Space>
            <Button type="primary" onClick={fetchData}>{t("auto.refresh")}</Button>
            <Button onClick={() => setCreateVisible(true)}>{t("auto.create_requisition")}</Button>
          </Space>
        </div>
      </div>
      <Table rowKey="id" loading={loading} dataSource={data} columns={columns} pagination={{
        pageSize: 10
      }} />
    </Space>

    <Modal title={t("auto.approve_all_items")} open={approveModal.open} onOk={confirmApproveAll} onCancel={() => setApproveModal({
      open: false,
      requisition: null,
      items: []
    })}>
      <Text>{t("auto.approve_all_items_to_their_req")}</Text>
    </Modal>

    <Modal title={t("auto.issue_all_items")} open={issueModal.open} onOk={confirmIssueAll} onCancel={() => setIssueModal({
      open: false,
      requisition: null,
      items: []
    })}>
      <Text>{t("auto.issue_all_items_up_to_approved")}</Text>
    </Modal>

    <Modal title={t("auto.create_requisition")} open={createVisible} onOk={async () => {
      try {
        const items = createItems.filter(it => Number(it.requested_qty) > 0 && it.material_id);
        if (items.length === 0) {
          message.warning('Add at least one item with qty > 0');
          return;
        }
        await requisitionsAPI.create({
          department: createDept,
          notes: createNotes,
          items
        });
        message.success('Requisition created');
        setCreateVisible(false);
        setCreateDept('');
        setCreateNotes('');
        setCreateItems([{
          material_id: null,
          requested_qty: 0,
          unit: '',
          remarks: ''
        }]);
        fetchData();
      } catch (e) {
        console.error(e);
        message.error(e?.response?.data?.error || 'Failed to create requisition');
      }
    }} onCancel={() => setCreateVisible(false)}>
      <Space orientation="vertical" style={{
        width: '100%'
      }}>
        <Input placeholder={t("auto.department")} value={createDept} onChange={e => setCreateDept(e.target.value)} />
        <Input placeholder={t("auto.notes")} value={createNotes} onChange={e => setCreateNotes(e.target.value)} />
        {createItems.map((it, idx) => {
          return <Space key={idx} wrap>
            <Select placeholder={t("auto.material")} value={it.material_id} showSearch style={{
              minWidth: 220
            }} onChange={v => {
              const selected = materials.find(m => Number(m.id) === Number(v));
              const arr = [...createItems];
              arr[idx] = {
                ...arr[idx],
                material_id: v,
                unit: selected?.consumption_unit || arr[idx].unit
              };
              setCreateItems(arr);
            }} filterOption={(input, option) => String(option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {materials.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.consumption_unit})</Option>)}
            </Select>
            <InputNumber placeholder={t("auto.requested_qty")} value={it.requested_qty} min={0} onChange={v => {
              const arr = [...createItems];
              arr[idx] = {
                ...arr[idx],
                requested_qty: Number(v || 0)
              };
              setCreateItems(arr);
            }} />
            <Input placeholder={t("auto.unit")} value={it.unit} disabled />
            <Input placeholder={t("auto.remarks")} value={it.remarks} onChange={e => {
              const arr = [...createItems];
              arr[idx] = {
                ...arr[idx],
                remarks: e.target.value
              };
              setCreateItems(arr);
            }} />
            <Button danger onClick={() => {
              const arr = createItems.filter((_, i) => i !== idx);
              setCreateItems(arr.length ? arr : [{
                material_id: null,
                requested_qty: 0,
                unit: '',
                remarks: ''
              }]);
            }}>{t("auto.remove")}</Button>
          </Space>;
        })}
        <Button onClick={() => setCreateItems([...createItems, {
          material_id: null,
          requested_qty: 0,
          unit: '',
          remarks: ''
        }])}>{t("auto.add_item")}</Button>
      </Space>
    </Modal>

    <Modal title={editRec ? `Edit Requisition #${editRec.req_no || editRec.id}` : 'Edit Requisition'} open={editVisible} onOk={saveEdit} onCancel={() => {
      setEditVisible(false);
      setEditRec(null);
    }}>
      <Space orientation="vertical" style={{
        width: '100%'
      }}>
        <Input placeholder={t("auto.department")} value={editDept} onChange={e => setEditDept(e.target.value)} />
        <Input placeholder={t("auto.notes")} value={editNotes} onChange={e => setEditNotes(e.target.value)} />
        {editItems.map((it, idx) => {
          return <Space key={idx} wrap>
            <Select placeholder={t("auto.material")} value={it.material_id} showSearch style={{
              minWidth: 220
            }} onChange={v => {
              const selected = materials.find(m => Number(m.id) === Number(v));
              const arr = [...editItems];
              arr[idx] = {
                ...arr[idx],
                material_id: v,
                unit: selected?.consumption_unit || arr[idx].unit
              };
              setEditItems(arr);
            }} filterOption={(input, option) => String(option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {materials.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.consumption_unit})</Option>)}
            </Select>
            <InputNumber placeholder={t("auto.requested_qty")} value={it.requested_qty} min={0} onChange={v => {
              const arr = [...editItems];
              arr[idx] = {
                ...arr[idx],
                requested_qty: Number(v || 0)
              };
              setEditItems(arr);
            }} />
            <Input placeholder={t("auto.unit")} value={it.unit} disabled />
            <Input placeholder={t("auto.remarks")} value={it.remarks} onChange={e => {
              const arr = [...editItems];
              arr[idx] = {
                ...arr[idx],
                remarks: e.target.value
              };
              setEditItems(arr);
            }} />
            <Button danger onClick={() => {
              const arr = editItems.filter((_, i) => i !== idx);
              setEditItems(arr.length ? arr : [{
                material_id: null,
                requested_qty: 0,
                unit: '',
                remarks: ''
              }]);
            }}>{t("auto.remove")}</Button>
          </Space>;
        })}
        <Button onClick={() => setEditItems([...editItems, {
          material_id: null,
          requested_qty: 0,
          unit: '',
          remarks: ''
        }])}>{t("auto.add_item")}</Button>
      </Space>
    </Modal>

    <Drawer title={detailReq ? `Requisition #${detailReq.req_no} Details` : 'Requisition Details'} open={detailVisible} onClose={() => {
      setDetailVisible(false);
      setDetailReq(null);
      setDetailItems([]);
      setApprovalMap({});
      setIssueMap({});
    }} size="large">
      <Space orientation="vertical" style={{
        width: '100%'
      }} size="middle">
        <Table rowKey="id" dataSource={detailItems} pagination={false} columns={[{
          title: t("auto.material"),
          dataIndex: 'material_name',
          key: 'material_name'
        }, {
          title: t("auto.requested"),
          dataIndex: 'requested_qty',
          key: 'requested_qty'
        }, {
          title: t("auto.approved"),
          dataIndex: 'approved_qty',
          key: 'approved_qty'
        }, {
          title: t("auto.set_approved_qty"),
          key: 'setA',
          render: (_, it) => <InputNumber min={0} max={it.requested_qty} value={approvalMap[it.id] ?? 0} onChange={v => setApprovalQty(it.id, v, it.requested_qty)} />
        }, {
          title: t("auto.issue_qty"),
          key: 'setI',
          render: (_, it) => <InputNumber min={0} max={it.approved_qty || 0} value={issueMap[it.id] ?? 0} onChange={v => setIssueQty(it.id, v, it.approved_qty || 0)} />
        }]} />

        <Space>
          <Button type="primary" onClick={approveSelected}>{t("auto.approve_selected")}</Button>
          <Button onClick={issueSelected} disabled={(detailItems || []).every(it => Number(it.approved_qty || 0) <= 0)}>{t("auto.issue_selected")}</Button>
        </Space>
      </Space>
    </Drawer>
  </div>;
}
export default Requisitions;