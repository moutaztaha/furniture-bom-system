import React, { useEffect, useState, useRef } from 'react';
import { Tabs, Table, Button, Space, Typography, Tag, message, Drawer, InputNumber, Select, Modal, Input, Checkbox, Popconfirm } from 'antd';
import { purchaseAPI, reportsAPI } from '../services/api';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
function Purchasing() {
  const {
    t
  } = useLocalization();
  const [activeTab, setActiveTab] = useState('requests');
  const [loading, setLoading] = useState(false);
  const [prs, setPRs] = useState([]);
  const [pos, setPOs] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [prDetailVisible, setPrDetailVisible] = useState(false);
  const [prDetail, setPrDetail] = useState(null);
  const [prApprovals, setPrApprovals] = useState({});
  const [suppliers, setSuppliers] = useState([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState(null);
  const [poDetailVisible, setPoDetailVisible] = useState(false);
  const [poDetail, setPoDetail] = useState(null);
  const [poReceiveQty, setPoReceiveQty] = useState({});
  const [emailModalVisible, setEmailModalVisible] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [emailCc, setEmailCc] = useState('');
  const [emailBcc, setEmailBcc] = useState('');
  const [useRichText, setUseRichText] = useState(true);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState(null);
  const rteRef = useRef(null);
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);

  // Create PR modal state
  const [prCreateVisible, setPrCreateVisible] = useState(false);
  const [prCreateDept, setPrCreateDept] = useState('');
  const [prCreateNotes, setPrCreateNotes] = useState('');
  const [prCreateItems, setPrCreateItems] = useState([{
    material_id: null,
    requested_qty: 0,
    unit: '',
    supplier_id: null,
    remarks: ''
  }]);
  const [materials, setMaterials] = useState([]);
  // Create PO modal state
  const [poCreateVisible, setPoCreateVisible] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState(null);
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState([{
    material_id: null,
    ordered_qty: 0,
    unit: '',
    price: 0
  }]);
  const [editingPRId, setEditingPRId] = useState(null);
  const [editingPOId, setEditingPOId] = useState(null);
  const fetchPRs = async () => {
    try {
      const res = await purchaseAPI.listRequests();
      setPRs(res || []);
    } catch (e) {
      message.error('Failed to load purchase requests');
    }
  };
  const fetchPOs = async () => {
    try {
      const res = await purchaseAPI.listOrders();
      setPOs(res || []);
    } catch (e) {
      message.error('Failed to load purchase orders');
    }
  };
  const fetchReceipts = async () => {
    try {
      const res = await purchaseAPI.listReceipts();
      setReceipts(res || []);
    } catch (e) {
      message.error('Failed to load receipts');
    }
  };
  const loadData = async () => {
    setLoading(true);
    await Promise.all([fetchPRs(), fetchPOs(), fetchReceipts()]);
    setLoading(false);
  };
  useEffect(() => {
    loadData();
  }, []);
  useEffect(() => {
    // Fetch all materials for dropdown (includes zero stock)
    fetch('/api/materials?page=1&pageSize=1000&sortField=name&sortOrder=ascend').then(res => res.json()).then(d => setMaterials(Array.isArray(d) ? d : d?.data || [])).catch(() => { });
  }, []);

  // Fetch suppliers on mount for use in PR creation modal
  useEffect(() => {
    fetch('/api/suppliers').then(res => res.json()).then(d => setSuppliers(Array.isArray(d) ? d : [])).catch(() => { });
  }, []);
  const submitPR = async record => {
    try {
      await purchaseAPI.submitRequest(record.id);
      message.success('PR submitted');
      fetchPRs();
    } catch (e) {
      message.error('Submit failed');
    }
  };
  const approvePRAll = async record => {
    try {
      setLoading(true);
      const pr = await purchaseAPI.getRequest(record.id);
      const approvalsPayload = {
        approved_by: 'System',
        approvals: (pr.items || []).map(it => ({
          item_id: it.id,
          approved_qty: it.requested_qty || 0
        }))
      };
      await purchaseAPI.approveRequest(record.id, approvalsPayload);
      message.success('PR approved');
      await fetchPRs();
    } catch (e) {
      console.error(e);
      message.error('Failed to approve PR');
    } finally {
      setLoading(false);
    }
  };
  const handleEditPR = async record => {
    try {
      setLoading(true);
      const pr = await purchaseAPI.getRequest(record.id);
      setPrCreateDept(pr.department || '');
      setPrCreateNotes(pr.notes || '');
      setPrCreateItems((pr.items || []).map(it => ({
        material_id: it.material_id,
        requested_qty: Number(it.requested_qty || 0),
        unit: it.unit || '',
        supplier_id: it.supplier_id ?? null,
        remarks: it.remarks || ''
      })));
      setEditingPRId(record.id);
      setPrCreateVisible(true);
    } catch (e) {
      console.error(e);
      message.error('Failed to load PR for edit');
    } finally {
      setLoading(false);
    }
  };
  const handleDeletePR = async record => {
    try {
      await purchaseAPI.deleteRequest(record.id);
      message.success('Purchase request deleted');
      fetchPRs();
    } catch (e) {
      console.error(e);
      message.error(e?.response?.data?.error || 'Failed to delete purchase request');
    }
  };
  const handleEditPO = async record => {
    try {
      setLoading(true);
      const po = await purchaseAPI.getOrder(record.id);
      setPoSupplierId(po.supplier_id || null);
      setPoNotes(po.notes || '');
      setPoItems((po.items || []).map(it => ({
        material_id: it.material_id,
        ordered_qty: Number(it.ordered_qty || 0),
        unit: it.unit || '',
        price: Number(it.price || 0)
      })));
      setEditingPOId(record.id);
      setPoCreateVisible(true);
    } catch (e) {
      console.error(e);
      message.error('Failed to load PO for edit');
    } finally {
      setLoading(false);
    }
  };
  const handleDeletePO = async record => {
    try {
      await purchaseAPI.deleteOrder(record.id);
      message.success('Purchase order deleted');
      fetchPOs();
    } catch (e) {
      console.error(e);
      message.error(e?.response?.data?.error || 'Failed to delete purchase order');
    }
  };
  const handleDeleteReceipt = async record => {
    try {
      await purchaseAPI.deleteReceipt(record.id);
      message.success('Receipt deleted');
      await fetchReceipts();
      // If viewing a PO, refresh details in case PO item quantities changed
      if (poDetail?.id && Number(record.po_id) === Number(poDetail.id)) {
        try {
          const po = await purchaseAPI.getOrder(poDetail.id);
          setPoDetail(po);
        } catch { }
      }
    } catch (e) {
      console.error(e);
      message.error(e?.response?.data?.error || 'Failed to delete receipt');
    }
  };
  const openPRDetail = async record => {
    try {
      setLoading(true);
      const pr = await purchaseAPI.getRequest(record.id);
      setPrDetail(pr);
      const initial = {};
      (pr.items || []).forEach(it => {
        initial[it.id] = Number(it.approved_qty ?? 0);
      });
      setPrApprovals(initial);
      // Load suppliers for optional override
      try {
        const resp = await fetch('/api/suppliers');
        const data = await resp.json();
        setSuppliers(Array.isArray(data) ? data : []);
      } catch (e) {
        console.warn('Failed to load suppliers');
      }
      setSelectedSupplierId(null);
      setPrDetailVisible(true);
    } catch (e) {
      console.error(e);
      message.error('Failed to load PR details');
    } finally {
      setLoading(false);
    }
  };
  const setApprovalQty = (itemId, value) => {
    setPrApprovals(prev => ({
      ...prev,
      [itemId]: Number(value || 0)
    }));
  };
  const approveSelected = async () => {
    if (!prDetail) return;
    try {
      setLoading(true);
      const approvalsPayload = {
        approved_by: 'System',
        approvals: (prDetail.items || []).map(it => ({
          item_id: it.id,
          approved_qty: Number(prApprovals[it.id] || 0)
        })).filter(a => a.approved_qty > 0)
      };
      await purchaseAPI.approveRequest(prDetail.id, approvalsPayload);
      message.success('Selected items approved');
      const pr = await purchaseAPI.getRequest(prDetail.id);
      setPrDetail(pr);
      const updated = {};
      (pr.items || []).forEach(it => {
        updated[it.id] = Number(it.approved_qty || 0);
      });
      setPrApprovals(updated);
      await fetchPRs();
    } catch (e) {
      console.error(e);
      message.error('Failed to approve selected');
    } finally {
      setLoading(false);
    }
  };
  const generatePOsFromPR = async () => {
    if (!prDetail) return;
    try {
      setLoading(true);
      const res = await purchaseAPI.generatePOFromPR(prDetail.id, selectedSupplierId || null);
      const created = res?.created_pos || [];
      const poNos = created.map(c => c.po_no).join(', ');
      message.success(`Generated ${created.length} PO(s)${poNos ? `: ${poNos}` : ''}`);
      await fetchPOs();
    } catch (e) {
      console.error(e);
      message.error(e?.response?.data?.error || 'Failed to generate POs from PR');
    } finally {
      setLoading(false);
    }
  };
  const openPODetail = async record => {
    try {
      setLoading(true);
      const po = await purchaseAPI.getOrder(record.id);
      setPoDetail(po);
      const initial = {};
      (po.items || []).forEach(it => {
        initial[it.id] = 0;
      });
      setPoReceiveQty(initial);
      setPoDetailVisible(true);
    } catch (e) {
      console.error(e);
      message.error('Failed to load PO details');
    } finally {
      setLoading(false);
    }
  };
  const setReceiveQty = (poItemId, qty, orderedQty, alreadyReceived = 0) => {
    const val = Math.max(0, Math.min(Number(qty || 0), Number(orderedQty) - Number(alreadyReceived)));
    setPoReceiveQty(prev => ({
      ...prev,
      [poItemId]: val
    }));
  };
  const sendPO = async recordOrId => {
    const id = typeof recordOrId === 'object' ? recordOrId.id : recordOrId;
    try {
      await purchaseAPI.sendOrder(id);
      message.success('PO marked as SENT');
      fetchPOs();
      if (poDetail?.id === id) {
        const po = await purchaseAPI.getOrder(id);
        setPoDetail(po);
      }
    } catch (e) {
      message.error('Send failed');
    }
  };
  const openEmailPreview = async () => {
    if (!poDetail) return;
    try {
      const defaultSubject = `Purchase Order #${poDetail.po_no || poDetail.id}`;
      const defaultBody = `<p>Dear ${poDetail.supplier_name || 'Supplier'},</p>` + `<p>Please find Purchase Order #${poDetail.po_no || poDetail.id} attached or available via the system.</p>` + `<p>{t("auto.regards_")}</p>`;
      setEmailSubject(defaultSubject);
      setEmailBody(defaultBody);
      setEmailTo(poDetail.supplier_email || '');
      setEmailCc('');
      setEmailBcc('');
      // Load saved templates
      try {
        const templates = await purchaseAPI.getEmailTemplates();
        setEmailTemplates(templates);
        const def = templates.find(t => t.id === 'default') || templates[0];
        if (def) {
          setSelectedTemplateId(def.id);
          const applied = applyTemplate(def);
          setEmailSubject(applied.subject);
          setEmailBody(applied.html);
        }
      } catch { }
      // Fetch PDF and create preview URL
      const res = await reportsAPI.exportPurchaseOrderPDF(poDetail.id);
      const data = res?.data || res; // axios returns .data
      const blob = new Blob([data], {
        type: 'application/pdf'
      });
      const url = window.URL.createObjectURL(blob);
      setPdfPreviewUrl(url);
      setEmailModalVisible(true);
    } catch (e) {
      console.error(e);
      message.error('Failed to prepare email preview');
    }
  };
  const applyTemplate = tpl => {
    const companyName = process.env.REACT_APP_COMPANY_NAME || 'BOM System';
    const poNumber = poDetail?.po_no || poDetail?.id;
    const supplierName = poDetail?.supplier_name || 'Supplier';
    const linkText = 'attached';
    const replacements = {
      '{{company.name}}': companyName,
      '{{po.number}}': String(poNumber),
      '{{supplier.name}}': supplierName,
      '{{po.linkText}}': linkText
    };
    let subject = tpl.subject || '';
    let html = tpl.html || '';
    Object.entries(replacements).forEach(([key, value]) => {
      const re = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      subject = subject.replace(re, value);
      html = html.replace(re, value);
    });
    return {
      subject,
      html
    };
  };
  const closeEmailModal = () => {
    if (pdfPreviewUrl) {
      window.URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(null);
    }
    setEmailModalVisible(false);
  };
  const handleSendEmail = async () => {
    if (!poDetail) return;
    try {
      const bodyHtml = useRichText && rteRef.current ? rteRef.current.innerHTML : emailBody;
      const ccArr = (emailCc || '').split(/[;,,\s]+/).map(s => s.trim()).filter(Boolean);
      const bccArr = (emailBcc || '').split(/[;,,\s]+/).map(s => s.trim()).filter(Boolean);
      await purchaseAPI.sendOrder(poDetail.id, {
        subject: emailSubject,
        body: bodyHtml,
        to: emailTo,
        cc: ccArr,
        bcc: bccArr
      });
      message.success('Email sent and PO marked as SENT');
      closeEmailModal();
      await fetchPOs();
      const po = await purchaseAPI.getOrder(poDetail.id);
      setPoDetail(po);
    } catch (e) {
      console.error(e);
      message.error('Failed to send email');
    }
  };
  const createAndPostReceipt = async () => {
    if (!poDetail) return;
    try {
      setLoading(true);
      const itemsPayload = (poDetail.items || []).map(it => ({
        po_item_id: it.id,
        material_id: it.material_id,
        received_qty: Number(poReceiveQty[it.id] || 0),
        unit: it.material_unit || it.unit || null,
        remarks: ''
      })).filter(x => x.received_qty > 0);
      if (itemsPayload.length === 0) {
        message.warning('Set received quantities before posting receipt');
        return;
      }
      const receiptRes = await purchaseAPI.createReceipt({
        po_id: poDetail.id,
        items: itemsPayload
      });
      const receiptId = receiptRes?.data?.id || receiptRes?.id; // support either style
      await purchaseAPI.postReceipt(receiptId);
      message.success('Receipt posted and inventory updated');
      setPoDetailVisible(false);
      setPoDetail(null);
      setPoReceiveQty({});
      await Promise.all([fetchPOs(), fetchReceipts()]);
    } catch (e) {
      console.error(e);
      message.error('Failed to create/post receipt');
    } finally {
      setLoading(false);
    }
  };
  const prColumns = [{
    title: t('common.id'),
    dataIndex: 'id',
    key: 'id',
    width: 80
  }, {
    title: t('purchasing.prNo'),
    dataIndex: 'pr_no',
    key: 'pr_no',
    width: 140
  }, {
    title: t('hr.department'),
    dataIndex: 'department',
    key: 'department',
    width: 180
  }, {
    title: t('purchasing.requested'),
    dataIndex: 'total_requested',
    key: 'total_requested',
    width: 120
  }, {
    title: t('purchasing.approved'),
    dataIndex: 'total_approved',
    key: 'total_approved',
    width: 120
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    width: 140,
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
    width: 520,
    render: (_, record) => {
      return <Space>
        {record.status === 'DRAFT' && <Button type="primary" onClick={() => submitPR(record)}>{t("auto.submit")}</Button>}
        <Button onClick={() => approvePRAll(record)} disabled={record.status === 'APPROVED'}>{t("auto.approve_all")}</Button>
        <Button onClick={() => openPRDetail(record)}>{t("auto.details")}</Button>
        <Button onClick={() => handleEditPR(record)}>{t("auto.edit")}</Button>
        <Popconfirm title={t("auto.delete_this_purchase_request")} onConfirm={() => handleDeletePR(record)} okText={t("auto.delete")} cancelText={t("auto.cancel")}>
          <Button danger>{t("auto.delete")}</Button>
        </Popconfirm>
      </Space>;
    }
  }];
  const poColumns = [{
    title: t('common.id'),
    dataIndex: 'id',
    key: 'id',
    width: 80
  }, {
    title: t('purchasing.poNo'),
    dataIndex: 'po_no',
    key: 'po_no',
    width: 140,
    render: (_, record) => record.po_no || record.po_number
  }, {
    title: t('suppliers.title'),
    dataIndex: 'supplier_name',
    key: 'supplier_name',
    width: 200
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    width: 140,
    render: s => <Tag color={s === 'SENT' ? 'green' : s?.includes('RECEIVED') ? 'blue' : 'default'}>{s}</Tag>
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    width: 180,
    render: d => new Date(d).toLocaleString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 460,
    render: (_, record) => {
      return <Space>
        <Button onClick={() => openPODetail(record)}>{t("auto.view")}</Button>
        <Button onClick={() => sendPO(record)}>{t("auto.send")}</Button>
        <Button onClick={() => handleEditPO(record)}>{t("auto.edit")}</Button>
        <Popconfirm title={t("auto.delete_this_purchase_order")} onConfirm={() => handleDeletePO(record)} okText={t("auto.delete")} cancelText={t("auto.cancel")}>
          <Button danger>{t("auto.delete")}</Button>
        </Popconfirm>
      </Space>;
    }
  }];
  const receiptColumns = [{
    title: 'ID',
    dataIndex: 'id',
    key: 'id',
    width: 80
  }, {
    title: t("auto.receipt_no"),
    dataIndex: 'receipt_no',
    key: 'receipt_no',
    width: 160
  }, {
    title: t("auto.po_id"),
    dataIndex: 'po_id',
    key: 'po_id',
    width: 100
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    width: 140,
    render: s => <Tag color={s === 'POSTED' ? 'green' : 'blue'}>{s}</Tag>
  }, {
    title: t("auto.created"),
    dataIndex: 'created_at',
    key: 'created_at',
    render: d => new Date(d).toLocaleString()
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 440,
    render: (_, record) => {
      return <Space>
        <Button onClick={() => purchaseAPI.postReceipt(record.id)} disabled={record.status === 'POSTED'}>{t("auto.post")}</Button>
        <Button onClick={() => handleDownloadReceiptPDF(record.id)}>{t("auto.print_receipt")}</Button>
        <Popconfirm title={t("auto.delete_this_receipt")} description={record.status === 'POSTED' ? 'This will reverse inventory and PO quantities.' : undefined} onConfirm={() => handleDeleteReceipt(record)} okText={t("auto.delete")} cancelText={t("auto.cancel")}>
          <Button danger>{t("auto.delete")}</Button>
        </Popconfirm>
      </Space>;
    }
  }];
  const handleDownloadPOPDF = async () => {
    if (!poDetail?.id) return;
    try {
      const response = await reportsAPI.exportPurchaseOrderPDF(poDetail.id);
      const blob = new Blob([response.data], {
        type: 'application/pdf'
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `purchase_order_${poDetail.id}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      message.success('PO PDF downloaded');
    } catch (e) {
      console.error(e);
      message.error('Failed to download PO PDF');
    }
  };
  const handleDownloadReceiptPDF = async receiptId => {
    if (!receiptId) return;
    try {
      const response = await purchaseAPI.exportReceiptPDF(receiptId);
      const data = response?.data || response;
      const blob = new Blob([data], {
        type: 'application/pdf'
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `goods_receipt_${receiptId}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      message.success('Receipt PDF downloaded');
    } catch (e) {
      console.error(e);
      message.error('Failed to download receipt PDF');
    }
  };
  return <div style={{
    padding: 24
  }}>
    <Space orientation="vertical" style={{
      width: '100%'
    }} size="middle">
      <div>
        <Title level={2}>{t('purchasing.title')}</Title>
        <Text type="secondary">{t('purchasing.pageDescription')}</Text>
        <div style={{
          marginTop: 12
        }}>
          <Space>
            <Button type="primary" onClick={loadData}>{t("auto.refresh")}</Button>
            <Button onClick={() => setPrCreateVisible(true)}>{t("auto.create_purchase_request")}</Button>
            <Button onClick={() => setPoCreateVisible(true)}>{t("auto.create_purchase_order")}</Button>
          </Space>
        </div>
      </div>
      <Tabs items={[{
        key: 'requests',
        label: t('purchasing.purchaseRequests'),
        children: <Table rowKey="id" loading={loading} dataSource={prs} columns={prColumns} pagination={{
          pageSize: 10
        }} scroll={{
          y: 360
        }} />
      }, {
        key: 'orders',
        label: t('purchasing.purchaseOrders'),
        children: <Table rowKey="id" loading={loading} dataSource={pos} columns={poColumns} pagination={{
          pageSize: 10
        }} scroll={{
          y: 360
        }} />
      }, {
        key: 'receipts',
        label: t('purchasing.receipts'),
        children: <Table rowKey="id" loading={loading} dataSource={receipts} columns={receiptColumns} pagination={{
          pageSize: 10
        }} scroll={{
          y: 360
        }} />
      }]} />

      <Drawer title={`PO ${poDetail?.order?.po_no || ''}`} size="large" open={!!poDetail} onClose={() => setPoDetail(null)} extra={<Space>
        <Button onClick={() => message.info('Sending to supplier (mock)')}>{t("auto.send_to_supplier")}</Button>
        <Button onClick={() => message.info('Downloading PDF (mock)')}>{t("auto.download_pdf")}</Button>
        <Button onClick={() => message.info('Email preview (mock)')}>{t("auto.email_preview")}</Button>
        <Button type="primary" onClick={() => message.success('Receipt created & posted (mock)')}>{t("auto.create_post_receipt")}</Button>
      </Space>}>
        <Text type="secondary">{t("auto.po_details_will_appear_here")}</Text>
      </Drawer>
    </Space>

    <Drawer title={prDetail ? `PR #${prDetail.pr_no} Details` : 'PR Details'} open={prDetailVisible} onClose={() => {
      setPrDetailVisible(false);
      setPrDetail(null);
      setPrApprovals({});
      setSelectedSupplierId(null);
    }} size="large">
      <Space orientation="vertical" style={{
        width: '100%'
      }} size="middle">
        <Table rowKey="id" dataSource={prDetail?.items || []} columns={[{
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
          key: 'set',
          render: (_, it) => <InputNumber min={0} max={it.requested_qty} value={prApprovals[it.id] ?? 0} onChange={v => setApprovalQty(it.id, v)} />
        }]} pagination={false} />

        <Space>
          <Button type="primary" onClick={approveSelected}>{t("auto.approve_selected")}</Button>
          <Select style={{
            minWidth: 240
          }} placeholder={t("auto.optional_force_single_supplier")} value={selectedSupplierId} onChange={setSelectedSupplierId} allowClear options={(suppliers || []).map(s => ({
            label: s.name,
            value: s.id
          }))} />
          <Button onClick={generatePOsFromPR} disabled={!prDetail || (prDetail.items || []).every(it => Number(it.approved_qty) <= 0)}>{t("auto.generate_po_s")}</Button>
        </Space>
      </Space>
    </Drawer>

    <Drawer title={poDetail ? `PO #${poDetail.po_no} – ${poDetail.supplier_name || ''}` : 'PO Details'} open={poDetailVisible} onClose={() => {
      setPoDetailVisible(false);
      setPoDetail(null);
      setPoReceiveQty({});
    }} size="large">
      <Space orientation="vertical" style={{
        width: '100%'
      }} size="middle">
        {poDetail && <>
          <Space>
            <Tag>{t("auto.supplier_1")}{poDetail.supplier_name || 'Unknown'}</Tag>
            <Tag>{t("auto.status_1")}{poDetail.status}</Tag>
          </Space>
          <Table rowKey="id" dataSource={poDetail.items || []} columns={[{
            title: t("auto.material"),
            dataIndex: 'material_name',
            key: 'material_name'
          }, {
            title: t("auto.ordered"),
            dataIndex: 'ordered_qty',
            key: 'ordered_qty'
          }, {
            title: t("auto.received"),
            dataIndex: 'received_qty',
            key: 'received_qty'
          }, {
            title: t("auto.receive_qty"),
            key: 'recv',
            render: (_, it) => <InputNumber min={0} max={Number(it.ordered_qty || 0)} value={poReceiveQty[it.id] ?? 0} onChange={v => setReceiveQty(it.id, v, it.ordered_qty, it.received_qty || 0)} />
          }]} pagination={false} />
          <Space>
            <Button onClick={() => sendPO(poDetail.id)}>{t("auto.send_to_supplier")}</Button>
            <Button onClick={handleDownloadPOPDF}>{t("auto.download_pdf")}</Button>
            <Button onClick={openEmailPreview}>{t("auto.email_preview")}</Button>
            <Button type="primary" onClick={createAndPostReceipt}>{t("auto.create_post_receipt")}</Button>
          </Space>

          {/* Receipt History for this PO */}
          <div style={{
            marginTop: 16
          }}>
            <Title level={5}>{t("auto.receipt_history")}</Title>
            <Table rowKey="id" dataSource={(receipts || []).filter(r => Number(r.po_id) === Number(poDetail.id))} columns={[{
              title: t("auto.receipt_no"),
              dataIndex: 'receipt_no',
              key: 'receipt_no'
            }, {
              title: t("auto.status"),
              dataIndex: 'status',
              key: 'status',
              render: s => <Tag color={s === 'POSTED' ? 'green' : 'blue'}>{s}</Tag>
            }, {
              title: t("auto.created"),
              dataIndex: 'created_at',
              key: 'created_at',
              render: d => new Date(d).toLocaleString()
            }, {
              title: t("auto.actions"),
              key: 'actions',
              render: (_, rec) => {
                return <Space>
                  <Button onClick={() => handleDownloadReceiptPDF(rec.id)}>{t("auto.print")}</Button>
                  <Popconfirm title={t("auto.delete_this_receipt")} description={rec.status === 'POSTED' ? 'This will reverse inventory and PO quantities.' : undefined} onConfirm={() => handleDeleteReceipt(rec)} okText={t("auto.delete")} cancelText={t("auto.cancel")}>
                    <Button danger size="small">{t("auto.delete")}</Button>
                  </Popconfirm>
                </Space>;
              }
            }]} pagination={false} size="small" />
          </div>
        </>}
      </Space>
    </Drawer>

    <Modal title={editingPRId ? `Edit Purchase Request #${editingPRId}` : 'Create Purchase Request'} open={prCreateVisible} onOk={async () => {
      try {
        const items = prCreateItems.filter(it => Number(it.requested_qty) > 0 && it.material_id);
        if (items.length === 0) {
          message.warning('Add at least one item with qty > 0');
          return;
        }
        if (editingPRId) {
          const data = await purchaseAPI.updateRequest(editingPRId, {
            department: prCreateDept,
            notes: prCreateNotes,
            items
          });
          if (!data) throw new Error('No response');
          message.success('Purchase request updated');
        } else {
          const resp = await purchaseAPI.createRequest({
            department: prCreateDept,
            notes: prCreateNotes,
            items
          });
          const data = resp?.data ?? resp;
          if (!data) throw new Error('No response');
          message.success('Purchase request created');
        }
        setPrCreateVisible(false);
        setEditingPRId(null);
        setPrCreateDept('');
        setPrCreateNotes('');
        setPrCreateItems([{
          material_id: null,
          requested_qty: 0,
          unit: '',
          supplier_id: null,
          remarks: ''
        }]);
        fetchPRs();
      } catch (e) {
        console.error(e);
        message.error(e?.response?.data?.error || (editingPRId ? 'Failed to update purchase request' : 'Failed to create purchase request'));
      }
    }} onCancel={() => {
      setPrCreateVisible(false);
      setEditingPRId(null);
    }}>
      <Space orientation="vertical" style={{
        width: '100%'
      }}>
        <Input placeholder={t("auto.department")} value={prCreateDept} onChange={e => setPrCreateDept(e.target.value)} />
        <Input placeholder={t("auto.notes")} value={prCreateNotes} onChange={e => setPrCreateNotes(e.target.value)} />
        {prCreateItems.map((it, idx) => {
          return <Space key={idx} wrap>
            <Select placeholder={t("auto.material")} value={it.material_id} showSearch style={{
              minWidth: 220
            }} onChange={v => {
              const selected = materials.find(m => Number(m.id) === Number(v));
              const arr = [...prCreateItems];
              arr[idx] = {
                ...arr[idx],
                material_id: v,
                unit: selected?.consumption_unit || arr[idx].unit
              };
              setPrCreateItems(arr);
            }} filterOption={(input, option) => String(option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {materials.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.consumption_unit})</Option>)}
            </Select>
            <Select placeholder={t("auto.supplier_optional")} value={it.supplier_id} showSearch allowClear style={{
              minWidth: 220
            }} onChange={v => {
              const arr = [...prCreateItems];
              arr[idx] = {
                ...arr[idx],
                supplier_id: v || null
              };
              setPrCreateItems(arr);
            }} filterOption={(input, option) => String(option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {suppliers.map(s => <Option key={s.id} value={s.id}>{s.name}</Option>)}
            </Select>
            <InputNumber placeholder={t("auto.requested_qty")} value={it.requested_qty} min={0} onChange={v => {
              const arr = [...prCreateItems];
              arr[idx] = {
                ...arr[idx],
                requested_qty: Number(v || 0)
              };
              setPrCreateItems(arr);
            }} />
            <Input placeholder={t("auto.unit")} value={it.unit} disabled />
            <Input placeholder={t("auto.remarks")} value={it.remarks} onChange={e => {
              const arr = [...prCreateItems];
              arr[idx] = {
                ...arr[idx],
                remarks: e.target.value
              };
              setPrCreateItems(arr);
            }} />
            <Button danger onClick={() => {
              const arr = prCreateItems.filter((_, i) => i !== idx);
              setPrCreateItems(arr.length ? arr : [{
                material_id: null,
                requested_qty: 0,
                unit: '',
                supplier_id: null,
                remarks: ''
              }]);
            }}>{t("auto.remove")}</Button>
          </Space>;
        })}
        <Button onClick={() => setPrCreateItems([...prCreateItems, {
          material_id: null,
          requested_qty: 0,
          unit: '',
          supplier_id: null,
          remarks: ''
        }])}>{t("auto.add_item")}</Button>
      </Space>
    </Modal>

    <Modal title={editingPOId ? `Edit Purchase Order #${editingPOId}` : 'Create Purchase Order'} open={poCreateVisible} onOk={async () => {
      try {
        const items = poItems.filter(it => Number(it.ordered_qty) > 0 && it.material_id);
        if (items.length === 0) {
          message.warning('Add at least one item');
          return;
        }
        const payload = {
          supplier_id: poSupplierId,
          notes: poNotes,
          items
        };
        if (editingPOId) {
          const resp = await purchaseAPI.updateOrder(editingPOId, payload);
          const data = resp?.data ?? resp;
          if (!data) throw new Error('No response');
          message.success('Purchase order updated');
        } else {
          const resp = await purchaseAPI.createOrder(payload);
          const data = resp?.data ?? resp;
          if (!data) throw new Error('No response');
          message.success('Purchase order created');
        }
        setPoCreateVisible(false);
        setEditingPOId(null);
        setPoSupplierId(null);
        setPoNotes('');
        setPoItems([{
          material_id: null,
          ordered_qty: 0,
          unit: '',
          price: 0
        }]);
        fetchPOs();
      } catch (e) {
        console.error(e);
        message.error(e?.response?.data?.error || (editingPOId ? 'Failed to update purchase order' : 'Failed to create purchase order'));
      }
    }} onCancel={() => {
      setPoCreateVisible(false);
      setEditingPOId(null);
    }}>
      <Space orientation="vertical" style={{
        width: '100%'
      }}>
        <InputNumber placeholder={t("auto.supplier_id")} value={poSupplierId} onChange={v => setPoSupplierId(Number(v || 0))} />
        <Input placeholder={t("auto.notes")} value={poNotes} onChange={e => setPoNotes(e.target.value)} />
        {poItems.map((it, idx) => {
          return <Space key={idx} wrap>
            <Select placeholder={t("auto.material")} value={it.material_id} showSearch style={{
              minWidth: 220
            }} onChange={v => {
              const selected = materials.find(m => Number(m.id) === Number(v));
              const arr = [...poItems];
              arr[idx] = {
                ...arr[idx],
                material_id: v,
                unit: selected?.consumption_unit || arr[idx].unit
              };
              setPoItems(arr);
            }} filterOption={(input, option) => String(option?.children || '').toLowerCase().includes(input.toLowerCase())}>
              {materials.map(m => <Option key={m.id} value={m.id}>{m.name} ({m.consumption_unit})</Option>)}
            </Select>
            <InputNumber placeholder={t("auto.ordered_qty")} value={it.ordered_qty} min={0} onChange={v => {
              const arr = [...poItems];
              arr[idx] = {
                ...arr[idx],
                ordered_qty: Number(v || 0)
              };
              setPoItems(arr);
            }} />
            <Input placeholder={t("auto.unit")} value={it.unit} disabled />
            <InputNumber placeholder={t("auto.price")} value={it.price} min={0} onChange={v => {
              const arr = [...poItems];
              arr[idx] = {
                ...arr[idx],
                price: Number(v || 0)
              };
              setPoItems(arr);
            }} />
            <Button danger onClick={() => {
              const arr = poItems.filter((_, i) => i !== idx);
              setPoItems(arr.length ? arr : [{
                material_id: null,
                ordered_qty: 0,
                unit: '',
                price: 0
              }]);
            }}>{t("auto.remove")}</Button>
          </Space>;
        })}
        <Button onClick={() => setPoItems([...poItems, {
          material_id: null,
          ordered_qty: 0,
          unit: '',
          price: 0
        }])}>{t("auto.add_item")}</Button>
      </Space>
    </Modal>

    <Modal title={t("auto.email_purchase_order")} open={emailModalVisible} onCancel={closeEmailModal} onOk={handleSendEmail} okText={t("auto.send")} width={800}>
      <Space orientation="vertical" style={{
        width: '100%'
      }}>
        <Select value={selectedTemplateId} onChange={id => {
          setSelectedTemplateId(id);
          const tpl = emailTemplates.find(t => t.id === id);
          if (tpl) {
            const applied = applyTemplate(tpl);
            setEmailSubject(applied.subject);
            setEmailBody(applied.html);
            if (useRichText && rteRef.current) {
              rteRef.current.innerHTML = applied.html;
            }
          }
        }} options={(emailTemplates || []).map(t => ({
          label: t.name,
          value: t.id
        }))} placeholder={t("auto.select_email_template")} style={{
          width: 320
        }} />
        <Input value={emailTo} onChange={e => setEmailTo(e.target.value)} placeholder={t("auto.to_override_supplier_email")} />
        <Space>
          <Input value={emailCc} onChange={e => setEmailCc(e.target.value)} placeholder={t("auto.cc_comma_separated")} />
          <Input value={emailBcc} onChange={e => setEmailBcc(e.target.value)} placeholder={t("auto.bcc_comma_separated")} />
        </Space>
        <Input value={emailSubject} onChange={e => setEmailSubject(e.target.value)} placeholder={t("auto.email_subject")} />
        <Checkbox checked={useRichText} onChange={e => setUseRichText(e.target.checked)}>{t("auto.use_rich_text_editor")}</Checkbox>
        {useRichText ? <div>
          <Space style={{
            marginBottom: 8
          }}>
            <Button onClick={() => document.execCommand('bold')}>{t("auto.bold")}</Button>
            <Button onClick={() => document.execCommand('italic')}>{t("auto.italic")}</Button>
            <Button onClick={() => document.execCommand('underline')}>{t("auto.underline")}</Button>
            <Button onClick={() => document.execCommand('insertUnorderedList')}>{t("auto.list")}</Button>
            <Button onClick={() => {
              const url = prompt('Enter link URL');
              if (url) document.execCommand('createLink', false, url);
            }}>{t("auto.link")}</Button>
          </Space>
          <div ref={rteRef} contentEditable dangerouslySetInnerHTML={{
            __html: emailBody
          }} style={{
            border: '1px solid #ddd',
            borderRadius: 4,
            minHeight: 160,
            padding: 8
          }} />
        </div> : <Input.TextArea value={emailBody} onChange={e => setEmailBody(e.target.value)} placeholder={t("auto.email_body_html_allowed")} rows={6} />}
        {pdfPreviewUrl && <iframe title={t("auto.po_pdf_preview")} src={pdfPreviewUrl} style={{
          width: '100%',
          height: 400,
          border: '1px solid #ddd'
        }} />}
      </Space>
    </Modal>
  </div>;
}
export default Purchasing;

/*
// Create PR modal state
const [prCreateVisible, setPrCreateVisible] = useState(false);
const [prCreateDept, setPrCreateDept] = useState('');
const [prCreateNotes, setPrCreateNotes] = useState('');
const [prCreateItems, setPrCreateItems] = useState([{ material_id: null, requested_qty: 0, unit: '', remarks: '' }]);
// Create PO modal state
const [poCreateVisible, setPoCreateVisible] = useState(false);
const [poSupplierId, setPoSupplierId] = useState(null);
const [poNotes, setPoNotes] = useState('');
const [poItems, setPoItems] = useState([{ material_id: null, ordered_qty: 0, unit: '', price: 0 }]);

<Modal
  title={t("auto.create_purchase_request")}
  open={prCreateVisible}
  onOk={async () => {
    try {
      const items = prCreateItems.filter(it => Number(it.requested_qty) > 0 && it.material_id);
      if (items.length === 0) {
        message.warning('Add at least one item with qty > 0');
        return;
      }
      const resp = await purchaseAPI.createRequest({ department: prCreateDept, notes: prCreateNotes, items });
      const data = resp?.data ?? resp; // handle both wrapped/unwrapped
      if (!data) throw new Error('No response');
      message.success('Purchase request created');
      setPrCreateVisible(false);
      setPrCreateDept(''); setPrCreateNotes(''); setPrCreateItems([{ material_id: null, requested_qty: 0, unit: '', remarks: '' }]);
      fetchPRs();
    } catch (e) {
      console.error(e);
      message.error(e?.response?.data?.error || 'Failed to create purchase request');
    }
  }}
  onCancel={() => setPrCreateVisible(false)}
>
  <Space orientation="vertical" style={{ width: '100%' }}>
    <Input placeholder={t("auto.department")} value={prCreateDept} onChange={e => setPrCreateDept(e.target.value)} />
    <Input placeholder={t("auto.notes")} value={prCreateNotes} onChange={e => setPrCreateNotes(e.target.value)} />
    {prCreateItems.map((it, idx) => (
      <Space key={idx} wrap>
        <InputNumber placeholder={t("auto.material_id")} value={it.material_id} onChange={v => {
          const arr = [...prCreateItems]; arr[idx] = { ...arr[idx], material_id: Number(v || 0) }; setPrCreateItems(arr);
        }} />
        <InputNumber placeholder={t("auto.requested_qty")} value={it.requested_qty} min={0} onChange={v => {
          const arr = [...prCreateItems]; arr[idx] = { ...arr[idx], requested_qty: Number(v || 0) }; setPrCreateItems(arr);
        }} />
        <Input placeholder={t("auto.unit")} value={it.unit} onChange={e => {
          const arr = [...prCreateItems]; arr[idx] = { ...arr[idx], unit: e.target.value }; setPrCreateItems(arr);
        }} />
        <Input placeholder={t("auto.remarks")} value={it.remarks} onChange={e => {
          const arr = [...prCreateItems]; arr[idx] = { ...arr[idx], remarks: e.target.value }; setPrCreateItems(arr);
        }} />
        <Button danger onClick={() => { const arr = prCreateItems.filter((_, i) => i !== idx); setPrCreateItems(arr.length ? arr : [{ material_id: null, requested_qty: 0, unit: '', remarks: '' }]); }}>{t("auto.remove")}</Button>
      </Space>
    ))}
    <Button onClick={() => setPrCreateItems([...prCreateItems, { material_id: null, requested_qty: 0, unit: '', remarks: '' }])}>{t("auto.add_item")}</Button>
  </Space>
>

<Modal
  title={t("auto.create_purchase_order")}
  open={poCreateVisible}
  onOk={async () => {
    try {
      const items = poItems.filter(it => Number(it.ordered_qty) > 0 && it.material_id);
      if (items.length === 0) { message.warning('Add at least one item'); return; }
      const payload = { supplier_id: poSupplierId, notes: poNotes, items };
      const resp = await purchaseAPI.createOrder(payload);
      const data = resp?.data ?? resp; if (!data) throw new Error('No response');
      message.success('Purchase order created');
      setPoCreateVisible(false);
      setPoSupplierId(null); setPoNotes(''); setPoItems([{ material_id: null, ordered_qty: 0, unit: '', price: 0 }]);
      fetchPOs();
    } catch (e) {
      console.error(e);
      message.error(e?.response?.data?.error || 'Failed to create purchase order');
    }
  }}
  onCancel={() => setPoCreateVisible(false)}
>
  <Space orientation="vertical" style={{ width: '100%' }}>
    <InputNumber placeholder={t("auto.supplier_id")} value={poSupplierId} onChange={v => setPoSupplierId(Number(v || 0))} />
    <Input placeholder={t("auto.notes")} value={poNotes} onChange={e => setPoNotes(e.target.value)} />
    {poItems.map((it, idx) => (
      <Space key={idx} wrap>
        <InputNumber placeholder={t("auto.material_id")} value={it.material_id} onChange={v => {
          const arr = [...poItems]; arr[idx] = { ...arr[idx], material_id: Number(v || 0) }; setPoItems(arr);
        }} />
        <InputNumber placeholder={t("auto.ordered_qty")} value={it.ordered_qty} min={0} onChange={v => {
          const arr = [...poItems]; arr[idx] = { ...arr[idx], ordered_qty: Number(v || 0) }; setPoItems(arr);
        }} />
        <Input placeholder={t("auto.unit")} value={it.unit} onChange={e => {
          const arr = [...poItems]; arr[idx] = { ...arr[idx], unit: e.target.value }; setPoItems(arr);
        }} />
        <InputNumber placeholder={t("auto.price")} value={it.price} min={0} onChange={v => {
          const arr = [...poItems]; arr[idx] = { ...arr[idx], price: Number(v || 0) }; setPoItems(arr);
        }} />
        <Button danger onClick={() => { const arr = poItems.filter((_, i) => i !== idx); setPoItems(arr.length ? arr : [{ material_id: null, ordered_qty: 0, unit: '', price: 0 }]); }}>{t("auto.remove")}</Button>
      </Space>
    ))}
    <Button onClick={() => setPoItems([...poItems, { material_id: null, ordered_qty: 0, unit: '', price: 0 }])}>{t("auto.add_item")}</Button>
  </Space>
</Modal>
*/