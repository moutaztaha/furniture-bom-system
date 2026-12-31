import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Statistic, Button, Table, Tag, Space, Progress, Tabs, Modal, Form, InputNumber, Select, message } from 'antd';
import { 
  DashboardOutlined, 
  ToolOutlined, 
  BorderOutlined, 
  BookOutlined, 
  CalendarOutlined, 
  CheckCircleOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  CalculatorOutlined
} from '@ant-design/icons';
import axios from 'axios';

const { TabPane } = Tabs;
const { Option } = Select;

interface CabinetTemplate {
  id: number;
  name: string;
  description: string;
  default_params: string;
  created_at: string;
}

interface CabinetInstance {
  id: number;
  template_id: number;
  name: string;
  params: any;
  total_cost: number;
  created_at: string;
}

interface ProductionMetrics {
  totalJobs: number;
  activeJobs: number;
  completedToday: number;
  efficiency: number;
  qualityRate: number;
  stages: {
    cutting: { active: number; queued: number; capacity: number };
    edge_banding: { active: number; queued: number; capacity: number };
    assembly: { active: number; queued: number; capacity: number };
    finishing: { active: number; queued: number; capacity: number };
  };
}

const ProductionDashboard: React.FC = () => {
  const [metrics, setMetrics] = useState<ProductionMetrics | null>(null);
  const [templates, setTemplates] = useState<CabinetTemplate[]>([]);
  const [instances, setInstances] = useState<CabinetInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<CabinetTemplate | null>(null);
  const [form] = Form.useForm();

  // Fetch production metrics
  const fetchMetrics = async () => {
    try {
      const response = await axios.get('/api/dashboard');
      setMetrics(response.data);
    } catch (error) {
      console.error('Error fetching metrics:', error);
    }
  };

  // Fetch cabinet templates
  const fetchTemplates = async () => {
    try {
      const response = await axios.get('/api/cabinets/templates');
      setTemplates(response.data);
    } catch (error) {
      console.error('Error fetching templates:', error);
      message.error('Failed to load cabinet templates');
    }
  };

  // Fetch cabinet instances
  const fetchInstances = async () => {
    try {
      const response = await axios.get('/api/cabinets/instances');
      setInstances(response.data);
    } catch (error) {
      console.error('Error fetching instances:', error);
      message.error('Failed to load cabinet instances');
    }
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([
        fetchMetrics(),
        fetchTemplates(),
        fetchInstances()
      ]);
      setLoading(false);
    };

    loadData();
    
    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchMetrics, 30000);
    return () => clearInterval(interval);
  }, []);

  // Handle cabinet creation
  const handleCreateCabinet = async (values: any) => {
    try {
      const params = {
        width_mm: values.width,
        height_mm: values.height,
        depth_mm: values.depth,
        thickness_mm: values.thickness || 18,
        material_id: values.material,
        door_count: values.doorCount || 1,
        shelf_count: values.shelfCount || 1,
        door_material_id: values.doorMaterial || values.material,
        back_material_id: values.backMaterial || values.material,
        back_thickness_mm: values.backThickness || values.thickness || 18
      };

      const response = await axios.post('/api/cabinets/instances', {
        template_id: selectedTemplate?.id,
        name: values.name,
        params: params
      });

      message.success('Cabinet created successfully!');
      setModalVisible(false);
      form.resetFields();
      fetchInstances();
    } catch (error) {
      console.error('Error creating cabinet:', error);
      message.error('Failed to create cabinet');
    }
  };

  // Calculate cost breakdown
  const calculateCost = async (values: any) => {
    try {
      const params = {
        width_mm: values.width,
        height_mm: values.height,
        depth_mm: values.depth,
        thickness_mm: values.thickness || 18,
        material_id: values.material,
        door_count: values.doorCount || 1,
        shelf_count: values.shelfCount || 1
      };

      const response = await axios.post('/api/cabinets/calculate', { params });
      message.info(`Estimated cost: $${response.data.total_cost.toFixed(2)}`);
    } catch (error) {
      console.error('Error calculating cost:', error);
      message.error('Failed to calculate cost');
    }
  };

  // Columns for instances table
  const instanceColumns = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: 'Template',
      dataIndex: 'template_id',
      key: 'template_id',
      render: (id: number) => templates.find(t => t.id === id)?.name || 'Unknown',
    },
    {
      title: 'Dimensions',
      dataIndex: 'params',
      key: 'dimensions',
      render: (params: any) => {
        const p = typeof params === 'string' ? JSON.parse(params) : params;
        return `${p.width_mm}×${p.height_mm}×${p.depth_mm}mm`;
      },
    },
    {
      title: 'Total Cost',
      dataIndex: 'total_cost',
      key: 'total_cost',
      render: (cost: number) => `$${cost?.toFixed(2) || '0.00'}`,
    },
    {
      title: 'Created',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (date: string) => new Date(date).toLocaleDateString(),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: CabinetInstance) => (
        <Space size="small">
          <Button size="small" icon={<EditOutlined />}>Edit</Button>
          <Button size="small" danger icon={<DeleteOutlined />}>Delete</Button>
        </Space>
      ),
    },
  ];

  if (loading) {
    return <div style={{ textAlign: 'center', padding: '50px' }}>Loading production dashboard...</div>;
  }

  return (
    <div style={{ padding: '24px' }}>
      <Row gutter={[16, 16]}>
        <Col span={24}>
          <h1><DashboardOutlined /> Production Dashboard</h1>
          <p>Real-time cabinet manufacturing metrics and parametric design system</p>
        </Col>
      </Row>

      {/* Production Metrics */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Total Jobs"
              value={metrics?.totalJobs || 0}
              prefix={<CalendarOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Active Jobs"
              value={metrics?.activeJobs || 0}
              prefix={<ToolOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Completed Today"
              value={metrics?.completedToday || 0}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Efficiency"
              value={metrics?.efficiency || 0}
              suffix="%"
              prefix={<DashboardOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {/* Production Stages */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col span={24}>
          <Card title="Production Stages">
            <Row gutter={[16, 16]}>
              {metrics?.stages && Object.entries(metrics.stages).map(([stage, data]) => (
                <Col xs={24} sm={12} md={6} key={stage}>
                  <div style={{ textAlign: 'center' }}>
                    <h4>{stage.replace('_', ' ').toUpperCase()}</h4>
                    <Progress
                      percent={Math.round((data.active / data.capacity) * 100)}
                      status="active"
                      strokeColor={data.active > data.capacity * 0.8 ? '#ff4d4f' : '#52c41a'}
                    />
                    <p>Active: {data.active} | Queued: {data.queued}</p>
                  </div>
                </Col>
              ))}
            </Row>
          </Card>
        </Col>
      </Row>

      {/* Cabinet Parametric System */}
      <Tabs defaultActiveKey="templates">
        <TabPane
          tab={
            <span>
              <BookOutlined />
              Cabinet Templates
            </span>
          }
          key="templates"
        >
          <Row gutter={[16, 16]}>
            <Col span={24}>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => setModalVisible(true)}
              >
                Create New Cabinet
              </Button>
            </Col>
            {templates.map((template) => (
              <Col xs={24} sm={12} md={8} key={template.id}>
                <Card
                  title={template.name}
                  actions={[
                    <Button
                      type="primary"
                      size="small"
                      onClick={() => {
                        setSelectedTemplate(template);
                        setModalVisible(true);
                      }}
                    >
                      Use Template
                    </Button>
                  ]}
                >
                  <p>{template.description}</p>
                  <small>Created: {new Date(template.created_at).toLocaleDateString()}</small>
                </Card>
              </Col>
            ))}
          </Row>
        </TabPane>

        <TabPane
          tab={
            <span>
              <ToolOutlined />
              Active Cabinets
            </span>
          }
          key="instances"
        >
          <Table
            columns={instanceColumns}
            dataSource={instances}
            rowKey="id"
            loading={loading}
            pagination={{ pageSize: 10 }}
          />
        </TabPane>

        <TabPane
          tab={
            <span>
              <BorderOutlined />
              Hardware & Materials
            </span>
          }
              key="hardware"
        >
          <Row gutter={[16, 16]}>
            <Col span={12}>
              <Card title="Hardware Management">
                <p>Automatic hardware calculation based on cabinet parameters</p>
                <ul>
                  <li>Hinges, handles, and connectors</li>
                  <li>Inventory tracking</li>
                  <li>Supplier management</li>
                </ul>
                <Button type="primary" href="/hardware">Manage Hardware</Button>
              </Card>
            </Col>
            <Col span={12}>
              <Card title="Edge Banding">
                <p>Optimized edge banding calculation and cutting patterns</p>
                <ul>
                  <li>Material waste reduction</li>
                  <li>Cutting optimization</li>
                  <li>Cost calculation</li>
                </ul>
                <Button type="primary" href="/edge-banding">Manage Edge Banding</Button>
              </Card>
            </Col>
          </Row>
        </TabPane>

        <TabPane
          tab={
            <span>
              <BookOutlined />
              Assembly Instructions
            </span>
          }
          key="assembly"
        >
          <Row gutter={[16, 16]}>
            <Col span={24}>
              <Card title="Assembly Instructions Generator">
                <p>Generate step-by-step assembly instructions for any cabinet</p>
                <ul>
                  <li>3D visualizations</li>
                  <li>Hardware requirements</li>
                  <li>Quality checkpoints</li>
                </ul>
                <Button type="primary" href="/assembly-instructions">Generate Instructions</Button>
              </Card>
            </Col>
          </Row>
        </TabPane>
      </Tabs>

      {/* Create Cabinet Modal */}
      <Modal
        title="Create New Cabinet"
        visible={modalVisible}
        onCancel={() => setModalVisible(false)}
        footer={null}
        width={800}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleCreateCabinet}
        >
          <Row gutter={[16, 16]}>
            <Col span={12}>
              <Form.Item
                name="name"
                label="Cabinet Name"
                rules={[{ required: true, message: 'Please enter cabinet name' }]}
              >
                <Input placeholder="e.g., Kitchen Base Cabinet" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="template"
                label="Template"
                initialValue={selectedTemplate?.id}
              >
                <Select placeholder="Select template" disabled={!selectedTemplate}>
                  {templates.map((template) => (
                    <Option key={template.id} value={template.id}>
                      {template.name}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col span={8}>
              <Form.Item
                name="width"
                label="Width (mm)"
                rules={[{ required: true, message: 'Please enter width' }]}
                initialValue={600}
              >
                <InputNumber min={100} max={2000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="height"
                label="Height (mm)"
                rules={[{ required: true, message: 'Please enter height' }]}
                initialValue={720}
              >
                <InputNumber min={100} max={2500} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="depth"
                label="Depth (mm)"
                rules={[{ required: true, message: 'Please enter depth' }]}
                initialValue={560}
              >
                <InputNumber min={100} max={1000} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col span={8}>
              <Form.Item
                name="thickness"
                label="Thickness (mm)"
                initialValue={18}
              >
                <InputNumber min={12} max={50} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="doorCount"
                label="Door Count"
                initialValue={2}
              >
                <InputNumber min={0} max={6} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="shelfCount"
                label="Shelf Count"
                initialValue={3}
              >
                <InputNumber min={0} max={10} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col span={12}>
              <Form.Item
                name="material"
                label="Material"
                initialValue={1}
              >
                <Select placeholder="Select material">
                  <Option value={1}>Melamine White</Option>
                  <Option value={2}>Melamine Oak</Option>
                  <Option value={3}>Plywood Birch</Option>
                  <Option value={4}>MDF</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="doorMaterial"
                label="Door Material"
              >
                <Select placeholder="Select door material">
                  <Option value={1}>Same as cabinet</Option>
                  <Option value={5}>Solid Oak</Option>
                  <Option value={6}>Painted MDF</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                Create Cabinet
              </Button>
              <Button onClick={() => calculateCost(form.getFieldsValue())}>
                <CalculatorOutlined /> Calculate Cost
              </Button>
              <Button onClick={() => setModalVisible(false)}>
                Cancel
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default ProductionDashboard;