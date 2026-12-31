import { useLocalization } from "../context/LocalizationContext";
import React, { useEffect, useState, useMemo } from 'react';
import { Card, Table, Space, Typography, Button } from 'antd';
import api from '../services/api';
import toastError from '../utils/toastError';
import useSavedView from '../hooks/useSavedView';
const {
  Title
} = Typography;
export default function ProcurementPlan() {
  const {
    t
  } = useLocalization();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const {
    view,
    save
  } = useSavedView('proc_plan_view');
  const load = async () => {
    try {
      setLoading(true);
      const res = await api.get('/mrp/recommendations', {
        params: {
          status: 'DRAFT',
          limit: 500
        }
      });
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (e) {
      toastError(e, 'Failed to build plan');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const grouped = useMemo(() => {
    const map = new Map();
    for (const r of rows) {
      const key = `${r.material_name}|${(r.due_date || '').slice(0, 10)}`;
      const cur = map.get(key) || {
        material_name: r.material_name,
        due_date: r.due_date ? r.due_date.slice(0, 10) : '',
        qty: 0,
        unit: r.unit
      };
      cur.qty += Number(r.qty || 0);
      map.set(key, cur);
    }
    return Array.from(map.values());
  }, [rows]);
  const columns = [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material_name'
  }, {
    title: t("auto.due_date"),
    dataIndex: 'due_date',
    key: 'due_date'
  }, {
    title: t("auto.total_qty"),
    dataIndex: 'qty',
    key: 'qty'
  }, {
    title: t("auto.unit"),
    dataIndex: 'unit',
    key: 'unit'
  }];
  const exportCsv = () => {
    const header = ['Material', 'Due Date', 'Total Qty', 'Unit'];
    const lines = [header.join(',')].concat(grouped.map(g => [g.material_name, g.due_date, g.qty, g.unit].join(',')));
    const blob = new Blob([lines.join('\n')], {
      type: 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'procurement_plan.csv';
    a.click();
    URL.revokeObjectURL(url);
  };
  return <Card style={{
    marginTop: 16
  }}>
      <Space orientation="vertical" style={{
      width: '100%'
    }}>
        <Space style={{
        justifyContent: 'space-between',
        width: '100%'
      }}>
          <Title level={4}>{t("auto.procurement_plan")}</Title>
          <Space>
            <Button onClick={exportCsv}>{t("auto.export_csv")}</Button>
            <Button onClick={load}>{t("auto.reload")}</Button>
          </Space>
        </Space>
        <Table rowKey={r => `${r.material_name}-${r.due_date}`} columns={columns} dataSource={grouped} loading={loading} pagination={{
        pageSize: 10
      }} scroll={{
        y: 360
      }} />
      </Space>
    </Card>;
}