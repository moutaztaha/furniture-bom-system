import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Card, Form, Input, Button, Table, Select, Space, message, Skeleton, Tag, Modal, Descriptions } from 'antd';
import { PlusOutlined, DeleteOutlined, CheckOutlined, CloseOutlined, HistoryOutlined } from '@ant-design/icons';
import api from '../services/api';
import toastError from '../utils/toastError';
import useSavedView from '../hooks/useSavedView';
import { useAuth } from '../context/AuthContext';
const {
  Option
} = Select;
const {
  TextArea
} = Input;
export default function ECOEditor() {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [boms, setBoms] = useState([]);
  const [selectedBom, setSelectedBom] = useState(null);
  const [ecoItems, setEcoItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState(null);
  const {
    hasPermission
  } = useAuth();
  const {
    view,
    save
  } = useSavedView('eco_view');
  useEffect(() => {
    loadBoms();
    if (view?.selectedBomId) {
      handleBomSelect(view.selectedBomId);
    }
  }, []);
  const loadBoms = async () => {
    try {
      const res = await api.get('/boms');
      const data = res?.data;
      const list = Array.isArray(data) ? data : data && Array.isArray(data.data) ? data.data : [];
      setBoms(list);
    } catch (e) {
      toastError(e, 'Failed to load BOMs');
    }
  };
  const handleBomSelect = async bomId => {
    setSelectedBom(bomId);
    save({
      selectedBomId: bomId
    });
    setLoading(true);
    try {
      const [currentRes, historyRes] = await Promise.all([api.get(`/boms/${bomId}/items`), api.get(`/boms/${bomId}/eco/history`)]);
      setEcoItems(currentRes.data?.map(item => ({
        ...item,
        key: item.id
      })) || []);
      setHistory(historyRes.data || []);
    } catch (e) {
      toastError(e, 'Failed to load BOM data');
    } finally {
      setLoading(false);
    }
  };
  const addEcoItem = () => {
    const newItem = {
      key: Date.now(),
      material_name: '',
      qty: 0,
      unit: 'pcs',
      ref_des: '',
      action: 'add',
      isNew: true
    };
    setEcoItems([...ecoItems, newItem]);
  };
  const updateEcoItem = (key, field, value) => {
    setEcoItems(items => items.map(item => item.key === key ? {
      ...item,
      [field]: value,
      isDirty: true
    } : item));
  };
  const removeEcoItem = key => {
    setEcoItems(items => items.filter(item => item.key !== key));
  };
  const proposeEco = async () => {
    try {
      const values = await form.validateFields();
      const changes = ecoItems.filter(item => item.isDirty || item.isNew);
      if (!changes.length) {
        message.warning('No changes to propose');
        return;
      }
      const payload = {
        bom_id: selectedBom,
        description: values.description,
        reason: values.reason,
        changes: changes.map(item => ({
          material_name: item.material_name,
          qty: item.qty,
          unit: item.unit,
          ref_des: item.ref_des,
          action: item.action
        }))
      };
      await api.post(`/boms/${selectedBom}/eco/propose`, payload);
      message.success('ECO proposed successfully');
      await handleBomSelect(selectedBom);
      form.resetFields();
    } catch (e) {
      toastError(e, 'Failed to propose ECO');
    }
  };
  const compareVersions = async () => {
    setComparing(true);
    try {
      const res = await api.get(`/boms/${selectedBom}/eco/compare`);
      setComparison(res.data);
      setShowHistory(true);
    } catch (e) {
      toastError(e, 'Failed to compare versions');
    } finally {
      setComparing(false);
    }
  };
  const approveEco = async ecoId => {
    try {
      await api.post(`/boms/${selectedBom}/eco/${ecoId}/approve`);
      message.success('ECO approved successfully');
      await handleBomSelect(selectedBom);
    } catch (e) {
      toastError(e, 'Failed to approve ECO');
    }
  };
  const rejectEco = async ecoId => {
    try {
      await api.post(`/boms/${selectedBom}/eco/${ecoId}/reject`);
      message.success('ECO rejected');
      await handleBomSelect(selectedBom);
    } catch (e) {
      toastError(e, 'Failed to reject ECO');
    }
  };
  const exportCsv = () => {
    const headers = ['Material', 'Quantity', 'Unit', 'RefDes', 'Action'];
    const rows = ecoItems.map(item => [item.material_name, item.qty, item.unit, item.ref_des, item.action]);
    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], {
      type: 'text/csv'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eco_${selectedBom}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const columns = [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material_name',
    render: (text, record) => {
      return <Input value={text} onChange={e => updateEcoItem(record.key, 'material_name', e.target.value)} placeholder={t("auto.material_name")} />;
    }
  }, {
    title: t("auto.qty"),
    dataIndex: 'qty',
    key: 'qty',
    render: (text, record) => <Input type="number" value={text} onChange={e => updateEcoItem(record.key, 'qty', Number(e.target.value))} style={{
      width: 80
    }} />
  }, {
    title: t("auto.unit"),
    dataIndex: 'unit',
    key: 'unit',
    render: (text, record) => {
      return <Select value={text} onChange={val => updateEcoItem(record.key, 'unit', val)} style={{
        width: 80
      }}>
          <Option value="pcs">{t("auto.pcs")}</Option>
          <Option value="kg">{t("auto.kg")}</Option>
          <Option value="m">{t("auto.m")}</Option>
          <Option value="l">{t("auto.l")}</Option>
        </Select>;
    }
  }, {
    title: t("auto.refdes"),
    dataIndex: 'ref_des',
    key: 'ref_des',
    render: (text, record) => {
      return <Input value={text} onChange={e => updateEcoItem(record.key, 'ref_des', e.target.value)} placeholder={t("auto.reference_designator")} />;
    }
  }, {
    title: t("auto.action"),
    dataIndex: 'action',
    key: 'action',
    render: (text, record) => {
      return <Select value={text} onChange={val => updateEcoItem(record.key, 'action', val)} style={{
        width: 100
      }}>
          <Option value="add">{t("auto.add")}</Option>
          <Option value="change">{t("auto.change")}</Option>
          <Option value="remove">{t("auto.remove")}</Option>
        </Select>;
    }
  }, {
    title: t("auto.operation"),
    key: 'operation',
    render: (_, record) => <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeEcoItem(record.key)} />
  }];
  const historyColumns = [{
    title: t("auto.version"),
    dataIndex: 'version',
    key: 'version',
    render: version => {
      return <Tag color="blue">{t("auto.v")}{version}</Tag>;
    }
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t("auto.reason"),
    dataIndex: 'reason',
    key: 'reason'
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: status => {
      const colors = {
        proposed: 'orange',
        approved: 'green',
        rejected: 'red'
      };
      return <Tag color={colors[status]}>{status}</Tag>;
    }
  }, {
    title: t("auto.created"),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => date ? new Date(date).toLocaleDateString() : ''
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
          {hasPermission('eco', 'approve') && record.status === 'proposed' && <>
              <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => approveEco(record.id)}>{t("auto.approve")}</Button>
              <Button size="small" danger icon={<CloseOutlined />} onClick={() => rejectEco(record.id)}>{t("auto.reject")}</Button>
            </>}
        </Space>;
    }
  }];
  if (loading) {
    return <Card><Skeleton active /></Card>;
  }
  return <div style={{
    padding: 16
  }}>
      <Card title={t("auto.eco_editor")} style={{
      marginBottom: 16
    }}>
        <Form form={form} layout="vertical">
          <Form.Item label={t("auto.select_bom")} rules={[{
          required: true,
          message: t("auto.please_select_a_bom")
        }]}>
            <Select placeholder={t("auto.select_bom")} value={selectedBom} onChange={handleBomSelect} style={{
            width: 300
          }}>
              {boms.map(bom => <Option key={bom.id} value={bom.id}>
                  {bom.name} ({bom.revision})
                </Option>)}
            </Select>
          </Form.Item>

          {selectedBom && <>
              <Form.Item name="description" label={t("auto.eco_description")} rules={[{
            required: true,
            message: t("auto.please_enter_description")
          }]}>
                <TextArea rows={2} placeholder={t("auto.describe_the_change")} />
              </Form.Item>

              <Form.Item name="reason" label={t("auto.reason_for_change")} rules={[{
            required: true,
            message: t("auto.please_enter_reason")
          }]}>
                <TextArea rows={2} placeholder={t("auto.why_is_this_change_needed")} />
              </Form.Item>

              <Space style={{
            marginBottom: 16
          }}>
                <Button type="primary" onClick={proposeEco} disabled={!hasPermission('eco', 'update')}>{t("auto.propose_eco")}</Button>
                <Button icon={<HistoryOutlined />} onClick={compareVersions} loading={comparing}>{t("auto.compare_versions")}</Button>
                <Button onClick={exportCsv}>{t("auto.export_csv")}</Button>
                <Button onClick={() => setShowHistory(true)}>{t("auto.view_history")}</Button>
              </Space>

              <Table columns={columns} dataSource={ecoItems} rowKey="key" pagination={false} scroll={{
            y: 360
          }} title={() => {
            return <Space>
                    <span>{t("auto.eco_items")}</span>
                    <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={addEcoItem}>{t("auto.add_item")}</Button>
                  </Space>;
          }} />
            </>}
        </Form>
      </Card>

      <Modal title={t("auto.eco_history")} open={showHistory} onCancel={() => setShowHistory(false)} footer={null} width={800}>
        {comparison && <Card title={t("auto.version_comparison")} style={{
        marginBottom: 16
      }}>
            <Descriptions bordered column={2}>
              <Descriptions.Item label={t("auto.current_version")}>{t("auto.v")}{comparison.current_version}
              </Descriptions.Item>
              <Descriptions.Item label={t("auto.proposed_version")}>{t("auto.v")}{comparison.proposed_version}
              </Descriptions.Item>
              <Descriptions.Item label={t("auto.changes")}>
                {comparison.changes_count}
              </Descriptions.Item>
              <Descriptions.Item label={t("auto.impact_1")}>
                {comparison.impact_level}
              </Descriptions.Item>
            </Descriptions>
          </Card>}
        
        <Table columns={historyColumns} dataSource={history} rowKey="id" pagination={{
        pageSize: 10
      }} />
      </Modal>
    </div>;
}