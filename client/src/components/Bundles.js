/**
 * Product Bundles Management Component
 * Handles creating and managing product bundles/sets
 */

import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, Select, Space, Tooltip, Tag, Typography, Card, Row, Col, Divider, message, Popconfirm, Upload, Image, Checkbox, Radio } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ShoppingCartOutlined, UploadOutlined, FileTextOutlined, DownloadOutlined } from '@ant-design/icons';
import { useLocalization } from '../context/LocalizationContext';
const {
  Title,
  Text
} = Typography;
const {
  TextArea
} = Input;
const {
  Option
} = Select;
const Bundles = () => {
  const {
    t
  } = useLocalization();
  // State management
  const [bundles, setBundles] = useState([]);
  const [bomModels, setBomModels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [detailsModalVisible, setDetailsModalVisible] = useState(false);
  const [editingBundle, setEditingBundle] = useState(null);
  const [selectedBundle, setSelectedBundle] = useState(null);
  const [form] = Form.useForm();
  const [bundleItems, setBundleItems] = useState([]);
  const [imagePreviewVisible, setImagePreviewVisible] = useState(false);
  const [previewImage, setPreviewImage] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');
  const [uploadedImagePath, setUploadedImagePath] = useState('');

  // CSV Export state
  const [csvExportModalVisible, setCsvExportModalVisible] = useState(false);
  const [csvExportForm] = Form.useForm();
  const [csvExportSettings, setCsvExportSettings] = useState({
    includeHeaders: true,
    includeDescription: true,
    includeBundleType: true,
    includeItems: true,
    includeDiscount: true,
    includeCostAnalysis: true,
    delimiter: 'comma',
    encoding: 'utf8',
    dateFormat: 'YYYY-MM-DD'
  });
  const [currentExportBundle, setCurrentExportBundle] = useState(null);
  const [isBulkExport, setIsBulkExport] = useState(false);

  // Load data on component mount
  useEffect(() => {
    fetchBundles();
    fetchBomModels();
  }, []);

  // Fetch all bundles
  const fetchBundles = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/bundles');
      if (response.ok) {
        const data = await response.json();
        setBundles(data);
      } else {
        message.error('Failed to fetch bundles');
      }
    } catch (error) {
      console.error('Error fetching bundles:', error);
      message.error('Failed to fetch bundles');
    } finally {
      setLoading(false);
    }
  };

  // Fetch all BOM models for bundle creation
  const fetchBomModels = async () => {
    try {
      const response = await fetch('/api/boms');
      if (response.ok) {
        const data = await response.json();
        // API returns { data: [...], pagination: {...} } for /api/boms
        const list = Array.isArray(data) ? data : data && Array.isArray(data.data) ? data.data : [];
        setBomModels(list);
      } else {
        console.error('Failed to fetch BOM models:', response.status);
        setBomModels([]);
      }
    } catch (error) {
      console.error('Error fetching BOM models:', error);
      setBomModels([]);
    }
  };

  // Handle create/edit bundle
  const handleSubmit = async values => {
    try {
      const bundleData = {
        ...values,
        image_url: uploadedImagePath || values.image_url,
        items: bundleItems.map(item => ({
          bom_model_id: item.bom_model_id,
          quantity: item.quantity,
          notes: item.notes
        }))
      };
      const url = editingBundle ? `/api/bundles/${editingBundle.id}` : '/api/bundles';
      const method = editingBundle ? 'PUT' : 'POST';
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(bundleData)
      });
      if (response.ok) {
        message.success(`Bundle ${editingBundle ? 'updated' : 'created'} successfully`);
        setModalVisible(false);
        setEditingBundle(null);
        setBundleItems([]);
        setUploadedImagePath('');
        form.resetFields();
        fetchBundles();
      } else {
        const error = await response.json();
        message.error(error.error || 'Failed to save bundle');
      }
    } catch (error) {
      console.error('Error saving bundle:', error);
      message.error('Failed to save bundle');
    }
  };

  // Handle delete bundle
  const handleDelete = async bundleId => {
    try {
      const response = await fetch(`/api/bundles/${bundleId}`, {
        method: 'DELETE'
      });
      if (response.ok) {
        message.success('Bundle deleted successfully');
        fetchBundles();
      } else {
        message.error('Failed to delete bundle');
      }
    } catch (error) {
      console.error('Error deleting bundle:', error);
      message.error('Failed to delete bundle');
    }
  };

  // Handle view bundle details
  const handleViewDetails = async bundle => {
    try {
      const response = await fetch(`/api/bundles/${bundle.id}`);
      if (response.ok) {
        const data = await response.json();
        setSelectedBundle(data);
        setDetailsModalVisible(true);
      } else {
        message.error('Failed to fetch bundle details');
      }
    } catch (error) {
      console.error('Error fetching bundle details:', error);
      message.error('Failed to fetch bundle details');
    }
  };

  // Handle edit bundle
  const handleEdit = bundle => {
    setEditingBundle(bundle);
    form.setFieldsValue({
      name: bundle.name,
      description: bundle.description,
      bundle_type: bundle.bundle_type,
      image_url: bundle.image_url,
      base_price: bundle.base_price,
      discount_percentage: bundle.discount_percentage
    });
    setUploadedImagePath(bundle.image_url || '');
    setBundleItems([]);
    setModalVisible(true);
  };

  // Handle add bundle item
  const handleAddBundleItem = () => {
    setBundleItems([...bundleItems, {
      id: Date.now(),
      bom_model_id: null,
      quantity: 1,
      notes: ''
    }]);
  };

  // Handle remove bundle item
  const handleRemoveBundleItem = itemId => {
    setBundleItems(bundleItems.filter(item => item.id !== itemId));
  };

  // Handle bundle item change
  const handleBundleItemChange = (itemId, field, value) => {
    setBundleItems(bundleItems.map(item => item.id === itemId ? {
      ...item,
      [field]: value
    } : item));
  };

  // Handle image preview
  const handleImagePreview = (imageUrl, title) => {
    setPreviewImage(imageUrl);
    setPreviewTitle(title);
    setImagePreviewVisible(true);
  };

  // Handle image upload
  const handleImageUpload = async file => {
    const formData = new FormData();
    formData.append('image', file);
    try {
      const response = await fetch('/api/upload/image', {
        method: 'POST',
        body: formData
      });
      if (!response.ok) {
        throw new Error('Upload failed');
      }
      const result = await response.json();
      setUploadedImagePath(result.imagePath);
      message.success('Image uploaded successfully');
      return false; // Prevent default upload behavior
    } catch (error) {
      console.error('Upload error:', error);
      message.error('Failed to upload image');
      return false;
    }
  };

  // CSV Export Functions
  const handleCsvExportSettings = (bundle = null, isBulk = false) => {
    setCurrentExportBundle(bundle);
    setIsBulkExport(isBulk);
    setCsvExportModalVisible(true);
    csvExportForm.setFieldsValue(csvExportSettings);
  };
  const handleCsvExportSubmit = values => {
    setCsvExportSettings(values);
    setCsvExportModalVisible(false);
    if (isBulkExport) {
      handleBulkExportToCSV(values);
    } else {
      handleExportToCSV(currentExportBundle, values);
    }
  };
  const handleExportToCSV = async (bundle, settings = csvExportSettings) => {
    try {
      // Fetch detailed bundle data with items
      const response = await fetch(`/api/bundles/${bundle.id}`);
      if (!response.ok) {
        throw new Error('Failed to fetch bundle details');
      }
      const bundleData = await response.json();

      // Prepare CSV data
      const csvData = [];

      // Add headers if enabled
      if (settings.includeHeaders) {
        const headers = ['Bundle Name'];
        if (settings.includeDescription) headers.push('Description');
        if (settings.includeBundleType) headers.push('Bundle Type');
        if (settings.includeDiscount) headers.push('Discount %');
        if (settings.includeItems) {
          headers.push('Item Name', 'Item Quantity', 'Item Cost', 'Item Total');
        }
        if (settings.includeCostAnalysis) {
          headers.push('Total Cost', 'Discounted Cost', 'Savings');
        }
        headers.push('Created Date');
        csvData.push(headers);
      }

      // Add bundle data
      if (bundleData.items && bundleData.items.length > 0) {
        bundleData.items.forEach((item, index) => {
          const row = [];

          // Bundle info (only on first row)
          if (index === 0) {
            row.push(bundleData.name);
            if (settings.includeDescription) row.push(bundleData.description || '');
            if (settings.includeBundleType) row.push(bundleData.bundle_type || '');
            if (settings.includeDiscount) row.push(bundleData.discount_percentage || 0);
          } else {
            row.push(''); // Empty bundle name for subsequent rows
            if (settings.includeDescription) row.push('');
            if (settings.includeBundleType) row.push('');
            if (settings.includeDiscount) row.push('');
          }

          // Item data
          if (settings.includeItems) {
            row.push(item.bom_name || '');
            row.push(item.quantity || 0);
            row.push(item.bom_cost || 0);
            row.push(item.bom_cost * item.quantity || 0);
          }

          // Cost analysis (only on first row)
          if (settings.includeCostAnalysis) {
            if (index === 0) {
              row.push(bundleData.total_cost || 0);
              row.push(bundleData.discounted_cost || 0);
              row.push(bundleData.savings || 0);
            } else {
              row.push('', '', '');
            }
          }

          // Created date (only on first row)
          if (index === 0) {
            const date = new Date(bundleData.created_at);
            row.push(formatDate(date, settings.dateFormat));
          } else {
            row.push('');
          }
          csvData.push(row);
        });
      } else {
        // Bundle with no items
        const row = [bundleData.name];
        if (settings.includeDescription) row.push(bundleData.description || '');
        if (settings.includeBundleType) row.push(bundleData.bundle_type || '');
        if (settings.includeDiscount) row.push(bundleData.discount_percentage || 0);
        if (settings.includeItems) row.push('No items', '', '', '');
        if (settings.includeCostAnalysis) {
          row.push(bundleData.total_cost || 0);
          row.push(bundleData.discounted_cost || 0);
          row.push(bundleData.savings || 0);
        }
        const date = new Date(bundleData.created_at);
        row.push(formatDate(date, settings.dateFormat));
        csvData.push(row);
      }

      // Generate and download CSV
      const delimiter = getDelimiter(settings.delimiter);
      const csvContent = csvData.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(delimiter)).join('\n');
      const BOM = '\uFEFF'; // UTF-8 BOM for proper encoding
      const blob = new Blob([settings.encoding === 'utf8-bom' ? BOM + csvContent : csvContent], {
        type: 'text/csv;charset=utf-8;'
      });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `bundle_${bundleData.name.replace(/[^a-z0-9]/gi, '_')}_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      message.success('Bundle exported to CSV successfully');
    } catch (error) {
      console.error('Error exporting bundle to CSV:', error);
      message.error('Failed to export bundle to CSV');
    }
  };
  const handleBulkExportToCSV = async (settings = csvExportSettings) => {
    try {
      // Fetch all bundles with details
      const bundlePromises = bundles.map(bundle => fetch(`/api/bundles/${bundle.id}`).then(res => res.json()));
      const bundlesData = await Promise.all(bundlePromises);

      // Prepare CSV data
      const csvData = [];

      // Add headers if enabled
      if (settings.includeHeaders) {
        const headers = ['Bundle Name'];
        if (settings.includeDescription) headers.push('Description');
        if (settings.includeBundleType) headers.push('Bundle Type');
        if (settings.includeItems) headers.push('Items Count');
        if (settings.includeDiscount) headers.push('Discount %');
        if (settings.includeCostAnalysis) {
          headers.push('Total Cost', 'Discounted Cost', 'Savings');
        }
        headers.push('Created Date');
        csvData.push(headers);
      }

      // Add bundle data
      bundlesData.forEach(bundle => {
        const row = [bundle.name];
        if (settings.includeDescription) row.push(bundle.description || '');
        if (settings.includeBundleType) row.push(bundle.bundle_type || '');
        if (settings.includeItems) row.push(bundle.items ? bundle.items.length : 0);
        if (settings.includeDiscount) row.push(bundle.discount_percentage || 0);
        if (settings.includeCostAnalysis) {
          row.push(bundle.total_cost || 0);
          row.push(bundle.discounted_cost || 0);
          row.push(bundle.savings || 0);
        }
        const date = new Date(bundle.created_at);
        row.push(formatDate(date, settings.dateFormat));
        csvData.push(row);
      });

      // Add summary statistics if enabled
      if (settings.includeCostAnalysis && bundlesData.length > 0) {
        csvData.push([]); // Empty row
        csvData.push(['SUMMARY STATISTICS']);
        csvData.push(['Total Bundles', bundlesData.length]);
        const totalCost = bundlesData.reduce((sum, bundle) => sum + (bundle.total_cost || 0), 0);
        const totalDiscountedCost = bundlesData.reduce((sum, bundle) => sum + (bundle.discounted_cost || 0), 0);
        const totalSavings = bundlesData.reduce((sum, bundle) => sum + (bundle.savings || 0), 0);
        csvData.push(['Total Cost', totalCost.toFixed(2)]);
        csvData.push(['Total Discounted Cost', totalDiscountedCost.toFixed(2)]);
        csvData.push(['Total Savings', totalSavings.toFixed(2)]);
        csvData.push(['Average Cost per Bundle', (totalCost / bundlesData.length).toFixed(2)]);
      }

      // Generate and download CSV
      const delimiter = getDelimiter(settings.delimiter);
      const csvContent = csvData.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(delimiter)).join('\n');
      const BOM = '\uFEFF'; // UTF-8 BOM for proper encoding
      const blob = new Blob([settings.encoding === 'utf8-bom' ? BOM + csvContent : csvContent], {
        type: 'text/csv;charset=utf-8;'
      });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `all_bundles_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      message.success(`${bundlesData.length} bundles exported to CSV successfully`);
    } catch (error) {
      console.error('Error exporting bundles to CSV:', error);
      message.error('Failed to export bundles to CSV');
    }
  };

  // Helper functions for CSV export
  const getDelimiter = delimiterType => {
    switch (delimiterType) {
      case 'semicolon':
        return ';';
      case 'tab':
        return '\t';
      default:
        return ',';
    }
  };
  const formatDate = (date, format) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    switch (format) {
      case 'DD/MM/YYYY':
        return `${day}/${month}/${year}`;
      case 'MM/DD/YYYY':
        return `${month}/${day}/${year}`;
      case 'DD-MM-YYYY':
        return `${day}-${month}-${year}`;
      default:
        return `${year}-${month}-${day}`;
    }
  };

  // Bundle table columns
  const bundleColumns = [{
    title: t('common.view'),
    dataIndex: 'image_url',
    key: 'image_url',
    width: 80,
    render: (image_url, record) => <div style={{
      textAlign: 'center'
    }}>
          {image_url ? <img src={image_url} alt={record.name} style={{
        width: '50px',
        height: '50px',
        objectFit: 'cover',
        borderRadius: '4px',
        cursor: 'pointer',
        border: '1px solid #d9d9d9'
      }} onClick={() => handleImagePreview(image_url, record.name)} /> : <div style={{
        width: '50px',
        height: '50px',
        backgroundColor: '#f5f5f5',
        border: '1px solid #d9d9d9',
        borderRadius: '4px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#999'
      }}>
              <FileTextOutlined />
            </div>}
        </div>
  }, {
    title: t('bundles.bundleName'),
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => a.name.localeCompare(b.name),
    render: text => <Text strong>{text}</Text>
  }, {
    title: t('common.type'),
    dataIndex: 'bundle_type',
    key: 'bundle_type',
    render: type => <Tag color={type === 'bathroom_set' ? 'blue' : 'green'}>
          {type?.replace('_', ' ').toUpperCase()}
        </Tag>
  }, {
    title: t('common.description'),
    dataIndex: 'description',
    key: 'description',
    ellipsis: true,
    render: text => <Tooltip title={text}>
          <Text type="secondary">{text || 'No description'}</Text>
        </Tooltip>
  }, {
    title: t('boms.itemsCount'),
    dataIndex: 'item_count',
    key: 'item_count',
    render: count => {
      return <Tag color="blue">{count || 0}{t("auto.items")}</Tag>;
    }
  }, {
    title: t('orders.discount'),
    dataIndex: 'discount_percentage',
    key: 'discount_percentage',
    render: discount => {
      return <Tag color={discount > 0 ? 'red' : 'default'}>
          {discount || 0}{t("auto._off")}</Tag>;
    }
  }, {
    title: t('common.createdAt'),
    dataIndex: 'created_at',
    key: 'created_at',
    sorter: (a, b) => new Date(a.created_at) - new Date(b.created_at),
    render: date => new Date(date).toLocaleDateString()
  }, {
    title: t('common.actions'),
    key: 'actions',
    width: 200,
    render: (_, record) => {
      return <Space>
          <Tooltip title={t("auto.view_details")}>
            <Button type="primary" size="small" icon={<EyeOutlined />} onClick={() => handleViewDetails(record)} />
          </Tooltip>

          <Tooltip title={t("auto.edit_bundle")}>
            <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          </Tooltip>

          <Tooltip title={t("auto.export_to_csv")}>
            <Button size="small" icon={<DownloadOutlined />} onClick={() => handleCsvExportSettings(record)} />
          </Tooltip>

          <Tooltip title={t("auto.delete_bundle")}>
            <Popconfirm title={t("auto.are_you_sure_you_want_to_delet_2")} onConfirm={() => handleDelete(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
              <Button size="small" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          </Tooltip>
        </Space>;
    }
  }];
  return <div style={{
    padding: '24px'
  }}>
      <div style={{
      marginBottom: '24px',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center'
    }}>
        <Title level={2}>{t("auto.product_bundles")}</Title>
        <Space>
          <Button icon={<DownloadOutlined />} onClick={() => handleCsvExportSettings(null, true)}>{t("auto.export_all_to_csv")}</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => {
          setEditingBundle(null);
          setBundleItems([]);
          setUploadedImagePath('');
          form.resetFields();
          setModalVisible(true);
        }}>{t("auto.create_new_bundle")}</Button>
        </Space>
      </div>

      <Table columns={bundleColumns} dataSource={Array.isArray(bundles) ? bundles : []} rowKey="id" loading={loading} pagination={{
      pageSize: 10,
      showSizeChanger: true,
      showQuickJumper: true,
      showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} bundles`
    }} />

      {/* Create/Edit Bundle Modal */}
      <Modal title={editingBundle ? 'Edit Bundle' : 'Create New Bundle'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingBundle(null);
      setBundleItems([]);
      setUploadedImagePath('');
      form.resetFields();
    }} footer={null} width={800}>
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="name" label={t("auto.bundle_name")} rules={[{
              required: true,
              message: t("auto.please_enter_bundle_name")
            }]}>
                <Input placeholder={t("auto.enter_bundle_name")} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bundle_type" label={t("auto.bundle_type")} rules={[{
              required: true,
              message: t("auto.please_select_bundle_type")
            }]}>
                <Select placeholder={t("auto.select_bundle_type")}>
                  <Option value="set">{t("auto.complete_set")}</Option>
                  <Option value="bathroom_set">{t("auto.bathroom_set")}</Option>
                  <Option value="kitchen_set">{t("auto.kitchen_set")}</Option>
                  <Option value="custom">{t("auto.custom_bundle")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="description" label={t("auto.description")}>
            <TextArea rows={3} placeholder={t("auto.enter_bundle_description")} />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="base_price" label={t("auto.base_price")}>
                <InputNumber style={{
                width: '100%'
              }} placeholder="0.00" min={0} step={0.01} prefix="$" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="discount_percentage" label={t("auto.discount_percentage")}>
                <InputNumber style={{
                width: '100%'
              }} placeholder="0" min={0} max={100} suffix="%" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label={t("auto.bundle_image")}>
            <Upload name="image" listType="picture-card" className="avatar-uploader" showUploadList={false} beforeUpload={handleImageUpload}>
              {uploadedImagePath ? <img src={uploadedImagePath} alt="bundle" style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }} /> : <div>
                  <UploadOutlined />
                  <div style={{
                marginTop: 8
              }}>{t("auto.upload")}</div>
                </div>}
            </Upload>
          </Form.Item>

          <Divider>{t("auto.bundle_items")}</Divider>

          {bundleItems.map((item, index) => {
          return <Card key={item.id} size="small" style={{
            marginBottom: 8
          }}>
              <Row gutter={8} align="middle">
                <Col span={8}>
                  <Select placeholder={t("auto.select_bom_model")} value={item.bom_model_id} onChange={value => handleBundleItemChange(item.id, 'bom_model_id', value)} style={{
                  width: '100%'
                }}>
                    {bomModels.map(bom => <Option key={bom.id} value={bom.id}>{bom.name}</Option>)}
                  </Select>
                </Col>
                <Col span={4}>
                  <InputNumber placeholder={t("auto.qty")} min={1} value={item.quantity} onChange={value => handleBundleItemChange(item.id, 'quantity', value)} style={{
                  width: '100%'
                }} />
                </Col>
                <Col span={8}>
                  <Input placeholder={t("auto.notes")} value={item.notes} onChange={e => handleBundleItemChange(item.id, 'notes', e.target.value)} />
                </Col>
                <Col span={4}>
                  <Button type="text" danger onClick={() => handleRemoveBundleItem(item.id)}>{t("auto.remove")}</Button>
                </Col>
              </Row>
            </Card>;
        })}

          <Button type="dashed" onClick={handleAddBundleItem} style={{
          width: '100%',
          marginBottom: 16
        }}>
            <PlusOutlined />{t("auto.add_bundle_item")}</Button>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingBundle ? 'Update Bundle' : 'Create Bundle'}
              </Button>
              <Button onClick={() => {
              setModalVisible(false);
              setEditingBundle(null);
              setBundleItems([]);
              setUploadedImagePath('');
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Bundle Details Modal */}
      <Modal title={selectedBundle?.name} open={detailsModalVisible} onCancel={() => setDetailsModalVisible(false)} footer={[<Button key="close" onClick={() => setDetailsModalVisible(false)}>{t("auto.close")}</Button>]} width={800}>
        {selectedBundle && <div>
            <Row gutter={16}>
              <Col span={12}>
                <Card title={t("auto.bundle_information")} size="small">
                  <p><strong>{t("auto.type_1")}</strong> {selectedBundle.bundle_type?.replace('_', ' ').toUpperCase()}</p>
                  <p><strong>{t("auto.description_1")}</strong> {selectedBundle.description || 'No description'}</p>
                  <p><strong>{t("auto.discount")}</strong> {selectedBundle.discount_percentage || 0}%</p>
                  <p><strong>{t("auto.created")}</strong> {new Date(selectedBundle.created_at).toLocaleDateString()}</p>
                </Card>
              </Col>
              <Col span={12}>
                <Card title={t("auto.pricing")} size="small">
                  <p><strong>{t("auto.total_cost_1")}</strong> ${selectedBundle.total_cost?.toFixed(2) || '0.00'}</p>
                  {selectedBundle.discount_percentage > 0 && <>
                      <p><strong>{t("auto.discounted_price")}</strong> ${selectedBundle.discounted_cost?.toFixed(2) || '0.00'}</p>
                      <p><strong>{t("auto.savings")}</strong> ${selectedBundle.savings?.toFixed(2) || '0.00'}</p>
                    </>}
                </Card>
              </Col>
            </Row>

            <Divider>{t("auto.bundle_items")}</Divider>

            {selectedBundle.items && selectedBundle.items.length > 0 ? selectedBundle.items.map((item, index) => {
          return <Card key={index} size="small" style={{
            marginBottom: 8
          }}>
                  <Row>
                    <Col span={8}>
                      <Text strong>{item.bom_name}</Text>
                    </Col>
                    <Col span={4}>
                      <Tag>{t("auto.qty_1")}{item.quantity}</Tag>
                    </Col>
                    <Col span={6}>
                      <Text>{t("auto.cost")}{(item.bom_cost * item.quantity).toFixed(2)}</Text>
                    </Col>
                    <Col span={6}>
                      <Text type="secondary">{item.notes}</Text>
                    </Col>
                  </Row>
                </Card>;
        }) : <Text type="secondary">{t("auto.no_items_in_this_bundle")}</Text>}
          </div>}
      </Modal>

      {/* Image Preview Modal */}
      <Modal open={imagePreviewVisible} title={previewTitle} footer={null} onCancel={() => setImagePreviewVisible(false)} centered>
        <Image alt="Bundle preview" style={{
        width: '100%'
      }} src={previewImage} />
      </Modal>

      {/* CSV Export Settings Modal */}
      <Modal title={t("auto.csv_export_settings")} open={csvExportModalVisible} onCancel={() => setCsvExportModalVisible(false)} footer={[<Button key="cancel" onClick={() => setCsvExportModalVisible(false)}>{t("auto.cancel")}</Button>, <Button key="export" type="primary" onClick={handleCsvExportSubmit}>{t("auto.export_csv")}</Button>]} width={600}>
        <Form form={csvExportForm} layout="vertical" initialValues={csvExportSettings}>
          <Title level={4}>{t("auto.data_fields")}</Title>
          <Form.Item name="includeHeaders" valuePropName="checked">
            <Checkbox>{t("auto.include_column_headers")}</Checkbox>
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="includeDescription" valuePropName="checked">
                <Checkbox>{t("auto.description")}</Checkbox>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="includeBundleType" valuePropName="checked">
                <Checkbox>{t("auto.bundle_type")}</Checkbox>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="includeItems" valuePropName="checked">
                <Checkbox>{t("auto.items_count")}</Checkbox>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="includeDiscount" valuePropName="checked">
                <Checkbox>{t("auto.discount_1")}</Checkbox>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="includeCostAnalysis" valuePropName="checked">
            <Checkbox>{t("auto.cost_analysis")}</Checkbox>
          </Form.Item>

          <Title level={4}>{t("auto.export_options")}</Title>
          <Form.Item name="delimiter" label={t("auto.delimiter")}>
            <Radio.Group>
              <Radio value="comma">{t("auto.comma")}</Radio>
              <Radio value="semicolon">{t("auto.semicolon")}</Radio>
              <Radio value="tab">{t("auto.tab")}</Radio>
            </Radio.Group>
          </Form.Item>

          <Title level={4}>{t("auto.formatting")}</Title>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="dateFormat" label={t("auto.date_format")}>
                <Select>
                  <Option value="MM/DD/YYYY">{t("auto.mm_dd_yyyy")}</Option>
                  <Option value="DD/MM/YYYY">{t("auto.dd_mm_yyyy")}</Option>
                  <Option value="YYYY-MM-DD">{t("auto.yyyy_mm_dd")}</Option>
                  <Option value="DD-MMM-YYYY">{t("auto.dd_mmm_yyyy")}</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="encoding" label={t("auto.encoding")}>
                <Select>
                  <Option value="UTF-8">{t("auto.utf_8")}</Option>
                  <Option value="UTF-16">{t("auto.utf_16")}</Option>
                  <Option value="ASCII">{t("auto.ascii")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>;
};
export default Bundles;