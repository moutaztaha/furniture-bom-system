import { useLocalization } from "../context/LocalizationContext";
import React, { useEffect, useState, useMemo } from 'react';
import { Card, Table, Button, Space, Typography, Skeleton } from 'antd';
import api from '../services/api';
import toastError from '../utils/toastError';
import useSavedView from '../hooks/useSavedView';
const {
  Title
} = Typography;
export default function MRPRecommendations() {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const {
    view,
    save
  } = useSavedView('mrp_view');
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
      toastError(e, 'Failed to load recommendations');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (view?.selected) setSelectedRowKeys(view.selected);
  }, [view]);
  useEffect(() => {
    save({
      selected: selectedRowKeys
    });
  }, [selectedRowKeys, save]);
  const columns = useMemo(() => [{
    title: t("auto.material"),
    dataIndex: 'material_name',
    key: 'material_name'
  }, {
    title: t("auto.qty"),
    dataIndex: 'qty',
    key: 'qty'
  }, {
    title: t("auto.unit"),
    dataIndex: 'unit',
    key: 'unit'
  }, {
    title: t("auto.due_date"),
    dataIndex: 'due_date',
    key: 'due_date'
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status'
  }], []);
  const rowSelection = {
    selectedRowKeys,
    onChange: setSelectedRowKeys
  };
  const onConfirm = async () => {
    if (!selectedRowKeys.length) return;
    try {
      const ids = selectedRowKeys.join(',');
      const res = await api.post('/mrp/confirm', {
        recommendation_ids: ids
      });
      await load();
      setSelectedRowKeys([]);
    } catch (e) {
      toastError(e, 'Confirm failed');
    }
  };
  return <Card>
      <Space orientation="vertical" style={{
      width: '100%'
    }}>
        <Title level={4}>{t("auto.recommendations")}</Title>
        {loading ? <Skeleton active /> : <>
            <Space>
              <Button type="primary" onClick={onConfirm}>{t("auto.confirm")}</Button>
              <Button onClick={load}>{t("auto.reload")}</Button>
            </Space>
            <Table rowKey="id" columns={columns} dataSource={rows} pagination={{
          pageSize: 10
        }} scroll={{
          y: 360
        }} rowSelection={rowSelection} />
          </>}
      </Space>
    </Card>;
}