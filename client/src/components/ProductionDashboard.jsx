import React, { useState, useEffect, Suspense, useMemo, useCallback, useRef } from 'react';
import { Alert, Card, Row, Col, Statistic, Button, Table, Tag, Space, Modal, Form, InputNumber, Select, Input, message, Checkbox, Radio, Tabs, Popconfirm, Dropdown, Spin } from 'antd';
import { DashboardOutlined, ToolOutlined, CalendarOutlined, CheckCircleOutlined, PlusOutlined, EditOutlined, DeleteOutlined, CopyOutlined, DownOutlined, EyeOutlined } from '@ant-design/icons';
import api from '../services/api';
import { useLocalization } from '../context/LocalizationContext';
import TemplateManager from './TemplateManager';
const {
  Option
} = Select;
const Cabinet3DViewer = React.lazy(() => import('./Cabinet3DViewer'));
const ProductionDashboard = () => {
  const {
    t
  } = useLocalization();
  const API_BASE_URL = (process.env.REACT_APP_API_URL || 'http://localhost:3001/api').trim().replace(/\/+$/, '');
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState([]);
  const [instances, setInstances] = useState([]);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const [metrics, setMetrics] = useState({
    totalCabinets: 0,
    activeCabinets: 0,
    draftCabinets: 0,
    totalTemplates: 0
  });
  const [jobsByInstance, setJobsByInstance] = useState({});
  const [inspectionsByInstance, setInspectionsByInstance] = useState({});
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [inspectionModalOpen, setInspectionModalOpen] = useState(false);
  const [selectedInstance, setSelectedInstance] = useState(null);
  const [designModalOpen, setDesignModalOpen] = useState(false);
  const [designResult, setDesignResult] = useState(null);
  const [addHardwareModalOpen, setAddHardwareModalOpen] = useState(false);
  const [templateManagerOpen, setTemplateManagerOpen] = useState(false);
  const [zoomModalVisible, setZoomModalVisible] = useState(false);
  const [zoomedSvgContent, setZoomedSvgContent] = useState('');
  const [createForm] = Form.useForm();
  const [duplicatingFromId, setDuplicatingFromId] = useState(null);

  // Phase 3: Parts editor state
  const [partsEditorOpen, setPartsEditorOpen] = useState(false);
  const [cabinetParts, setCabinetParts] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [edgeBandingMaterials, setEdgeBandingMaterials] = useState([]);
  const [hardwareCatalog, setHardwareCatalog] = useState([]);
  const [hardwareItems, setHardwareItems] = useState([]);
  const [partsLoading, setPartsLoading] = useState(false);
  const [comparisonResult, setComparisonResult] = useState(null);
  const [comparing, setComparing] = useState(false);
  const hardwareSelectRef = useRef(null);
  const materialsLoadedRef = useRef(false); // Cache flag to avoid refetching

  // 3D Viewer state
  const [selectedShapePart, setSelectedShapePart] = useState(null);
  const [shapeModalVisible, setShapeModalVisible] = useState(false);
  const [viewer3DOpen, setViewer3DOpen] = useState(false);
  const [viewer3DCabinet, setViewer3DCabinet] = useState(null);

  // Fetch dashboard data - parallelized for better performance
  const fetchDashboardData = async () => {
    try {
      setLoading(true);

      // Parallel fetch all data at once
      const [templatesResult, instancesResult, jobsResult, inspectionsResult] = await Promise.allSettled([api.get(`/cabinets/templates`), api.get(`/cabinets/instances`), api.get(`/production/jobs`), api.get(`/quality/inspections`)]);

      // Process templates
      if (templatesResult.status === 'fulfilled') {
        setTemplates(templatesResult.value.data);
      } else {
        setTemplates([{
          id: 1,
          name: 'Base Cabinet',
          description: t("auto.standard_base_box")
        }]);
      }

      // Process instances
      let parsedInstances = [];
      if (instancesResult.status === 'fulfilled') {
        parsedInstances = (instancesResult.value.data || []).map(i => {
          try {
            return {
              ...i,
              params: typeof i.params === 'string' ? JSON.parse(i.params) : i.params
            };
          } catch (e) {
            return i;
          }
        });
        setInstances(parsedInstances);
      } else {
        setInstances([]);
      }

      // Process production jobs
      if (jobsResult.status === 'fulfilled') {
        const jobsMap = {};
        jobsResult.value.data.forEach(job => {
          if (!jobsMap[job.cabinet_instance_id]) jobsMap[job.cabinet_instance_id] = [];
          jobsMap[job.cabinet_instance_id].push(job);
        });
        setJobsByInstance(jobsMap);
      } else {
        setJobsByInstance({});
      }

      // Process inspections
      if (inspectionsResult.status === 'fulfilled') {
        const inspMap = {};
        inspectionsResult.value.data.forEach(insp => {
          if (!inspMap[insp.cabinet_instance_id]) inspMap[insp.cabinet_instance_id] = [];
          inspMap[insp.cabinet_instance_id].push(insp);
        });
        setInspectionsByInstance(inspMap);
      } else {
        setInspectionsByInstance({});
      }

      // Calculate metrics using fetched data
      const totalCabinets = parsedInstances.length;
      const activeCabinets = parsedInstances.filter(instance => instance.status === 'active').length;
      const draftCabinets = parsedInstances.filter(instance => instance.status === 'draft').length;
      setMetrics({
        totalCabinets,
        activeCabinets,
        draftCabinets,
        totalTemplates: templatesResult.status === 'fulfilled' ? templatesResult.value.data.length : 0
      });
    } catch (error) {
      message.error('Failed to load dashboard data: ' + error.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchDashboardData();
  }, []);
  const handleDuplicate = async record => {
    const params = record.params || {};
    createForm.setFieldsValue({
      template_id: record.template_id,
      name: `${record.name} (Copy)`,
      width_mm: params.width_mm,
      height_mm: params.height_mm,
      depth_mm: params.depth_mm,
      thickness_mm: params.thickness_mm,
      shelf_count: params.shelf_count,
      door_count: params.door_count,
      material_id: params.material_id || 1
    });
    setDuplicatingFromId(record.id);
    setCreateModalVisible(true);

    // Fetch actual parts Config to detect overrides
    try {
      const partsRes = await api.get(`/cabinets/instances/${record.id}/parts`);
      const parts = partsRes.data || [];
      if (parts.length > 0) {
        const matCounts = {};
        const edgeCounts = {};
        parts.forEach(p => {
          if (p.material_id) matCounts[p.material_id] = (matCounts[p.material_id] || 0) + 1;
          if (p.edge_banding_material_id) edgeCounts[p.edge_banding_material_id] = (edgeCounts[p.edge_banding_material_id] || 0) + 1;
        });
        const bestMat = Object.keys(matCounts).reduce((a, b) => matCounts[a] > matCounts[b] ? a : b, null);
        const bestEdge = Object.keys(edgeCounts).reduce((a, b) => edgeCounts[a] > edgeCounts[b] ? a : b, null);
        if (bestMat || bestEdge) {
          createForm.setFieldsValue({
            material_id: bestMat ? Number(bestMat) : params.material_id || 1,
            edge_banding_id: bestEdge ? Number(bestEdge) : params.edge_banding_id
          });
        }
      }
    } catch (e) {
      console.warn('Failed to pre-fill duplicate defaults', e);
    }
  };
  const handleCreateCabinet = async values => {
    try {
      setCreating(true);
      await api.post(`/cabinets/instances`, {
        template_id: values.template_id || templates[0] && templates[0].id,
        name: values.name,
        source_id: duplicatingFromId,
        params: {
          width_mm: values.width_mm,
          height_mm: values.height_mm,
          depth_mm: values.depth_mm,
          thickness_mm: values.thickness_mm,
          shelf_count: values.shelf_count,
          door_count: values.door_count,
          material_id: values.material_id || 1,
          edge_banding_id: values.edge_banding_id || null
        }
      });
      message.success('Cabinet created successfully!');
      setCreateModalVisible(false);
      fetchDashboardData(); // Refresh data
    } catch (error) {
      message.error('Failed to create cabinet: ' + error.message);
    } finally {
      setCreating(false);
    }
  };

  // Phase 3: Open parts editor
  const handleOpenPartsEditor = async instance => {
    setSelectedInstance(instance);
    setPartsEditorOpen(true);
    setPartsLoading(true);
    try {
      // Parallel API calls for better performance
      const [partsRes, hwItemsRes] = await Promise.all([api.get(`/cabinets/instances/${instance.id}/parts`), api.get(`/cabinets/instances/${instance.id}/hardware`)]);
      setCabinetParts(partsRes.data || []);
      setHardwareItems(hwItemsRes.data || []);

      // Only fetch materials once and cache them
      if (!materialsLoadedRef.current) {
        const materialsRes = await api.get(`/materials?pageSize=1000`);
        const allMaterials = materialsRes.data?.data || materialsRes.data || [];

        // Filter materials for cabinet parts - only show Pre-finished Panel category
        const panelMaterials = allMaterials.filter(m => {
          const cat = (m.category_name || '').toLowerCase();
          return cat.includes('pre-finished') || cat.includes('panel') || cat.includes('board') || cat.includes('mdf') || cat.includes('plywood');
        });
        setMaterials(panelMaterials.length > 0 ? panelMaterials : allMaterials);

        // Filter edge banding materials by category_name
        const ebMaterials = allMaterials.filter(m => {
          const cat = (m.category_name || '').toLowerCase();
          const subcat = (m.subcategory_name || '').toLowerCase();
          const name = (m.name || '').toLowerCase();
          return cat.includes('edge') || cat.includes('banding') || subcat.includes('edge') || subcat.includes('banding') || name.includes('edge') || name.includes('abs') || name.includes('pvc edge');
        });
        setEdgeBandingMaterials(ebMaterials);

        // Filter hardware from materials by specific category names
        const allowedHardwareCategories = ['lighting', 'packaging materials', 'accessories', 'fasteners', 'hardware & fittings', 'miscellaneous'];
        const hwMaterials = allMaterials.filter(m => {
          const cat = (m.category_name || '').toLowerCase();
          return allowedHardwareCategories.some(allowed => cat === allowed || cat.includes(allowed));
        });
        setHardwareCatalog(hwMaterials);
        materialsLoadedRef.current = true; // Mark as loaded
        console.log('Materials cached:', allMaterials.length, 'items');
      }
    } catch (error) {
      message.error('Failed to load parts data: ' + error.message);
    } finally {
      setPartsLoading(false);
    }
  };
  const handleSavePart = async (partId, updates) => {
    try {
      await api.put(`/cabinets/parts/${partId}`, updates);
      message.success('Part updated successfully');
      // Refresh parts
      const partsRes = await api.get(`/cabinets/instances/${selectedInstance.id}/parts`);
      setCabinetParts(partsRes.data || []);
    } catch (error) {
      message.error('Failed to update part: ' + error.message);
    }
  };
  const handleAddHardware = async values => {
    try {
      await api.post(`/cabinets/instances/${selectedInstance.id}/hardware`, {
        hardware_id: values.hardware_id,
        quantity: values.quantity
      });
      message.success('Hardware added successfully');
      setAddHardwareModalOpen(false);
      // Refresh hardware list
      const hwItemsRes = await api.get(`/cabinets/instances/${selectedInstance.id}/hardware`);
      setHardwareItems(hwItemsRes.data || []);
    } catch (error) {
      message.error('Failed to add hardware: ' + error.message);
    }
  };
  const handleDelete = async id => {
    try {
      await api.delete(`/cabinets/instances/${id}`);
      message.success('Cabinet deleted successfully');
      fetchDashboardData();
    } catch (error) {
      message.error('Failed to delete cabinet: ' + error.message);
    }
  };
  const columns = useMemo(() => [{
    title: t('common.name'),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t('production.template'),
    dataIndex: 'template_id',
    key: 'template_id',
    render: templateId => {
      const template = templates.find(t => t.id === templateId);
      return template ? template.name : t('common.unknown');
    }
  }, {
    title: t('common.status'),
    dataIndex: 'status',
    key: 'status',
    render: status => {
      const color = status === 'active' ? 'green' : status === 'draft' ? 'orange' : 'blue';
      return <Tag color={color}>{status.toUpperCase()}</Tag>;
    }
  }, {
    title: t('production.title'),
    key: 'production',
    render: (_, record) => {
      const jobs = jobsByInstance[record.id] || [];
      const latest = jobs[0];
      const status = latest?.status || t('production.notScheduled');
      const color = status === 'scheduled' ? 'gold' : status === 'in_progress' ? 'blue' : status === 'completed' ? 'green' : 'default';
      return <Tag color={color}>{String(status).toUpperCase()}</Tag>;
    }
  }, {
    title: 'QC',
    key: 'qc',
    render: (_, record) => {
      const inspections = inspectionsByInstance[record.id] || [];
      const latest = inspections[0];
      const status = latest?.overall_status || 'n/a';
      const color = status === 'pass' ? 'green' : status === 'fail' ? 'red' : 'default';
      return <Tag color={color}>{String(status).toUpperCase()}</Tag>;
    }
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    render: (_, record) => {
      const jobs = jobsByInstance[record.id] || [];
      const latest = jobs[0];
      const actionItems = [{
        key: 'copy',
        label: t('production.copy'),
        icon: <CopyOutlined />,
        onClick: () => handleDuplicate(record)
      }, {
        key: 'edit',
        label: t('production.editParts'),
        icon: <EditOutlined />,
        onClick: () => handleOpenPartsEditor(record)
      }, {
        key: 'schedule',
        label: t('production.schedule'),
        onClick: () => {
          setSelectedInstance(record);
          setScheduleModalOpen(true);
        }
      }, {
        key: 'inspect',
        label: t('production.inspect'),
        onClick: () => {
          setSelectedInstance(record);
          setInspectionModalOpen(true);
        }
      }];

      // Add dynamic job actions
      if (latest && latest.status === 'scheduled') {
        actionItems.push({
          type: 'divider'
        });
        actionItems.push({
          key: 'start',
          label: t('production.startJob'),
          onClick: async () => {
            try {
              await api.put(`/production/jobs/${latest.id}/status`, {
                status: 'in_progress'
              });
              message.success(t('messages.updateSuccess'));
              fetchDashboardData();
            } catch (e) {
              message.error(t('messages.updateFailed'));
            }
          }
        });
      } else if (latest && latest.status === 'in_progress') {
        actionItems.push({
          type: 'divider'
        });
        actionItems.push({
          key: 'complete',
          label: t('production.completeJob'),
          onClick: async () => {
            try {
              await api.put(`/production/jobs/${latest.id}/status`, {
                status: 'completed'
              });
              message.success(t('messages.updateSuccess'));
              fetchDashboardData();
            } catch (e) {
              message.error(t('messages.updateFailed'));
            }
          }
        });
      }
      return <Space>
        <Button icon={<EyeOutlined />} onClick={() => {
          setViewer3DCabinet({
            width_mm: record.width_mm || record.params?.width_mm || 600,
            height_mm: record.height_mm || record.params?.height_mm || 720,
            depth_mm: record.depth_mm || record.params?.depth_mm || 560,
            door_count: record.door_count || record.params?.door_count || 1,
            shelf_count: record.shelf_count || record.params?.shelf_count || 1,
            drawer_count: record.drawer_count || record.params?.drawer_count || 0
          });
          setViewer3DOpen(true);
        }}>
          {t('production.view3D')}
        </Button>
        <Button onClick={() => {
          setSelectedInstance(record);
          setDesignModalOpen(true);
        }}>{t('production.design')}</Button>

        <Dropdown menu={{
          items: actionItems
        }}>
          <Button>
            {t('common.actions')} <DownOutlined />
          </Button>
        </Dropdown>

        <Popconfirm title={t('production.deleteConfirm')} description={t('production.deleteDescription')} onConfirm={() => handleDelete(record.id)} okText={t('common.yes')} cancelText={t('common.no')}>
          <Button danger icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>;
    }
  }], [templates, jobsByInstance, inspectionsByInstance, API_BASE_URL, instances, t]);
  return <div style={{
    padding: '24px'
  }}>
    <Row gutter={[16, 16]} style={{
      marginBottom: '20px'
    }}>
      <Col span={6}>
        <Card>
          <Statistic title={t('production.totalCabinets')} value={metrics.totalCabinets} prefix={<DashboardOutlined />} />
        </Card>
      </Col>
      <Col span={6}>
        <Card>
          <Statistic title={t('production.activeCabinets')} value={metrics.activeCabinets} prefix={<CheckCircleOutlined style={{
            color: '#52c41a'
          }} />} />
        </Card>
      </Col>
      <Col span={6}>
        <Card>
          <Statistic title={t('production.draftCabinets')} value={metrics.draftCabinets} prefix={<CalendarOutlined style={{
            color: '#faad14'
          }} />} />
        </Card>
      </Col>
      <Col span={6}>
        <Card extra={<Button type="link" onClick={() => setTemplateManagerOpen(true)}>{t('production.manage')}</Button>}>
          <Statistic title={t('production.templates')} value={metrics.totalTemplates} prefix={<ToolOutlined />} />
        </Card>
      </Col>
    </Row>

    <Card title={t('production.cabinetInstances')} extra={<Button type="primary" icon={<PlusOutlined />} onClick={() => {
      createForm.resetFields();
      setDuplicatingFromId(null);
      setCreateModalVisible(true);
    }}>
      {t('production.createNewCabinet')}
    </Button>}>
      <Table columns={columns} dataSource={instances} rowKey="id" loading={loading} pagination={{
        pageSize: 10
      }} />
    </Card>

    <Modal title={t('production.createNewCabinet')} open={createModalVisible} onCancel={() => setCreateModalVisible(false)} footer={null}>
      <Form form={createForm} layout="vertical" onFinish={handleCreateCabinet} initialValues={{
        template_id: 1,
        width_mm: 600,
        height_mm: 720,
        depth_mm: 580,
        thickness_mm: 18,
        shelf_count: 1,
        door_count: 1
      }}>
        <Form.Item label={t('production.template')} name="template_id" rules={[{
          required: true,
          message: t('production.selectTemplate')
        }]}>
          <Select placeholder={t('production.selectTemplate')} onChange={value => {
            const template = templates.find(t => t.id === value);
            if (template) {
              // Check if template has static dimensions
              let isStatic = false;
              try {
                const schema = typeof template.params_schema === 'string' ? JSON.parse(template.params_schema) : template.params_schema || {};
                isStatic = schema.is_static === true;
              } catch (e) {
                console.warn('Failed to parse params_schema', e);
              }

              // Set static flag in state (need to add this state)
              createForm.setFieldValue('is_static_dimensions', isStatic);

              // Force re-render of dependent fields
              setDuplicatingFromId(Date.now());
            }
          }}>
            {templates.map(template => <Option key={template.id} value={template.id}>
              {template.name}
            </Option>)}
          </Select>
        </Form.Item>

        <Form.Item noStyle shouldUpdate={(prev, current) => prev.template_id !== current.template_id || prev.is_static_dimensions !== current.is_static_dimensions}>
          {({
            getFieldValue
          }) => {
            const isStatic = getFieldValue('is_static_dimensions');
            return <>
              {isStatic && <Alert type="warning" title={t('production.staticDimensions')} description={t('production.staticDimensionsDesc')} showIcon style={{
                marginBottom: 16
              }} />}

              <Form.Item name="is_static_dimensions" hidden>
                <Input />
              </Form.Item>

              <Row gutter={16}>
                <Col span={8}>
                  <Form.Item label={t('production.widthMm')} name="width_mm" rules={[{
                    required: true
                  }]}>
                    <InputNumber min={100} max={5000} style={{
                      width: '100%'
                    }} disabled={isStatic} />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item label={t('production.heightMm')} name="height_mm" rules={[{
                    required: true
                  }]}>
                    <InputNumber min={100} max={5000} style={{
                      width: '100%'
                    }} disabled={isStatic} />
                  </Form.Item>
                </Col>
                <Col span={8}>
                  <Form.Item label={t('production.depthMm')} name="depth_mm" rules={[{
                    required: true
                  }]}>
                    <InputNumber min={100} max={5000} style={{
                      width: '100%'
                    }} disabled={isStatic} />
                  </Form.Item>
                </Col>
              </Row>
            </>;
          }}
        </Form.Item>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item label={t('production.materialId')} name="material_id" rules={[{
              required: true
            }]}>
              <InputNumber min={1} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label={t('production.edgeBandingId')} name="edge_banding_id">
              <InputNumber min={1} style={{
                width: '100%'
              }} placeholder={t('common.optional')} />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col span={8}>
            <Form.Item label={t('production.thicknessMm')} name="thickness_mm" rules={[{
              required: true
            }]}>
              <InputNumber min={15} max={25} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item label={t('production.shelfCount')} name="shelf_count" rules={[{
              required: true
            }]}>
              <InputNumber min={0} max={5} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item label={t('production.doorCount')} name="door_count" rules={[{
              required: true
            }]}>
              <InputNumber min={1} max={3} style={{
                width: '100%'
              }} />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit" loading={creating}>
              {t('production.createCabinet')}
            </Button>
            <Button onClick={() => setCreateModalVisible(false)}>
              {t('common.cancel')}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    <Modal title={`Design & Optimize${selectedInstance ? `: ${selectedInstance.name}` : ''}`} open={designModalOpen} onCancel={() => setDesignModalOpen(false)} footer={null} width={800} forceRender destroyOnHidden>
      {selectedInstance && <>
        <Form layout="vertical" initialValues={{
          margin: 25,
          sheet_width_mm: 2440,
          sheet_height_mm: 1220,
          kerf: 3,
          algorithm: 'guillotine',
          use_net_size: true,
          ...JSON.parse(localStorage.getItem('nesting_settings') || '{}')
        }} onFinish={async values => {
          try {
            // Save settings
            localStorage.setItem('nesting_settings', JSON.stringify(values));

            // 1. Get Price Breakdown
            const priceRes = await api.post(`/cabinets/instances/${selectedInstance.id}/price`, {
              params: selectedInstance.params // Re-send params for preview
            });

            // 2. Submit Nesting
            const nestingRes = await api.post(`/cabinets/instances/${selectedInstance.id}/submit-nesting`, {
              sheet_width_mm: Number(values.sheet_width_mm ?? 2440),
              sheet_height_mm: Number(values.sheet_height_mm ?? 1220),
              algorithm: values.algorithm,
              use_net_size: values.use_net_size
            });
            setDesignResult({
              price: priceRes.data,
              nesting: nestingRes.data
            });
            message.success('Optimization completed');
          } catch (e) {
            message.error('Failed to optimize: ' + e.message);
          }
        }}>
          <Row gutter={16}>
            <Col span={6}>
              <Form.Item label={t("auto.profit_margin")} name="margin">
                <InputNumber min={0} max={100} style={{
                  width: '100%'
                }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t("auto.sheet_width_mm")} name="sheet_width_mm">
                <InputNumber min={100} max={5000} style={{
                  width: '100%'
                }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t("auto.sheet_height_mm")} name="sheet_height_mm">
                <InputNumber min={100} max={5000} style={{
                  width: '100%'
                }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t("auto.kerf_mm")} name="kerf">
                <InputNumber min={0} max={10} style={{
                  width: '100%'
                }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label={t("auto.algorithm")} name="algorithm">
                <Select>
                  <Select.Option value="guillotine">{t("auto.guillotine_best_area")}</Select.Option>
                  <Select.Option value="maxrects">{t("auto.maximal_rectangles_best_fit")}</Select.Option>
                  <Select.Option value="skyline">{t("auto.skyline_irregular_sizes")}</Select.Option>
                  <Select.Option value="ffd">{t("auto.first_fit_decreasing_fast")}</Select.Option>
                  <Select.Option value="genetic">{t("auto.genetic_algorithm_best_quality")}</Select.Option>
                  <Select.Option value="simulated_annealing">{t("auto.simulated_annealing_optimal")}</Select.Option>
                </Select>
              </Form.Item>
            </Col>

            <Col span={6}>
              <Form.Item label={t("auto.edge_banding")} name="use_net_size" valuePropName="checked">
                <Checkbox>{t("auto.use_net_size")}</Checkbox>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">{t("auto.run_optimization")}</Button>
              <Button onClick={async () => {
                try {
                  setComparing(true);
                  setComparisonResult(null);
                  const res = await api.post(`/cabinets/instances/${selectedInstance.id}/compare-algorithms`, {
                    sheet_width_mm: 2440,
                    sheet_height_mm: 1220
                  });
                  setComparisonResult(res.data);
                  message.success('Comparison complete!');
                } catch (e) {
                  message.error('Comparison failed: ' + e.message);
                } finally {
                  setComparing(false);
                }
              }} loading={comparing}>{t("auto.compare_all_algorithms")}</Button>
              <Button onClick={() => setDesignModalOpen(false)}>{t("auto.close")}</Button>
            </Space>
          </Form.Item>
        </Form>

        {comparisonResult && <div style={{
          marginTop: 24,
          background: '#f0f5ff',
          padding: 16,
          borderRadius: 8
        }}>
          <h3>{t("auto.algorithm_comparison")}</h3>
          <p><strong>{t("auto.recommended")}</strong> {comparisonResult.recommended_name} ({comparisonResult.recommended_waste_pct?.toFixed(1)}{t("auto._waste")}</p>
          <Table size="small" pagination={false} dataSource={Object.entries(comparisonResult.comparison || {}).map(([key, val]) => ({
            key,
            algorithm: val.name,
            sheets: val.sheets,
            waste: val.waste_pct?.toFixed(1) + '%',
            area: val.used_area_m2?.toFixed(2) + ' m²',
            isRecommended: key === comparisonResult.recommended
          }))} columns={[{
            title: t("auto.algorithm"),
            dataIndex: 'algorithm',
            key: 'algorithm',
            render: (text, record) => record.isRecommended ? (
              <strong style={{ color: '#52c41a' }}>{text} ✓</strong>
            ) : text
          }, {
            title: t("auto.sheets"),
            dataIndex: 'sheets',
            key: 'sheets'
          }, {
            title: t("auto.waste"),
            dataIndex: 'waste',
            key: 'waste'
          }, {
            title: t("auto.used_area"),
            dataIndex: 'area',
            key: 'area'
          }, {
            title: t("auto.action"),
            key: 'action',
            render: (_, record) => {
              return <Button size="small" onClick={() => {
                const fullRes = comparisonResult.comparison[record.key]?.fullResult;
                if (fullRes) {
                  setDesignResult({
                    price: designResult?.price || {},
                    nesting: {
                      result: fullRes
                    }
                  });
                }
              }}>{t("auto.use_this")}</Button>;
            }
          }]} />
        </div>}
      </>}

      {designResult && <div style={{
        marginTop: 24
      }}>
        <Row gutter={24}>
          <Col span={10}>
            <h3>{t("auto.cost_breakdown")}</h3>
            <div style={{
              background: '#f5f5f5',
              padding: 16,
              borderRadius: 8
            }}>
              <p><strong>{t("auto.material_1")}</strong> ${designResult.price.breakdown?.material}</p>
              <p><strong>{t("auto.edge_banding_1")}</strong> ${designResult.price.breakdown?.edge_banding}</p>
              <p><strong>{t("auto.hardware")}</strong> ${designResult.price.breakdown?.hardware}</p>
              <p><strong>{t("auto.labor_1")}</strong> ${designResult.price.breakdown?.labor}</p>
              <p><strong>{t("auto.overhead_1")}</strong> ${designResult.price.breakdown?.overhead}</p>
              <p><strong>{t("auto.profit")}</strong> ${designResult.price.breakdown?.profit}</p>
              <div style={{
                borderTop: '1px solid #d9d9d9',
                marginTop: 8,
                paddingTop: 8
              }}>
                <p style={{
                  fontSize: 16
                }}><strong>{t("auto.final_price")}{designResult.price.final_price}</strong></p>
              </div>
            </div>
          </Col>
          <Col span={14}>
            <h3>{t("auto.nesting_result")}</h3>
            <div style={{
              marginBottom: 8
            }}>
              <span>{t("auto.sheets")}{designResult.nesting.result?.stats?.total_sheets}</span>
              <span style={{
                marginLeft: 16
              }}>{t("auto.waste")}{designResult.nesting.result?.stats?.waste_pct?.toFixed(1)}%</span>
            </div>
            <div style={{
              maxHeight: 400,
              overflowY: 'auto'
            }}>
              {designResult.nesting.result?.sheets?.map((sheet, idx) => {
                return <div key={idx} style={{
                  border: '1px solid #ccc',
                  marginBottom: 16,
                  cursor: 'pointer'
                }} title={t("auto.click_to_enlarge")} onClick={() => {
                  setZoomedSvgContent(sheet.svg);
                  setZoomModalVisible(true);
                }} dangerouslySetInnerHTML={{
                  __html: sheet.svg
                }} />;
              })}
              {/* Fallback for legacy or if sheets array missing */}
              {!designResult.nesting.result?.sheets && <div style={{
                border: '1px solid #ccc',
                overflow: 'auto',
                maxHeight: 400,
                cursor: 'pointer'
              }} title={t("auto.click_to_enlarge")} onClick={() => {
                setZoomedSvgContent(designResult.nesting.result?.svg);
                setZoomModalVisible(true);
              }} dangerouslySetInnerHTML={{
                __html: designResult.nesting.result?.svg
              }} />}
            </div>
          </Col>
        </Row>
        <div style={{
          marginTop: 16,
          borderTop: '1px solid #d9d9d9',
          paddingTop: 16
        }}>
          <Space>
            <Button type="primary" onClick={() => {
              window.open(`/cabinets/instances/${selectedInstance.id}/export-csv`, '_blank');
            }}>{t("auto.download_csv_cutting_list")}</Button>
            <Button onClick={() => {
              // Export SVG as file
              const svgContent = designResult.nesting.result?.svg;
              if (svgContent) {
                const blob = new Blob([svgContent], {
                  type: 'image/svg+xml'
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${selectedInstance.name}_nesting_layout.svg`;
                a.click();
                URL.revokeObjectURL(url);
              }
            }}>{t("auto.download_svg_layout")}</Button>
            <Button onClick={async () => {
              try {
                const response = await api.post(`/cabinets/instances/${selectedInstance.id}/export-dxf`, {
                  sheet_width_mm: 2440,
                  sheet_height_mm: 1220
                }, {
                  responseType: 'blob'
                });
                const url = URL.createObjectURL(response.data);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${selectedInstance.name}_nesting.dxf`;
                a.click();
                URL.revokeObjectURL(url);
                message.success('DXF file downloaded!');
              } catch (e) {
                message.error('DXF export failed: ' + e.message);
              }
            }}>{t("auto.download_dxf_cnc")}</Button>
            <Button onClick={async () => {
              try {
                const response = await api.post(`/cabinets/instances/${selectedInstance.id}/export-gcode`, {
                  sheet_width_mm: 2440,
                  sheet_height_mm: 1220,
                  cutDepth: 18,
                  toolDiameter: 6
                }, {
                  responseType: 'blob'
                });
                const url = URL.createObjectURL(response.data);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${selectedInstance.name}_toolpath.nc`;
                a.click();
                URL.revokeObjectURL(url);
                message.success('G-Code file downloaded!');
              } catch (e) {
                message.error('G-Code export failed: ' + e.message);
              }
            }}>{t("auto.download_g_code_cnc")}</Button>
          </Space>
        </div>
      </div>}

      <Modal title={t("auto.nesting_layout_enlarged")} open={zoomModalVisible} onCancel={() => setZoomModalVisible(false)} width="100vw" style={{
        top: 0,
        margin: 0,
        padding: 0,
        maxWidth: '100vw'
      }} styles={{
        body: {
          height: 'calc(100vh - 55px)',
          padding: 0,
          overflow: 'hidden',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center'
        }
      }} footer={null}>
        <div style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center'
        }} dangerouslySetInnerHTML={{
          // Inject logic to make SVG responsive: remove width/height attrs and set style
          __html: (zoomedSvgContent || designResult?.nesting?.result?.svg)?.replace(/width="[^"]*"/, 'width="100%"').replace(/height="[^"]*"/, 'height="100%"')
        }} />
      </Modal>
    </Modal>

    <Modal title={`Schedule Production${selectedInstance ? `: ${selectedInstance.name}` : ''}`} open={scheduleModalOpen} onCancel={() => setScheduleModalOpen(false)} footer={null}>
      <Form layout="vertical" onFinish={async values => {
        try {
          await api.post(`/production/jobs`, {
            cabinet_instance_id: selectedInstance.id,
            scheduled_start: values.scheduled_start || new Date().toISOString(),
            scheduled_end: values.scheduled_end || null,
            status: 'scheduled',
            notes: values.notes || ''
          });
          message.success('Production job scheduled');
          setScheduleModalOpen(false);
          fetchDashboardData();
        } catch (e) {
          message.error('Failed to schedule job: ' + e.message);
        }
      }}>
        <Form.Item label={t("auto.start_iso")} name="scheduled_start">
          <Input placeholder={new Date().toISOString()} />
        </Form.Item>
        <Form.Item label={t("auto.end_iso")} name="scheduled_end">
          <Input placeholder={t("auto.optional")} />
        </Form.Item>
        <Form.Item label={t("auto.notes")} name="notes">
          <Input placeholder={t("auto.optional")} />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">{t("auto.schedule")}</Button>
            <Button onClick={() => setScheduleModalOpen(false)}>{t("auto.cancel")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    <Modal title={`Record Inspection${selectedInstance ? `: ${selectedInstance.name}` : ''}`} open={inspectionModalOpen} onCancel={() => setInspectionModalOpen(false)} footer={null}>
      <Form layout="vertical" onFinish={async values => {
        try {
          await api.post(`/quality/inspections`, {
            cabinet_instance_id: selectedInstance.id,
            inspector: values.inspector || 'Inspector',
            checklist: values.checklist || [],
            overall_status: values.overall_status || 'pass',
            pass_rate: values.pass_rate != null ? Number(values.pass_rate) : 100,
            notes: values.notes || ''
          });
          message.success('Inspection recorded');
          setInspectionModalOpen(false);
          fetchDashboardData();
        } catch (e) {
          message.error('Failed to record inspection: ' + e.message);
        }
      }}>
        <Form.Item label={t("auto.inspector")} name="inspector">
          <Input />
        </Form.Item>
        <Form.Item label={t("auto.status")} name="overall_status">
          <Select>
            <Option value="pass">{t("auto.pass")}</Option>
            <Option value="fail">{t("auto.fail")}</Option>
          </Select>
        </Form.Item>
        <Form.Item label={t("auto.pass_rate")} name="pass_rate">
          <InputNumber min={0} max={100} style={{
            width: '100%'
          }} />
        </Form.Item>
        <Form.Item label={t("auto.notes")} name="notes">
          <Input />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">{t("auto.save")}</Button>
            <Button onClick={() => setInspectionModalOpen(false)}>{t("auto.cancel")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* Phase 3: Parts Editor Modal */}
    <Modal title={`Edit Cabinet Parts: ${selectedInstance?.name || ''}`} open={partsEditorOpen} onCancel={() => setPartsEditorOpen(false)} footer={null} width={1200}>
      <Tabs defaultActiveKey="parts" items={[{
        key: 'parts',
        label: t("auto.parts"),
        children: <Table dataSource={cabinetParts} loading={partsLoading} rowKey="id" pagination={false} columns={[{
          title: t("auto.part"),
          dataIndex: 'part_type',
          key: 'part_type',
          width: 120
        }, {
          title: t("auto.dimensions_mm"),
          key: 'dims',
          width: 150,
          render: (_, record) => `${record.width_mm} × ${record.height_mm} × ${record.thickness_mm}`
        }, {
          title: t("auto.material"),
          dataIndex: 'material_id',
          key: 'material',
          width: 200,
          render: (materialId, record) => <Select key={`mat-${record.id}-${materialId || 'none'}`} style={{
            width: '100%'
          }} value={materialId} onChange={value => handleSavePart(record.id, {
            material_id: value
          })} getPopupContainer={trigger => trigger.parentNode}>
            {materials.map(m => <Option key={m.id} value={m.id}>{m.name} - ${m.current_cost}</Option>)}
          </Select>
        }, {
          title: t("auto.edge_banding"),
          key: 'edges',
          width: 250,
          render: (_, record) => {
            return <Space orientation="vertical" style={{
              width: '100%'
            }}>
              <Select key={`edge-${record.id}-${record.edge_banding_material_id || 'none'}`} placeholder={t("auto.select_edge_material")} style={{
                width: '100%'
              }} value={record.edge_banding_material_id} onChange={value => handleSavePart(record.id, {
                edge_banding_material_id: value
              })} allowClear getPopupContainer={trigger => trigger.parentNode} notFoundContent={edgeBandingMaterials.length === 0 ? "No edge materials found. Add materials with 'Edge' or 'Banding' in category/name." : null}>
                {edgeBandingMaterials.map(eb => <Option key={eb.id} value={eb.id}>{eb.name} - ${eb.current_cost || 0}</Option>)}
              </Select>
              <Checkbox.Group value={[record.edge_top && 'top', record.edge_bottom && 'bottom', record.edge_left && 'left', record.edge_right && 'right'].filter(Boolean)} onChange={checked => {
                handleSavePart(record.id, {
                  edge_top: checked.includes('top'),
                  edge_bottom: checked.includes('bottom'),
                  edge_left: checked.includes('left'),
                  edge_right: checked.includes('right')
                });
              }}>
                <Space>
                  <Checkbox value="top">{t("auto.t")}</Checkbox>
                  <Checkbox value="bottom">{t("auto.b")}</Checkbox>
                  <Checkbox value="left">{t("auto.l_1")}</Checkbox>
                  <Checkbox value="right">{t("auto.r")}</Checkbox>
                </Space>
              </Checkbox.Group>
            </Space>;
          }
        }, {
          title: t("auto.grain"),
          dataIndex: 'grain_direction',
          key: 'grain',
          width: 150,
          render: (grain, record) => {
            return <Select key={`grain-${record.id}-${grain || 'none'}`} style={{
              width: '100%'
            }} value={grain || 'none'} onChange={value => handleSavePart(record.id, {
              grain_direction: value
            })} getPopupContainer={trigger => trigger.parentNode}>
              <Option value="horizontal">{t("auto.horizontal")}</Option>
              <Option value="vertical">{t("auto.vertical")}</Option>
              <Option value="none">{t("auto.none")}</Option>
            </Select>;
          }
        }]} />
      }, {
        key: 'hardware',
        label: t("auto.hardware"),
        children: <>
          <div style={{
            marginBottom: 16
          }}>
            <Button type="primary" onClick={() => setAddHardwareModalOpen(true)}>{t("auto.add_hardware")}</Button>
          </div>
          <Table dataSource={hardwareItems} loading={partsLoading} rowKey="id" pagination={false} columns={[{
            title: t("auto.hardware"),
            dataIndex: 'hardware_id',
            key: 'hardware',
            render: hwId => {
              const hw = hardwareCatalog.find(h => h.id === hwId);
              return hw ? hw.name : hwId;
            }
          }, {
            title: t("auto.type"),
            key: 'type',
            render: (_, record) => {
              const hw = hardwareCatalog.find(h => h.id === record.hardware_id);
              return hw ? hw.category_name || hw.subcategory_name || '-' : '-';
            }
          }, {
            title: t("auto.quantity"),
            dataIndex: 'quantity',
            key: 'quantity',
            render: (qty, record) => <InputNumber min={1} value={qty} onChange={value => {
              api.put(`/cabinets/hardware-items/${record.id}`, {
                quantity: value
              }).then(() => message.success('Quantity updated')).catch(e => message.error('Failed to update: ' + e.message));
            }} />
          }, {
            title: t("auto.unit_price"),
            key: 'unit_price',
            render: (_, record) => {
              const hw = hardwareCatalog.find(h => h.id === record.hardware_id);
              return hw ? `$${hw.current_cost || 0}` : '-';
            }
          }, {
            title: t("auto.total"),
            key: 'total',
            render: (_, record) => {
              const hw = hardwareCatalog.find(h => h.id === record.hardware_id);
              const price = hw ? hw.current_cost || 0 : 0;
              return hw ? `$${(price * record.quantity).toFixed(2)}` : '-';
            }
          }, {
            title: t("auto.shape"),
            key: 'shape',
            width: 100,
            render: (_, record) => {
              return record.shape_data && record.shape_data.length > 0 ? <Button size="small" icon={<EyeOutlined />} onClick={() => {
                setSelectedShapePart(record);
                setShapeModalVisible(true);
              }}>{t("auto.view")}</Button> : <span style={{
                color: '#ccc'
              }}>{t("auto.rectangular")}</span>;
            }
          }, {
            title: t("auto.actions"),
            key: 'actions',
            width: 100,
            render: (_, record) => {
              return <Space>
                <Popconfirm title={t("auto.delete_hardware_item")} description={t("auto.are_you_sure_you_want_to_remov")} onConfirm={async () => {
                  try {
                    await api.delete(`/cabinets/hardware-items/${record.id}`);
                    message.success('Hardware item deleted');
                    // Refresh hardware list
                    const hwItemsRes = await api.get(`/cabinets/instances/${selectedInstance.id}/hardware`);
                    setHardwareItems(hwItemsRes.data || []);
                  } catch (e) {
                    message.error('Failed to delete: ' + e.message);
                  }
                }} okText={t("auto.delete")} cancelText={t("auto.cancel")} okButtonProps={{
                  danger: true
                }}>
                  <Button type="text" danger icon={<DeleteOutlined />} size="small" />
                </Popconfirm>
              </Space>;
            }
          }]} />
        </>
      }]} />
    </Modal>

    <Modal title={`Shape Preview: ${selectedShapePart?.name || 'Part'}`} open={shapeModalVisible} onCancel={() => setShapeModalVisible(false)} footer={null} width={600}>
      {selectedShapePart && selectedShapePart.shape_data && <div style={{
        padding: 20,
        textAlign: 'center'
      }}>
        <svg width="500" height="400" viewBox="0 0 1000 1000" style={{
          border: '1px solid #eee',
          background: '#fafafa'
        }}>
          {/* Simple logic to draw points - assuming flattened x,y list or array of points */}
          {/* We try to handle both 1D array [x,y,x,y] and 2D array [[x,y], [x,y]] */}
          {(() => {
            try {
              const rawData = selectedShapePart.shape_data;
              // Normalize to array of points {x,y}
              let points = [];
              if (Array.isArray(rawData[0])) {
                // It's a list of contours, take the first one for now
                // Polyboard often gives [ [1,2,3,4,5...] ]
                const contour = rawData[0];
                for (let i = 0; i < contour.length; i += 2) {
                  points.push({
                    x: contour[i],
                    y: contour[i + 1]
                  });
                }
              }
              if (points.length < 2) return <text x="20" y="50" fill="red">{t("auto.invalid_shape_data")}</text>;

              // Find bounds to scale
              const minX = Math.min(...points.map(p => p.x));
              const maxX = Math.max(...points.map(p => p.x));
              const minY = Math.min(...points.map(p => p.y));
              const maxY = Math.max(...points.map(p => p.y));
              const width = maxX - minX;
              const height = maxY - minY;
              const scale = Math.min(800 / width, 800 / height) || 1;

              // Create Path
              const pathData = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${50 + (p.x - minX) * scale} ${50 + (p.y - minY) * scale}`).join(' ') + ' Z';
              return <>
                <path d={pathData} fill="#e6f7ff" stroke="#1890ff" strokeWidth="2" />
                {points.map((p, i) => <circle key={i} cx={50 + (p.x - minX) * scale} cy={50 + (p.y - minY) * scale} r="3" fill="red" />)}
              </>;
            } catch (e) {
              return <text x="20" y="50" fill="red">{t("auto.error_rendering_shape")}</text>;
            }
          })()}
        </svg>
        <p>{t("auto.raw_data_points")}{JSON.stringify(selectedShapePart.shape_data).slice(0, 100)}...</p>
      </div>}
    </Modal>

    <Modal title={t("auto.add_hardware")} open={addHardwareModalOpen} onCancel={() => setAddHardwareModalOpen(false)} footer={null}>
      <Form layout="vertical" onFinish={handleAddHardware} initialValues={{
        quantity: 1
      }}>
        <Form.Item label={t("auto.select_hardware")} name="hardware_id" rules={[{
          required: true,
          message: t("auto.please_select_hardware_item")
        }]}>
          <Select ref={hardwareSelectRef} placeholder={t("auto.select_hardware")} showSearch filterOption={(input, option) => (option?.label ?? '').toLowerCase().includes(input.toLowerCase())} options={hardwareCatalog.map(hw => ({
            value: hw.id,
            label: `${hw.name} (${hw.sku || hw.brand || 'No SKU'}) - $${hw.current_cost || 0}`
          }))} getPopupContainer={trigger => trigger.parentNode} notFoundContent={hardwareCatalog.length === 0 ? "No hardware items found. Add materials in the allowed Hardware categories." : null} popupMatchSelectWidth={false} listHeight={300} onSelect={() => {
            // Use setTimeout to ensure blur happens after React render cycle
            setTimeout(() => {
              hardwareSelectRef.current?.blur();
            }, 0);
          }} />
        </Form.Item>

        <Form.Item label={t("auto.quantity")} name="quantity" rules={[{
          required: true,
          message: t("auto.please_enter_quantity")
        }]}>
          <InputNumber min={1} style={{
            width: '100%'
          }} />
        </Form.Item>

        <Form.Item>
          <Space>
            <Button type="primary" htmlType="submit">{t("auto.add_to_cabinet")}</Button>
            <Button onClick={() => setAddHardwareModalOpen(false)}>{t("auto.cancel")}</Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>

    {/* 3D Cabinet Viewer Modal */}
    <Modal title={t("auto.3d_cabinet_preview")} open={viewer3DOpen} onCancel={() => setViewer3DOpen(false)} footer={null} width={900}>
      <Suspense fallback={<div style={{
        textAlign: 'center',
        padding: 40
      }}><Spin size="large" tip="Loading 3D Viewer..."><div style={{
        padding: 50
      }} /></Spin></div>}>
        {viewer3DCabinet && <Cabinet3DViewer cabinet={viewer3DCabinet} height={500} />}
      </Suspense>
    </Modal>

    <TemplateManager open={templateManagerOpen} onClose={() => setTemplateManagerOpen(false)} API_BASE_URL={API_BASE_URL} onTemplateCreated={fetchDashboardData} />
  </div>;
};
export default ProductionDashboard;