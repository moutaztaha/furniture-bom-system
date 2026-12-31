import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Modal, Form, Input, InputNumber, Select, Space, Typography, Tag, message, Row, Col, Statistic, Tabs, Descriptions, Divider, Alert, Progress } from 'antd';
import { ReloadOutlined, SettingOutlined, DownloadOutlined, PrinterOutlined, ScissorOutlined, AimOutlined } from '@ant-design/icons';
import api from '../services/api';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const CNCOptimization = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [cabinets, setCabinets] = useState([]);
  const [selectedCabinet, setSelectedCabinet] = useState(null);
  const [hardwarePlacements, setHardwarePlacements] = useState(null);
  const [cutSequence, setCutSequence] = useState(null);
  const [gcodePreview, setGcodePreview] = useState('');
  const [activeTab, setActiveTab] = useState('hardware');

  // Fetch cabinets
  const fetchCabinets = useCallback(async () => {
    try {
      setLoading(true);
      const response = await api.get('/cabinets/instances');
      setCabinets(response.data || []);
    } catch (error) {
      console.error('Error fetching cabinets:', error);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    fetchCabinets();
  }, [fetchCabinets]);

  // Calculate hardware placements for selected cabinet
  const calculateHardwarePlacements = async cabinetId => {
    try {
      setLoading(true);
      const response = await api.get(`/cnc/hardware/cabinet/${cabinetId}`);
      setHardwarePlacements(response.data);
      message.success(t('cnc.hardwarePlacementsCalculated'));
    } catch (error) {
      message.error(t('messages.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  // Optimize cut sequence
  const optimizeCutSequence = async placements => {
    try {
      setLoading(true);
      // Backend expects: { placements: [], sheetDimensions: { width, height } }
      const payload = {
        placements: placements || [],
        sheetDimensions: {
          width: 2440,
          // Standard sheet width in mm
          height: 1220 // Standard sheet height in mm
        },
        options: {}
      };
      const response = await api.post('/cnc/cuts/optimize', payload);
      setCutSequence(response.data);
      message.success(t('cnc.cutSequenceOptimized'));
    } catch (error) {
      console.error('Cut optimization error:', error);
      message.error(t('messages.loadFailed') + ': ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  // Generate G-Code
  const generateGCode = async () => {
    try {
      setLoading(true);
      // Backend expects: { optimizedSequence: { sequence: [...] }, options: {...} }
      const response = await api.post('/cnc/cuts/gcode', {
        optimizedSequence: cutSequence || {
          sequence: []
        },
        options: {
          feedRate: 3000,
          plungeRate: 1000,
          safeZ: 5,
          cutDepth: 18,
          toolDiameter: 6
        }
      });
      setGcodePreview(response.data);
      message.success(t('cnc.gcodeGenerated'));
    } catch (error) {
      console.error('G-Code generation error:', error);
      message.error(t('messages.loadFailed') + ': ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  // Download G-Code
  const downloadGCode = () => {
    if (!gcodePreview) return;
    const blob = new Blob([gcodePreview], {
      type: 'text/plain'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedCabinet?.name || 'cabinet'}_toolpath.nc`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const hingeColumns = [{
    title: t('cnc.mountingPlate'),
    dataIndex: 'mountingPlate',
    key: 'mounting',
    render: v => v ? t('assembly.yes') : t('assembly.no')
  }, {
    title: t("auto.x_mm"),
    dataIndex: 'x',
    key: 'x'
  }, {
    title: t("auto.y_mm"),
    dataIndex: 'y',
    key: 'y'
  }, {
    title: t('cnc.side'),
    dataIndex: 'side',
    key: 'side',
    render: s => s?.toUpperCase()
  }];
  const shelfPinColumns = [{
    title: t('cnc.side'),
    dataIndex: 'side',
    key: 'side',
    render: s => s?.toUpperCase()
  }, {
    title: t("auto.x_mm"),
    dataIndex: 'x',
    key: 'x'
  }, {
    title: t("auto.y_mm"),
    dataIndex: 'y',
    key: 'y'
  }, {
    title: t('cnc.holeDiameter'),
    dataIndex: 'holeDiameter',
    key: 'hole',
    render: d => `${d || 5}mm`
  }];
  const tabItems = [{
    key: 'hardware',
    label: <Space><AimOutlined />{t('cnc.hardwareAutoPlacement')}</Space>,
    children: <>
                    <Alert title={t('cnc.selectCabinetHardware')} type="info" showIcon style={{
        marginBottom: 16
      }} />

                    <Row gutter={16} style={{
        marginBottom: 16
      }}>
                        <Col span={12}>
                            <Select placeholder={t('cnc.selectCabinet')} style={{
            width: '100%'
          }} onChange={id => {
            const cab = cabinets.find(c => c.id === id);
            setSelectedCabinet(cab);
            setHardwarePlacements(null);
          }} value={selectedCabinet?.id}>
                                {cabinets.map(c => <Option key={c.id} value={c.id}>{c.name}</Option>)}
                            </Select>
                        </Col>
                        <Col span={12}>
                            <Button type="primary" icon={<SettingOutlined />} onClick={() => selectedCabinet && calculateHardwarePlacements(selectedCabinet.id)} disabled={!selectedCabinet} loading={loading}>
                                {t('cnc.calculatePlacements')}
                            </Button>
                        </Col>
                    </Row>

                    {hardwarePlacements && <>
                            <Descriptions bordered size="small" column={3} style={{
          marginBottom: 16
        }}>
                                <Descriptions.Item label={t('cnc.cabinet')}>{hardwarePlacements.cabinet?.name}</Descriptions.Item>
                                <Descriptions.Item label={t('cnc.width')}>{hardwarePlacements.cabinet?.dimensions?.width}{t("auto.mm")}</Descriptions.Item>
                                <Descriptions.Item label={t('cnc.height')}>{hardwarePlacements.cabinet?.dimensions?.height}{t("auto.mm")}</Descriptions.Item>
                            </Descriptions>

                            <Divider>{t('cnc.hingePositions')} ({hardwarePlacements.placements?.hinges?.length || 0})</Divider>
                            <Table columns={hingeColumns} dataSource={hardwarePlacements.placements?.hinges || []} rowKey={record => `hinge-${record.side}-${record.x}-${record.y}`} size="small" pagination={false} />

                            <Divider>{t('cnc.shelfPinPositions')} ({hardwarePlacements.placements?.shelfPins?.length || 0})</Divider>
                            <Table columns={shelfPinColumns} dataSource={hardwarePlacements.placements?.shelfPins || []} rowKey={record => `pin-${record.side}-${record.x}-${record.y}`} size="small" pagination={false} />
                        </>}
                </>
  }, {
    key: 'cuts',
    label: <Space><ScissorOutlined />{t('cnc.cutSequenceOptimizer')}</Space>,
    children: <>
                    <Alert title={t('cnc.optimizeCutSequence')} type="info" showIcon style={{
        marginBottom: 16
      }} />

                    {cutSequence && <Card size="small" style={{
        marginBottom: 16
      }}>
                            <Row gutter={16}>
                                <Col span={8}>
                                    <Statistic title={t('cnc.totalCuts')} value={cutSequence.totalCuts || 0} />
                                </Col>
                                <Col span={8}>
                                    <Statistic title={t('cnc.totalTravel')} value={`${(cutSequence.totalTravel || 0).toFixed(0)}mm`} />
                                </Col>
                                <Col span={8}>
                                    <Statistic title={t('cnc.estimatedTime')} value={`${(cutSequence.estimatedTime || 0).toFixed(1)}${t('assembly.minutes')}`} />
                                </Col>
                            </Row>
                        </Card>}

                    <Space>
                        <Button type="primary" icon={<SettingOutlined />} onClick={() => optimizeCutSequence([])} loading={loading}>
                            {t('production.runOptimization')}
                        </Button>
                    </Space>
                </>
  }, {
    key: 'gcode',
    label: <Space><PrinterOutlined />{t('cnc.gcodeGenerator')}</Space>,
    children: <>
                    <Alert title={t('cnc.generateGcodeDesc')} type="info" showIcon style={{
        marginBottom: 16
      }} />

                    <Row gutter={16} style={{
        marginBottom: 16
      }}>
                        <Col span={6}>
                            <Text type="secondary">{t('cnc.feedRate')}:</Text>
                            <InputNumber defaultValue={3000} style={{
            width: '100%'
          }} />
                        </Col>
                        <Col span={6}>
                            <Text type="secondary">{t('cnc.plungeRate')}:</Text>
                            <InputNumber defaultValue={1000} style={{
            width: '100%'
          }} />
                        </Col>
                        <Col span={6}>
                            <Text type="secondary">{t('cnc.cutDepth')}:</Text>
                            <InputNumber defaultValue={18} style={{
            width: '100%'
          }} />
                        </Col>
                        <Col span={6}>
                            <Text type="secondary">{t('cnc.toolDiameter')}:</Text>
                            <InputNumber defaultValue={6} style={{
            width: '100%'
          }} />
                        </Col>
                    </Row>

                    <Space style={{
        marginBottom: 16
      }}>
                        <Button type="primary" icon={<SettingOutlined />} onClick={generateGCode} loading={loading}>
                            {t('cnc.generateGcode')}
                        </Button>
                        {gcodePreview && <Button icon={<DownloadOutlined />} onClick={downloadGCode}>
                                {t('cnc.downloadNcFile')}
                            </Button>}
                    </Space>

                    {gcodePreview && <Card size="small" title={t('cnc.gcodePreview')}>
                            <pre style={{
          maxHeight: 300,
          overflow: 'auto',
          background: '#1e1e1e',
          color: '#9cdcfe',
          padding: 16,
          borderRadius: 4,
          fontSize: 12
        }}>
                                {gcodePreview.substring(0, 2000)}
                                {gcodePreview.length > 2000 && '\n... (truncated)'}
                            </pre>
                        </Card>}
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
                        <Statistic title={t('cnc.cabinetTemplates')} value={cabinets.length} prefix={<SettingOutlined />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t('cnc.hardwareTypes')} value={3} suffix={t('cnc.types')} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t('cnc.cncReady')} value={t('assembly.yes')} styles={{
            content: {
              color: '#52c41a'
            }
          }} />
                    </Card>
                </Col>
            </Row>

            <Card title={<Space><SettingOutlined /><span>{t('cnc.title')}</span></Space>} extra={<Button icon={<ReloadOutlined />} onClick={fetchCabinets}>{t('common.refresh')}</Button>}>
                <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
            </Card>
        </div>;
};
export default CNCOptimization;