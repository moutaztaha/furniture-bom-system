import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Button, Select, Space, Typography, Tag, message, Row, Col, Statistic, Steps, Descriptions, Divider, Alert } from 'antd';
import { ReloadOutlined, FilePdfOutlined, ToolOutlined, CheckCircleOutlined, OrderedListOutlined, PrinterOutlined } from '@ant-design/icons';
import api from '../services/api';
const {
  Title,
  Text,
  Paragraph
} = Typography;
const {
  Option
} = Select;
const AssemblyInstructions = () => {
  const {
    t
  } = useLocalization();
  const [cabinets, setCabinets] = useState([]);
  const [selectedCabinetId, setSelectedCabinetId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [instructions, setInstructions] = useState(null);

  // Fetch cabinets
  const fetchCabinets = useCallback(async () => {
    try {
      const response = await api.get('/cabinets/instances');
      setCabinets(response.data || []);
    } catch (error) {
      console.error('Error fetching cabinets:', error);
    }
  }, []);
  useEffect(() => {
    fetchCabinets();
  }, [fetchCabinets]);

  // Auto-generate instructions
  const generateInstructions = async () => {
    if (!selectedCabinetId) {
      message.warning('Please select a cabinet first');
      return;
    }
    try {
      setLoading(true);
      const response = await api.get(`/assembly-instructions/cabinet/${selectedCabinetId}/auto-generate`);
      setInstructions(response.data);
      message.success('Instructions generated successfully');
    } catch (error) {
      message.error('Failed to generate instructions');
    } finally {
      setLoading(false);
    }
  };

  // Download PDF
  const downloadPDF = async () => {
    if (!selectedCabinetId) return;
    try {
      setLoading(true);
      const response = await api.get(`/assembly-instructions/cabinet/${selectedCabinetId}/pdf`, {
        responseType: 'blob'
      });
      const url = URL.createObjectURL(response.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${instructions?.cabinet?.name || 'cabinet'}_assembly_instructions.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      message.success('PDF downloaded successfully');
    } catch (error) {
      message.error('Failed to download PDF');
    } finally {
      setLoading(false);
    }
  };

  // Preview instructions (for web)
  const previewInstructions = async () => {
    if (!selectedCabinetId) return;
    try {
      setLoading(true);
      const response = await api.get(`/assembly-instructions/cabinet/${selectedCabinetId}/preview`);
      setInstructions(response.data);
    } catch (error) {
      message.error('Failed to load preview');
    } finally {
      setLoading(false);
    }
  };
  const selectedCabinet = cabinets.find(c => c.id === selectedCabinetId);
  return <div style={{
    padding: '24px'
  }}>
            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.available_cabinets")} value={cabinets.length} prefix={<ToolOutlined />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.instructions_ready")} value={instructions ? 'Yes' : 'No'} styles={{
            content: {
              color: instructions ? '#52c41a' : '#ff4d4f'
            }
          }} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.total_steps")} value={instructions?.steps?.length || 0} prefix={<OrderedListOutlined />} />
                    </Card>
                </Col>
            </Row>

            <Card title={<Space><FilePdfOutlined /><span>{t("auto.assembly_instructions_generato")}</span></Space>} extra={<Button icon={<ReloadOutlined />} onClick={fetchCabinets}>{t("auto.refresh")}</Button>}>
                <Alert title={t("auto.select_a_cabinet_to_generate_s")} type="info" showIcon style={{
        marginBottom: 16
      }} />

                <Row gutter={16} style={{
        marginBottom: 24
      }}>
                    <Col span={12}>
                        <Select placeholder={t("auto.select_a_cabinet")} style={{
            width: '100%'
          }} onChange={setSelectedCabinetId} value={selectedCabinetId} showSearch optionFilterProp="children">
                            {cabinets.map(c => <Option key={c.id} value={c.id}>{c.name}</Option>)}
                        </Select>
                    </Col>
                    <Col span={12}>
                        <Space>
                            <Button type="primary" icon={<CheckCircleOutlined />} onClick={generateInstructions} loading={loading} disabled={!selectedCabinetId}>{t("auto.generate_instructions")}</Button>
                            <Button icon={<FilePdfOutlined />} onClick={downloadPDF} disabled={!instructions}>{t("auto.download_pdf")}</Button>
                        </Space>
                    </Col>
                </Row>

                {selectedCabinet && <Descriptions bordered size="small" column={4} style={{
        marginBottom: 24
      }}>
                        <Descriptions.Item label={t("auto.cabinet")}>{selectedCabinet.name}</Descriptions.Item>
                        <Descriptions.Item label={t("auto.width")}>{selectedCabinet.width_mm}{t("auto.mm")}</Descriptions.Item>
                        <Descriptions.Item label={t("auto.height")}>{selectedCabinet.height_mm}{t("auto.mm")}</Descriptions.Item>
                        <Descriptions.Item label={t("auto.depth")}>{selectedCabinet.depth_mm}{t("auto.mm")}</Descriptions.Item>
                    </Descriptions>}

                {instructions && <>
                        <Divider titlePlacement="start">{t("auto.assembly_steps")}</Divider>

                        <Steps orientation="vertical" current={-1} items={instructions.steps?.map((step, idx) => {
          return {
            title: <Space>
                                        <Text strong>{t("auto.step")}{step.stepNumber || idx + 1}</Text>
                                        <Tag color={step.difficulty === 'hard' ? 'red' : step.difficulty === 'medium' ? 'orange' : 'green'}>
                                            {step.difficulty === 'hard' ? 'Hard' : step.difficulty === 'medium' ? 'Medium' : 'Easy'}
                                        </Tag>
                                        <Text type="secondary">{step.estimatedTime || '5 min'}</Text>
                                    </Space>,
            content: <Card size="small" style={{
              marginTop: 8
            }}>
                                        <Paragraph>{step.description || step.instruction}</Paragraph>

                                        {step.parts && step.parts.length > 0 && <>
                                                <Text type="secondary">{t("auto.required_parts")}</Text>
                                                <ul style={{
                  margin: '4px 0',
                  paddingLeft: 20
                }}>
                                                    {step.parts.map((part, i) => <li key={i}>
                                                            <Text code>{part.name || part}</Text>
                                                            {part.quantity && <Tag style={{
                      marginLeft: 4
                    }}>{part.quantity}×</Tag>}
                                                        </li>)}
                                                </ul>
                                            </>}

                                        {step.hardware && step.hardware.length > 0 && <>
                                                <Text type="secondary">{t("auto.required_hardware")}</Text>
                                                <ul style={{
                  margin: '4px 0',
                  paddingLeft: 20
                }}>
                                                    {step.hardware.map((hw, i) => <li key={i}>
                                                            <Text code>{hw.name || hw}</Text>
                                                            {hw.quantity && <Tag style={{
                      marginLeft: 4
                    }}>{hw.quantity}×</Tag>}
                                                        </li>)}
                                                </ul>
                                            </>}

                                        {step.tools && step.tools.length > 0 && <>
                                                <Text type="secondary">{t("auto.required_tools")}</Text>
                                                <Space wrap>
                                                    {step.tools.map((tool, i) => <Tag key={i} icon={<ToolOutlined />}>{tool}</Tag>)}
                                                </Space>
                                            </>}

                                        {step.notes && <Alert title={step.notes} type="warning" showIcon style={{
                marginTop: 8
              }} />}
                                    </Card>
          };
        }) || []} />
                    </>}
            </Card>
        </div>;
};
export default AssemblyInstructions;