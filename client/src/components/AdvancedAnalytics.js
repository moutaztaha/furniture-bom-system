import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Statistic, Row, Col, Typography, Spin, message, Divider, Progress, Tag } from 'antd';
import { DollarOutlined, ShoppingCartOutlined, ToolOutlined, WarningOutlined, CheckCircleOutlined, ClockCircleOutlined, RocketOutlined, SafetyOutlined, ThunderboltOutlined, BarChartOutlined } from '@ant-design/icons';
import api from '../services/api';
const {
  Title,
  Text
} = Typography;
const AdvancedAnalytics = () => {
  const {
    t
  } = useLocalization();
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(false);
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [wo, qc, sched, maint, warranty, delivery] = await Promise.allSettled([api.get('/work-orders/stats'), api.get('/quality/inspections/stats'), api.get('/scheduling/summary'), api.get('/maintenance/stats'), api.get('/warranty/stats'), api.get('/delivery/stats')]);
      setData({
        wo: wo.status === 'fulfilled' ? wo.value.data : {},
        qc: qc.status === 'fulfilled' ? qc.value.data : {},
        sched: sched.status === 'fulfilled' ? sched.value.data : {},
        maint: maint.status === 'fulfilled' ? maint.value.data : {},
        warranty: warranty.status === 'fulfilled' ? warranty.value.data : {},
        delivery: delivery.status === 'fulfilled' ? delivery.value.data : {}
      });
    } catch (_) {
      message.error('Failed to load analytics');
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);
  if (loading) return <Spin size="large" style={{
    display: 'flex',
    justifyContent: 'center',
    marginTop: 100
  }} />;
  const {
    wo = {},
    qc = {},
    sched = {},
    maint = {},
    warranty = {},
    delivery = {}
  } = data;

  // Compute derived metrics
  const woCompletionRate = wo.total > 0 ? Math.round(wo.completed / wo.total * 100) : 0;
  const qcPassRate = qc.avg_pass_rate || 0;
  const machineUtilization = sched.total_machines > 0 ? Math.round(sched.busy_machines / sched.total_machines * 100) : 0;
  const deliveryRate = delivery.total > 0 ? Math.round(delivery.delivered / delivery.total * 100) : 0;
  return <div style={{
    padding: 24
  }}>
            <Title level={3}>{t("auto._advanced_analytics_dashboard")}</Title>
            <Text type="secondary">{t("auto.cross_module_kpis_and_factory")}</Text>

            {/* Top Row - Key Performance */}
            <Divider titlePlacement="left">{t("auto._key_performance_indicators")}</Divider>
            <Row gutter={[16, 16]}>
                <Col xs={12} sm={8} md={6}>
                    <Card size="small" style={{
          borderTop: '3px solid #1890ff'
        }}>
                        <Statistic title={t("auto.wo_completion_rate")} value={woCompletionRate} suffix="%" prefix={<RocketOutlined />} styles={{
            content: {
              color: woCompletionRate >= 70 ? '#52c41a' : '#faad14'
            }
          }} />
                        <Progress percent={woCompletionRate} size="small" showInfo={false} strokeColor={woCompletionRate >= 70 ? '#52c41a' : '#faad14'} />
                    </Card>
                </Col>
                <Col xs={12} sm={8} md={6}>
                    <Card size="small" style={{
          borderTop: '3px solid #52c41a'
        }}>
                        <Statistic title={t("auto.qc_pass_rate")} value={qcPassRate} suffix="%" prefix={<SafetyOutlined />} styles={{
            content: {
              color: qcPassRate >= 80 ? '#52c41a' : '#ff4d4f'
            }
          }} />
                        <Progress percent={qcPassRate} size="small" showInfo={false} strokeColor={qcPassRate >= 80 ? '#52c41a' : '#ff4d4f'} />
                    </Card>
                </Col>
                <Col xs={12} sm={8} md={6}>
                    <Card size="small" style={{
          borderTop: '3px solid #faad14'
        }}>
                        <Statistic title={t("auto.machine_utilization")} value={machineUtilization} suffix="%" prefix={<ToolOutlined />} styles={{
            content: {
              color: machineUtilization >= 60 ? '#52c41a' : '#faad14'
            }
          }} />
                        <Progress percent={machineUtilization} size="small" showInfo={false} strokeColor={machineUtilization >= 60 ? '#52c41a' : '#faad14'} />
                    </Card>
                </Col>
                <Col xs={12} sm={8} md={6}>
                    <Card size="small" style={{
          borderTop: '3px solid #13c2c2'
        }}>
                        <Statistic title={t("auto.delivery_rate")} value={deliveryRate} suffix="%" prefix={<CheckCircleOutlined />} styles={{
            content: {
              color: deliveryRate >= 80 ? '#52c41a' : '#faad14'
            }
          }} />
                        <Progress percent={deliveryRate} size="small" showInfo={false} strokeColor={deliveryRate >= 80 ? '#52c41a' : '#faad14'} />
                    </Card>
                </Col>
            </Row>

            {/* Production Section */}
            <Divider titlePlacement="left">{t("auto._production")}</Divider>
            <Row gutter={[16, 16]}>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_wos")} value={wo.total || 0} prefix={<RocketOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.in_progress")} value={wo.in_progress || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.completed")} value={wo.completed || 0} styles={{
            content: {
              color: '#52c41a'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_units")} value={wo.total_units || 0} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.urgent")} value={wo.urgent || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} prefix={<ThunderboltOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.on_hold")} value={wo.on_hold || 0} styles={{
            content: {
              color: '#ff7875'
            }
          }} /></Card></Col>
            </Row>

            {/* Quality Section */}
            <Divider titlePlacement="left">{t("auto._quality")}</Divider>
            <Row gutter={[16, 16]}>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.inspections")} value={qc.total_inspections || 0} prefix={<SafetyOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.passed")} value={qc.passed || 0} styles={{
            content: {
              color: '#52c41a'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.failed")} value={qc.failed || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.open_defects")} value={qc.open_defects || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} prefix={<WarningOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.critical")} value={qc.critical_defects || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.rework")} value={qc.rework || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} /></Card></Col>
            </Row>

            {/* Scheduling Section */}
            <Divider titlePlacement="left">{t("auto._scheduling_capacity")}</Divider>
            <Row gutter={[16, 16]}>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.active_wos")} value={sched.active_wo || 0} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.scheduled")} value={sched.scheduled_planned || 0} styles={{
            content: {
              color: '#1890ff'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.unscheduled")} value={sched.unscheduled || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_machines")} value={sched.total_machines || 0} prefix={<ToolOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.busy_machines")} value={sched.busy_machines || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.urgent_pending")} value={sched.urgent_pending || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} prefix={<ThunderboltOutlined />} /></Card></Col>
            </Row>

            {/* Maintenance Section */}
            <Divider titlePlacement="left">{t("auto._maintenance")}</Divider>
            <Row gutter={[16, 16]}>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.total_mos")} value={maint.total || 0} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.in_progress")} value={maint.in_progress || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.breakdowns")} value={maint.breakdowns || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} prefix={<WarningOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.downtime")} value={`${Math.round((maint.total_downtime || 0) / 60)}h`} prefix={<ClockCircleOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.maint_cost")} value={Number(maint.total_cost || 0).toFixed(0)} prefix={<DollarOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.completed")} value={maint.completed || 0} styles={{
            content: {
              color: '#52c41a'
            }
          }} /></Card></Col>
            </Row>

            {/* Delivery & Warranty Section */}
            <Divider titlePlacement="left">{t("auto._delivery_warranty")}</Divider>
            <Row gutter={[16, 16]}>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.pending_deliveries")} value={delivery.pending || 0} styles={{
            content: {
              color: '#faad14'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.in_transit")} value={delivery.in_transit || 0} styles={{
            content: {
              color: '#1890ff'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.delivered")} value={delivery.delivered || 0} styles={{
            content: {
              color: '#52c41a'
            }
          }} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.open_claims")} value={warranty.open_claims || 0} styles={{
            content: {
              color: '#ff4d4f'
            }
          }} prefix={<WarningOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.avg_resolution")} value={`${warranty.avg_resolution_days || 0}d`} prefix={<ClockCircleOutlined />} /></Card></Col>
                <Col xs={12} sm={8} md={4}><Card size="small"><Statistic title={t("auto.warranty_cost")} value={Number(warranty.total_cost || 0).toFixed(0)} prefix={<DollarOutlined />} /></Card></Col>
            </Row>
        </div>;
};
export default AdvancedAnalytics;