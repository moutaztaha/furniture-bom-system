import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, message, Row, Col, Statistic, Tabs, DatePicker, Progress, Descriptions } from 'antd';
import { PlusOutlined, ReloadOutlined, DollarOutlined, ArrowUpOutlined, ArrowDownOutlined, WarningOutlined } from '@ant-design/icons';
import api from '../services/api';
import dayjs from 'dayjs';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const {
  TextArea
} = Input;
const {
  RangePicker
} = DatePicker;
const ENTITY_TYPES = ['order', 'bom', 'cabinet', 'project'];
const COST_CATEGORIES = ['material', 'labor', 'overhead', 'hardware', 'shipping', 'other'];
const CostVarianceTracker = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [estimateModalVisible, setEstimateModalVisible] = useState(false);
  const [actualModalVisible, setActualModalVisible] = useState(false);
  const [varianceReport, setVarianceReport] = useState(null);
  const [varianceSummary, setVarianceSummary] = useState(null);
  const [selectedEntity, setSelectedEntity] = useState({
    type: 'order',
    id: ''
  });
  const [form] = Form.useForm();

  // Fetch variance report for an entity
  const fetchVarianceReport = async (entityType, entityId) => {
    if (!entityType || !entityId) return;
    try {
      setLoading(true);
      const response = await api.get(`/cost-variance/report/${entityType}/${entityId}`);
      setVarianceReport(response.data);
    } catch (error) {
      console.error('Error fetching variance report:', error);
      message.error('Failed to load variance report');
    } finally {
      setLoading(false);
    }
  };

  // Fetch variance summary
  const fetchVarianceSummary = async (entityType, dateFrom, dateTo) => {
    try {
      setLoading(true);
      let url = `/cost-variance/summary/${entityType}`;
      const params = new URLSearchParams();
      if (dateFrom) params.append('dateFrom', dateFrom);
      if (dateTo) params.append('dateTo', dateTo);
      if (params.toString()) url += `?${params.toString()}`;
      const response = await api.get(url);
      setVarianceSummary(response.data);
    } catch (error) {
      console.error('Error fetching variance summary:', error);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchVarianceSummary('order');
  }, []);

  // Submit estimate
  const handleEstimateSubmit = async values => {
    try {
      await api.post('/cost-variance/estimate', values);
      message.success('Estimate recorded');
      setEstimateModalVisible(false);
      form.resetFields();
      if (values.entityType === selectedEntity.type && values.entityId === selectedEntity.id) {
        fetchVarianceReport(values.entityType, values.entityId);
      }
    } catch (error) {
      message.error('Failed to record estimate');
    }
  };

  // Submit actual cost
  const handleActualSubmit = async values => {
    try {
      await api.post('/cost-variance/actual', values);
      message.success('Actual cost recorded');
      setActualModalVisible(false);
      form.resetFields();
      if (values.entityType === selectedEntity.type && values.entityId === selectedEntity.id) {
        fetchVarianceReport(values.entityType, values.entityId);
      }
    } catch (error) {
      message.error('Failed to record actual cost');
    }
  };

  // Calculate variance percentage
  const getVariancePercent = (estimated, actual) => {
    if (!estimated || estimated === 0) return 0;
    return (actual - estimated) / estimated * 100;
  };

  // Stats
  const totalEstimated = varianceSummary?.totalEstimated || 0;
  const totalActual = varianceSummary?.totalActual || 0;
  const overallVariance = getVariancePercent(totalEstimated, totalActual);
  const actualCostColumns = [{
    title: t("auto.category"),
    dataIndex: 'category',
    key: 'category',
    render: cat => <Tag>{cat?.toUpperCase()}</Tag>
  }, {
    title: t("auto.amount"),
    dataIndex: 'amount',
    key: 'amount',
    render: val => `$${(val || 0).toFixed(2)}`
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t("auto.date"),
    dataIndex: 'created_at',
    key: 'date',
    render: date => date ? dayjs(date).format('YYYY-MM-DD') : '-'
  }];
  const tabItems = [{
    key: 'report',
    label: t("auto.variance_report"),
    children: <>
      <Row gutter={16} style={{
        marginBottom: 16
      }}>
        <Col span={8}>
          <Select placeholder={t("auto.entity_type")} style={{
            width: '100%'
          }} value={selectedEntity.type} onChange={type => setSelectedEntity(prev => ({
            ...prev,
            type
          }))}>
            {ENTITY_TYPES.map(t => <Option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</Option>)}
          </Select>
        </Col>
        <Col span={8}>
          <Input placeholder={t("auto.entity_id")} value={selectedEntity.id} onChange={e => setSelectedEntity(prev => ({
            ...prev,
            id: e.target.value
          }))} />
        </Col>
        <Col span={8}>
          <Button type="primary" onClick={() => fetchVarianceReport(selectedEntity.type, selectedEntity.id)} loading={loading}>{t("auto.load_report")}</Button>
        </Col>
      </Row>

      {varianceReport && <>
        <Descriptions bordered size="small" column={2} style={{
          marginBottom: 16
        }}>
          <Descriptions.Item label={t("auto.estimated_cost")}>
            <Text strong>${(varianceReport.estimatedCost || 0).toFixed(2)}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("auto.actual_cost")}>
            <Text strong>${(varianceReport.actualCost || 0).toFixed(2)}</Text>
          </Descriptions.Item>
          <Descriptions.Item label={t("auto.variance")} span={2}>
            <Space>
              <Text strong style={{
                color: varianceReport.variance > 0 ? '#ff4d4f' : '#52c41a'
              }}>
                ${Math.abs(varianceReport.variance || 0).toFixed(2)}
                {varianceReport.variance > 0 ? ' Over' : ' Under'}
              </Text>
              <Tag color={varianceReport.variance > 0 ? 'red' : 'green'}>
                {varianceReport.variancePercent?.toFixed(1)}%
              </Tag>
            </Space>
          </Descriptions.Item>
        </Descriptions>

        <Card title={t("auto.cost_breakdown_by_category")} size="small">
          <Table columns={actualCostColumns} dataSource={varianceReport.breakdown || []} rowKey={record => `${record.category}-${record.amount}`} size="small" pagination={false} />
        </Card>
      </>}
    </>
  }, {
    key: 'summary',
    label: t("auto.summary_dashboard"),
    children: <>
      <Row gutter={16} style={{
        marginBottom: 16
      }}>
        <Col span={12}>
          <Select placeholder={t("auto.entity_type")} style={{
            width: '100%'
          }} defaultValue="order" onChange={type => fetchVarianceSummary(type)}>
            {ENTITY_TYPES.map(t => <Option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</Option>)}
          </Select>
        </Col>
        <Col span={12}>
          <RangePicker style={{
            width: '100%'
          }} onChange={dates => {
            if (dates) {
              fetchVarianceSummary('order', dates[0].toISOString(), dates[1].toISOString());
            }
          }} />
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col span={8}>
          <Card>
            <Statistic title={t("auto.total_estimated")} value={totalEstimated} precision={2} prefix="$" />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic title={t("auto.total_actual")} value={totalActual} precision={2} prefix="$" />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic title={t("auto.overall_variance")} value={Math.abs(overallVariance)} precision={1} prefix={overallVariance > 0 ? <ArrowUpOutlined /> : <ArrowDownOutlined />} suffix="%" styles={{
              content: {
                color: overallVariance > 0 ? '#ff4d4f' : '#52c41a'
              }
            }} />
          </Card>
        </Col>
      </Row>
    </>
  }];
  return <div style={{
    padding: '24px'
  }}>
    <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
      <Col span={8}>
        <Card>
          <Statistic title={t("auto.total_estimated")} value={totalEstimated} precision={2} prefix={<DollarOutlined />} />
        </Card>
      </Col>
      <Col span={8}>
        <Card>
          <Statistic title={t("auto.total_actual")} value={totalActual} precision={2} prefix={<DollarOutlined />} />
        </Card>
      </Col>
      <Col span={8}>
        <Card>
          <Statistic title={t("auto.variance")} value={Math.abs(overallVariance)} precision={1} prefix={overallVariance > 5 ? <WarningOutlined /> : null} suffix="%" styles={{
            content: {
              color: overallVariance > 5 ? '#ff4d4f' : overallVariance < -5 ? '#52c41a' : '#1890ff'
            }
          }} />
        </Card>
      </Col>
    </Row>

    <Card title={<Space><DollarOutlined /><span>{t("auto.cost_variance_tracker")}</span></Space>} extra={<Space>
      <Button onClick={() => setEstimateModalVisible(true)}>{t("auto.record_estimate")}</Button>
      <Button type="primary" onClick={() => setActualModalVisible(true)}>{t("auto.record_actual_cost")}</Button>
    </Space>}>
      <Tabs items={tabItems} />
    </Card>

    {/* Estimate Modal */}
    <Modal title={t("auto.record_cost_estimate")} open={estimateModalVisible} onCancel={() => {
      setEstimateModalVisible(false);
      form.resetFields();
    }} footer={null}>
      <Form form={form} layout="vertical" onFinish={handleEstimateSubmit}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="entityType" label={t("auto.entity_type")} rules={[{
              required: true
            }]}>
              <Select placeholder={t("auto.select_type")}>
                {ENTITY_TYPES.map(t => <Option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="entityId" label={t("auto.entity_id")} rules={[{
              required: true
            }]}>
              <Input placeholder={t("auto.e_g_123")} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="estimatedCost" label={t("auto.estimated_cost_1")} rules={[{
          required: true
        }]}>
          <InputNumber min={0} step={0.01} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => setEstimateModalVisible(false)}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">{t("auto.save_estimate")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* Actual Cost Modal */}
    <Modal title={t("auto.record_actual_cost")} open={actualModalVisible} onCancel={() => {
      setActualModalVisible(false);
      form.resetFields();
    }} footer={null}>
      <Form form={form} layout="vertical" onFinish={handleActualSubmit}>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="entityType" label={t("auto.entity_type")} rules={[{
              required: true
            }]}>
              <Select placeholder={t("auto.select_type")}>
                {ENTITY_TYPES.map(t => <Option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</Option>)}
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="entityId" label={t("auto.entity_id")} rules={[{
              required: true
            }]}>
              <Input placeholder={t("auto.e_g_123")} />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="actualCost" label={t("auto.actual_cost_1")} rules={[{
              required: true
            }]}>
              <InputNumber min={0} step={0.01} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="category" label={t("auto.category")} rules={[{
              required: true
            }]}>
              <Select placeholder={t("auto.select_category")}>
                {COST_CATEGORIES.map(c => <Option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</Option>)}
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="description" label={t("auto.description")}>
          <TextArea rows={2} />
        </Form.Item>
        <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
          <Space>
            <Button onClick={() => setActualModalVisible(false)}>{t("auto.cancel")}</Button>
            <Button type="primary" htmlType="submit">{t("auto.save_actual_cost")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  </div>;
};
export default CostVarianceTracker;