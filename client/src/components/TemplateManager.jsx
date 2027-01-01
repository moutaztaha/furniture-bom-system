import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Modal, Form, Input, Button, Table, Space, message, InputNumber, Divider, Card, Popconfirm, Tag, Alert, Upload, Switch } from 'antd';
import { PlusOutlined, DeleteOutlined, SaveOutlined, EditOutlined, ExclamationCircleOutlined, UploadOutlined, InboxOutlined } from '@ant-design/icons';
import api from '../services/api';
const {
  Dragger
} = Upload;
const TemplateManager = ({
  open,
  onClose,
  API_BASE_URL,
  onTemplateCreated
}) => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [view, setView] = useState('list'); // 'list', 'create', or 'edit'
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [generateFormulas, setGenerateFormulas] = useState(true); // Default to true
  const [form] = Form.useForm();

  // Custom parts state for the form
  const [parts, setParts] = useState([]);
  useEffect(() => {
    if (open && view === 'list') {
      fetchTemplates();
    }
  }, [open, view]);
  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/cabinets/templates`);
      setTemplates(res.data || []);
    } catch (error) {
      console.error(error);
      message.error('Failed to load templates');
    } finally {
      setLoading(false);
    }
  };
  const handleCreate = async values => {
    try {
      setLoading(true);
      const payload = {
        name: values.name,
        description: values.description,
        params_schema: {},
        // Default empty schema for now
        part_definitions: parts.map(p => ({
          name: p.name,
          qty: p.qty,
          width_formula: p.width_formula,
          height_formula: p.height_formula,
          thickness_mm: p.thickness_mm,
          material: p.material
        }))
      };
      await api.post(`/cabinets/templates`, payload);
      message.success('Template created successfully');
      if (onTemplateCreated) {
        onTemplateCreated();
      }
      setView('list');
      setParts([]);
      form.resetFields();
    } catch (error) {
      console.error(error);
      message.error('Failed to create template');
    } finally {
      setLoading(false);
    }
  };
  const handleEdit = template => {
    setEditingTemplate(template);
    form.setFieldsValue({
      name: template.name,
      description: template.description
    });

    // Parse part definitions if they exist
    let partDefs = [];
    try {
      if (template.part_definitions) {
        partDefs = typeof template.part_definitions === 'string' ? JSON.parse(template.part_definitions) : template.part_definitions;
      }
    } catch (e) {
      console.error('Failed to parse part definitions:', e);
    }
    setParts(partDefs.map((p, i) => ({
      ...p,
      key: Date.now() + i
    })));
    setView('edit');
  };
  const handleUpdate = async values => {
    try {
      setLoading(true);
      const payload = {
        name: values.name,
        description: values.description,
        part_definitions: parts.map(p => ({
          name: p.name,
          qty: p.qty,
          width_formula: p.width_formula,
          height_formula: p.height_formula,
          thickness_mm: p.thickness_mm,
          material: p.material
        }))
      };
      await api.put(`/cabinets/templates/${editingTemplate.id}`, payload);
      message.success('Template updated successfully');
      if (onTemplateCreated) {
        onTemplateCreated();
      }
      setView('list');
      setParts([]);
      setEditingTemplate(null);
      form.resetFields();
    } catch (error) {
      console.error(error);
      message.error('Failed to update template');
    } finally {
      setLoading(false);
    }
  };
  const handleDelete = async templateId => {
    try {
      setLoading(true);
      await api.delete(`/cabinets/templates/${templateId}`);
      message.success('Template deleted');
      fetchTemplates();
      if (onTemplateCreated) {
        onTemplateCreated();
      }
    } catch (error) {
      console.error(error);
      message.error('Failed to delete template: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };
  const handleSyncAll = async templateId => {
    try {
      setLoading(true);
      const result = await api.post(`/cabinets/templates/${templateId}/sync-all`, {
        syncParts: true,
        syncParams: false
      });
      message.success(result.data.message || 'Cabinets synced successfully');
      if (onTemplateCreated) {
        onTemplateCreated();
      }
    } catch (error) {
      console.error(error);
      message.error('Failed to sync: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };
  const addPart = () => {
    setParts([...parts, {
      key: Date.now(),
      name: '',
      qty: 1,
      width_formula: '',
      height_formula: '',
      thickness_mm: 18,
      material: ''
    }]);
  };
  const updatePart = (index, field, value) => {
    const newParts = [...parts];
    newParts[index][field] = value;
    setParts(newParts);
  };
  const removePart = index => {
    const newParts = [...parts];
    newParts.splice(index, 1);
    setParts(newParts);
  };
  const columns = [{
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name',
    render: text => <strong>{text}</strong>
  }, {
    title: t("auto.description"),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t("auto.parts"),
    dataIndex: 'part_definitions',
    key: 'parts',
    render: partDefs => {
      try {
        const parts = typeof partDefs === 'string' ? JSON.parse(partDefs) : partDefs;
        return <Tag color="blue">{parts?.length || 0}{t("auto.parts")}</Tag>;
      } catch {
        return <Tag>{t("auto.0_parts")}</Tag>;
      }
    }
  }, {
    title: t("auto.created"),
    dataIndex: 'created_at',
    render: d => new Date(d).toLocaleDateString()
  }, {
    title: t("auto.actions"),
    key: 'actions',
    width: 220,
    render: (_, record) => {
      return <Space>
                    <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)}>{t("auto.edit")}</Button>
                    <Popconfirm title={t("auto.sync_all_cabinets")} description={<div style={{
          maxWidth: 280
        }}>
                                <p>{t("auto.this_will_re_generate_parts_fo")}</p>
                                <p style={{
            color: '#faad14',
            marginTop: 8
          }}><strong>{t("auto.warning_1")}</strong>{t("auto.any_manual_part_edits_will_be")}</p>
                            </div>} onConfirm={() => handleSyncAll(record.id)} okText={t("auto.sync_all")} cancelText={t("auto.cancel")}>
                        <Button type="text" style={{
            color: '#1890ff'
          }}>{t("auto._sync")}</Button>
                    </Popconfirm>
                    <Popconfirm title={t("auto.delete_this_template")} description={t("auto.this_won_t_affect_cabinets_alr")} onConfirm={() => handleDelete(record.id)} okText={t("auto.delete")} cancelText={t("auto.cancel")} okButtonProps={{
          danger: true
        }}>
                        <Button type="text" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>;
    }
  }];
  const renderForm = (isEdit = false) => {
    return <Form form={form} layout="vertical" onFinish={isEdit ? handleUpdate : handleCreate}>
            <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        marginBottom: 16
      }}>
                <h3>{isEdit ? 'Edit Template' : 'Create New Template'}</h3>
                <Space>
                    <Button onClick={() => {
            setView('list');
            setEditingTemplate(null);
            setParts([]);
            form.resetFields();
          }}>{t("auto.back_to_list")}</Button>
                    <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={loading}>
                        {isEdit ? 'Update Template' : 'Save Template'}
                    </Button>
                </Space>
            </div>

            {isEdit && <Alert title={t("auto.template_changes")} description={t("auto.editing_this_template_will_not")} type="info" showIcon icon={<ExclamationCircleOutlined />} style={{
        marginBottom: 16
      }} />}

            <Form.Item name="name" label={t("auto.template_name")} rules={[{
        required: true
      }]}>
                <Input placeholder={t("auto.e_g_parametric_kitchen_base")} />
            </Form.Item>

            <Form.Item name="description" label={t("auto.description")}>
                <Input.TextArea rows={2} />
            </Form.Item>

            <Divider titlePlacement="start">{t("auto.part_definitions")}</Divider>

            <div style={{
        marginBottom: 16,
        background: '#fafafa',
        padding: 16,
        borderRadius: 8
      }}>
                <p>{t("auto.define_parts_using_formulas_av")}<code>{t("auto.width_1")}</code>, <code>{t("auto.height_1")}</code>, <code>{t("auto.depth_1")}</code>, <code>{t("auto.thickness_mm")}</code>, <code>{t("auto.toe_kick_height")}</code>, <code>{t("auto.back_thickness")}</code>.</p>
                <p>{t("auto.example_width")}<code>{t("auto.width_2_thickness_mm")}</code></p>
            </div>

            {parts.map((part, index) => {
        return <Card size="small" key={part.key} style={{
          marginBottom: 16
        }} title={`Part #${index + 1}`} extra={<Button danger type="text" icon={<DeleteOutlined />} onClick={() => removePart(index)} />}>
                    <Space style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8
          }} align="start">
                        <div style={{
              width: 200
            }}>
                            <div style={{
                fontSize: 12,
                marginBottom: 4
              }}>{t("auto.part_name")}</div>
                            <Input placeholder={t("auto.e_g_side_panel")} value={part.name} onChange={e => updatePart(index, 'name', e.target.value)} />
                        </div>
                        <div style={{
              width: 80
            }}>
                            <div style={{
                fontSize: 12,
                marginBottom: 4
              }}>{t("auto.qty")}</div>
                            <InputNumber min={1} value={part.qty} onChange={v => updatePart(index, 'qty', v)} />
                        </div>
                        <div style={{
              width: 250
            }}>
                            <div style={{
                fontSize: 12,
                marginBottom: 4
              }}>{t("auto.width_formula")}</div>
                            <Input placeholder={t("auto.e_g_depth")} value={part.width_formula} onChange={e => updatePart(index, 'width_formula', e.target.value)} />
                        </div>
                        <div style={{
              width: 250
            }}>
                            <div style={{
                fontSize: 12,
                marginBottom: 4
              }}>{t("auto.height_formula")}</div>
                            <Input placeholder={t("auto.e_g_height_100")} value={part.height_formula} onChange={e => updatePart(index, 'height_formula', e.target.value)} />
                        </div>
                        <div style={{
              width: 100
            }}>
                            <div style={{
                fontSize: 12,
                marginBottom: 4
              }}>{t("auto.thickness")}</div>
                            <InputNumber value={part.thickness_mm} onChange={v => updatePart(index, 'thickness_mm', v)} />
                        </div>
                    </Space>
                </Card>;
      })}

            <Button type="dashed" onClick={addPart} block icon={<PlusOutlined />}>{t("auto.add_part")}</Button>

        </Form>;
  };
  return <Modal title={t("auto.cabinet_template_manager")} open={open} onCancel={onClose} width={1000} footer={null}>
            {view === 'list' ? <>
                    <div style={{
        marginBottom: 16,
        display: 'flex',
        justifyContent: 'flex-end',
        gap: 8
      }}>
                        <Button icon={<UploadOutlined />} onClick={() => setImportModalVisible(true)}>{t("auto.import_polyboard_pdf")}</Button>
                        <Button type="primary" icon={<PlusOutlined />} onClick={() => setView('create')}>{t("auto.new_template")}</Button>
                    </div>
                    <Table dataSource={templates} columns={columns} rowKey="id" loading={loading} pagination={{
        pageSize: 5
      }} />

                    <Modal title={t("auto.import_polyboard_pdf")} open={importModalVisible} onCancel={() => setImportModalVisible(false)} footer={null}>
                        <Dragger name="file" multiple={false} accept=".pdf" action={`/polyboard/import`} data={{
          generateFormulas
        }} // Pass toggle state
        onChange={info => {
          const {
            status
          } = info.file;
          if (status === 'done') {
            message.success(`${info.file.name} imported successfully.`);
            setImportModalVisible(false);
            fetchTemplates(); // Refresh list
            if (onTemplateCreated) onTemplateCreated();
          } else if (status === 'error') {
            message.error(`${info.file.name} import failed: ${info.file.response?.details || 'Unknown error'}`);
          }
        }} showUploadList={{
          showRemoveIcon: true
        }}>
                            <p className="ant-upload-drag-icon">
                                <InboxOutlined style={{
              fontSize: 48,
              color: '#1890ff'
            }} />
                            </p>
                            <p className="ant-upload-text">{t("auto.click_or_drag_polyboard_pdf_to")}</p>
                            <p className="ant-upload-hint">{t("auto.supports_automatic_extraction")}</p>
                        </Dragger>
                        <div style={{
          marginTop: 16,
          textAlign: 'center'
        }}>
                            <Space>
                                <span>{t("auto.generate_parametric_formulas")}</span>
                                <Switch checked={generateFormulas} onChange={setGenerateFormulas} checkedChildren="On" unCheckedChildren="Off" />
                            </Space>
                            <div style={{
            fontSize: 12,
            color: '#888',
            marginTop: 4
          }}>
                                {generateFormulas ? 'Dimensions will be formula-driven (e.g. W - 36).' : 'Dimensions will be static values from PDF.'}
                            </div>
                        </div>
                    </Modal>
                </> : view === 'create' ? renderForm(false) : renderForm(true)}
        </Modal>;
};
export default TemplateManager;