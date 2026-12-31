import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect, useCallback } from 'react';
import { Card, Table, Button, Modal, Form, Input, Select, Space, Typography, Tag, Popconfirm, message, Row, Col, Statistic, Checkbox, Radio, Divider, Alert } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, PrinterOutlined, FileTextOutlined, DownloadOutlined } from '@ant-design/icons';
import api from '../services/api';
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
const PrintTemplatesDesigner = () => {
  const {
    t
  } = useLocalization();
  const [presets, setPresets] = useState([]);
  const [customTemplates, setCustomTemplates] = useState([]);
  const [boms, setBoms] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [generateModalVisible, setGenerateModalVisible] = useState(false);
  const [selectedBOM, setSelectedBOM] = useState(null);
  const [selectedPreset, setSelectedPreset] = useState(null);
  const [form] = Form.useForm();

  // Fetch data
  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [presetsRes, customRes, bomsRes] = await Promise.all([api.get('/print-templates/presets'), api.get('/print-templates/custom'), api.get('/boms')]);
      setPresets(presetsRes.data || []);
      setCustomTemplates(customRes.data || []);
      const bomsData = bomsRes.data?.data || bomsRes.data || [];
      setBoms(Array.isArray(bomsData) ? bomsData : []);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Save custom template
  const handleSaveTemplate = async values => {
    try {
      await api.post('/print-templates/custom', {
        name: values.name,
        config: {
          orientation: values.orientation,
          showImages: values.showImages,
          showPricing: values.showPricing,
          showSupplier: values.showSupplier,
          headerText: values.headerText,
          footerText: values.footerText,
          columns: values.columns
        }
      });
      message.success('Template saved');
      setModalVisible(false);
      form.resetFields();
      fetchData();
    } catch (error) {
      message.error('Failed to save template');
    }
  };

  // Delete template
  const handleDeleteTemplate = async id => {
    try {
      await api.delete(`/print-templates/custom/${id}`);
      message.success('Template deleted');
      fetchData();
    } catch (error) {
      message.error('Failed to delete template');
    }
  };

  // Generate PDF
  const handleGeneratePDF = async () => {
    if (!selectedBOM) {
      message.warning('Please select a BOM');
      return;
    }
    try {
      setLoading(true);
      const response = await api.post(`/print-templates/generate/${selectedBOM}`, {
        preset: selectedPreset
      }, {
        responseType: 'blob'
      });
      const url = URL.createObjectURL(response.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BOM_${selectedBOM}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      message.success('PDF generated and downloaded');
      setGenerateModalVisible(false);
    } catch (error) {
      message.error('Failed to generate PDF');
    } finally {
      setLoading(false);
    }
  };
  const presetColumns = [{
    title: t("auto.template_name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.orientation"),
    dataIndex: 'orientation',
    key: 'orientation',
    render: o => <Tag>{o?.toUpperCase()}</Tag>
  }, {
    title: t("auto.columns"),
    dataIndex: 'columns',
    key: 'columns',
    render: cols => cols?.length || 0
  }, {
    title: t("auto.action"),
    key: 'action',
    render: (_, record) => {
      return <Button type="primary" size="small" icon={<PrinterOutlined />} onClick={() => {
        setSelectedPreset(record.id);
        setGenerateModalVisible(true);
      }}>{t("auto.use_template")}</Button>;
    }
  }];
  const customColumns = [{
    title: t("auto.template_name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.orientation"),
    key: 'orientation',
    render: (_, record) => <Tag>{record.config?.orientation?.toUpperCase() || 'PORTRAIT'}</Tag>
  }, {
    title: t("auto.created"),
    dataIndex: 'createdAt',
    key: 'createdAt',
    render: date => date ? new Date(date).toLocaleDateString() : '-'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, record) => {
      return <Space>
                    <Button type="primary" size="small" icon={<PrinterOutlined />} onClick={() => {
          setSelectedPreset(record.id);
          setGenerateModalVisible(true);
        }}>{t("auto.use")}</Button>
                    <Popconfirm title={t("auto.delete_this_template")} onConfirm={() => handleDeleteTemplate(record.id)}>
                        <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>;
    }
  }];
  return <div style={{
    padding: '24px'
  }}>
            <Row gutter={[16, 16]} style={{
      marginBottom: 24
    }}>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.preset_templates")} value={presets.length} prefix={<FileTextOutlined />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.custom_templates")} value={customTemplates.length} prefix={<PrinterOutlined />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.boms_available")} value={boms.length} />
                    </Card>
                </Col>
            </Row>

            <Card title={<Space><PrinterOutlined /><span>{t("auto.print_templates_designer")}</span></Space>} extra={<Space>
                        <Button icon={<ReloadOutlined />} onClick={fetchData}>{t("auto.refresh")}</Button>
                        <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)}>{t("auto.create_custom_template")}</Button>
                        <Button icon={<DownloadOutlined />} onClick={() => setGenerateModalVisible(true)}>{t("auto.generate_pdf")}</Button>
                    </Space>}>
                <Alert title={t("auto.information")} description={t("auto.create_custom_bom_print_templa")} type="info" showIcon style={{
        marginBottom: 16
      }} />

                <Divider titlePlacement="left">{t("auto.preset_templates")}</Divider>
                <Table columns={presetColumns} dataSource={presets} rowKey="id" loading={loading} pagination={false} size="small" />

                <Divider titlePlacement="left">{t("auto.custom_templates")}</Divider>
                <Table columns={customColumns} dataSource={customTemplates} rowKey="id" loading={loading} pagination={{
        pageSize: 5
      }} size="small" />
            </Card>

            {/* Create Template Modal */}
            <Modal title={t("auto.create_custom_print_template")} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      form.resetFields();
    }} footer={null} width={600}>
                <Form form={form} layout="vertical" onFinish={handleSaveTemplate}>
                    <Form.Item name="name" label={t("auto.template_name")} rules={[{
          required: true
        }]}>
                        <Input placeholder={t("auto.e_g_customer_quote_template")} />
                    </Form.Item>

                    <Form.Item name="orientation" label={t("auto.page_orientation")} initialValue="portrait">
                        <Radio.Group>
                            <Radio value="portrait">{t("auto.portrait")}</Radio>
                            <Radio value="landscape">{t("auto.landscape")}</Radio>
                        </Radio.Group>
                    </Form.Item>

                    <Row gutter={16}>
                        <Col span={8}>
                            <Form.Item name="showImages" valuePropName="checked" initialValue={true}>
                                <Checkbox>{t("auto.show_images")}</Checkbox>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="showPricing" valuePropName="checked" initialValue={true}>
                                <Checkbox>{t("auto.show_pricing")}</Checkbox>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="showSupplier" valuePropName="checked" initialValue={false}>
                                <Checkbox>{t("auto.show_supplier")}</Checkbox>
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="columns" label={t("auto.columns_to_include")} initialValue={['name', 'quantity', 'unit', 'cost']}>
                        <Checkbox.Group>
                            <Row>
                                <Col span={8}><Checkbox value="name">{t("auto.name")}</Checkbox></Col>
                                <Col span={8}><Checkbox value="sku">{t("auto.sku")}</Checkbox></Col>
                                <Col span={8}><Checkbox value="quantity">{t("auto.quantity")}</Checkbox></Col>
                                <Col span={8}><Checkbox value="unit">{t("auto.unit")}</Checkbox></Col>
                                <Col span={8}><Checkbox value="cost">{t("auto.cost_1")}</Checkbox></Col>
                                <Col span={8}><Checkbox value="supplier">{t("auto.supplier")}</Checkbox></Col>
                            </Row>
                        </Checkbox.Group>
                    </Form.Item>

                    <Form.Item name="headerText" label={t("auto.header_text")}>
                        <Input placeholder={t("auto.e_g_company_name_bill_of_mater")} />
                    </Form.Item>

                    <Form.Item name="footerText" label={t("auto.footer_text")}>
                        <TextArea rows={2} placeholder={t("auto.e_g_terms_and_conditions_apply")} />
                    </Form.Item>

                    <Form.Item style={{
          marginBottom: 0,
          textAlign: 'right'
        }}>
                        <Space>
                            <Button onClick={() => setModalVisible(false)}>{t("auto.cancel")}</Button>
                            <Button type="primary" htmlType="submit">{t("auto.save_template")}</Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Generate PDF Modal */}
            <Modal title={t("auto.generate_pdf")} open={generateModalVisible} onCancel={() => setGenerateModalVisible(false)} onOk={handleGeneratePDF} okText={t("auto.generate_download")} confirmLoading={loading}>
                <Form layout="vertical">
                    <Form.Item label={t("auto.select_bom")} required>
                        <Select placeholder={t("auto.select_a_bom")} value={selectedBOM} onChange={setSelectedBOM} showSearch optionFilterProp="children">
                            {boms.map(b => <Option key={b.id} value={b.id}>{b.name || b.model_name}</Option>)}
                        </Select>
                    </Form.Item>
                    <Form.Item label={t("auto.template")}>
                        <Select placeholder={t("auto.select_template_optional")} value={selectedPreset} onChange={setSelectedPreset} allowClear>
                            {presets.map(p => {
              return <Option key={p.id} value={p.id}>{p.name}{t("auto._preset")}</Option>;
            })}
                            {customTemplates.map(t => {
              return <Option key={`custom-${t.id}`} value={t.name}>{t.name}{t("auto._custom")}</Option>;
            })}
                        </Select>
                    </Form.Item>
                </Form>
            </Modal>
        </div>;
};
export default PrintTemplatesDesigner;