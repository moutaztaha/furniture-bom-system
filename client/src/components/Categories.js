import React, { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Input, Space, Typography, message, Popconfirm, Card, Row, Col, Statistic, Tag, Tree, Select } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, FolderOutlined, FileOutlined } from '@ant-design/icons';
import { categoriesAPI } from '../services/api';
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
const Categories = () => {
  const {
    t
  } = useLocalization();
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [subcategoryModalVisible, setSubcategoryModalVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [editingSubcategory, setEditingSubcategory] = useState(null);
  const [form] = Form.useForm();
  const [subcategoryForm] = Form.useForm();
  useEffect(() => {
    loadCategories();
  }, []);
  const loadCategories = async () => {
    try {
      setLoading(true);
      const response = await categoriesAPI.getCategories();
      setCategories(response.data || []);

      // Extract all subcategories from categories
      const allSubcategories = [];
      (response.data || []).forEach(category => {
        if (category.subcategories) {
          category.subcategories.forEach(sub => {
            allSubcategories.push({
              ...sub,
              category_id: category.id
            });
          });
        }
      });
      setSubcategories(allSubcategories);
    } catch (error) {
      message.error('Failed to load categories');
      console.error('Error loading categories:', error);
    } finally {
      setLoading(false);
    }
  };

  // Remove the separate loadSubcategories function since we get subcategories from categories

  const handleCreateCategory = async values => {
    try {
      if (editingCategory) {
        await categoriesAPI.updateCategory(editingCategory.id, values);
        message.success('Category updated successfully');
      } else {
        await categoriesAPI.createCategory(values);
        message.success('Category created successfully');
      }
      setModalVisible(false);
      setEditingCategory(null);
      form.resetFields();
      loadCategories();
    } catch (error) {
      message.error('Failed to save category');
      console.error('Error saving category:', error);
    }
  };
  const handleCreateSubcategory = async values => {
    try {
      if (editingSubcategory) {
        await categoriesAPI.updateSubcategory(editingSubcategory.id, values);
        message.success('Subcategory updated successfully');
      } else {
        await categoriesAPI.createSubcategory(values.category_id, {
          name: values.name,
          description: values.description
        });
        message.success('Subcategory created successfully');
      }
      setSubcategoryModalVisible(false);
      setEditingSubcategory(null);
      subcategoryForm.resetFields();
      loadCategories();
    } catch (error) {
      message.error('Failed to save subcategory');
      console.error('Error saving subcategory:', error);
    }
  };
  const handleDeleteCategory = async id => {
    try {
      await categoriesAPI.deleteCategory(id);
      message.success('Category deleted successfully');
      loadCategories();
      loadCategories(); // Reload categories and subcategories
    } catch (error) {
      if (error.response && error.response.status === 409) {
        const errorData = error.response.data;
        if (errorData.materialCount) {
          message.error(`Cannot delete category. It is currently used by ${errorData.materialCount} material(s). Please reassign or delete those materials first.`);
        } else if (errorData.subcategoryCount) {
          message.error(`Cannot delete category. It contains ${errorData.subcategoryCount} subcategory(ies). Please delete the subcategories first.`);
        } else {
          message.error('Cannot delete category as it is currently in use.');
        }
      } else {
        message.error('Failed to delete category');
      }
      console.error('Error deleting category:', error);
    }
  };
  const handleDeleteSubcategory = async subcategory => {
    try {
      await categoriesAPI.deleteSubcategory(subcategory.category_id, subcategory.id);
      message.success('Subcategory deleted successfully');
      loadCategories();
    } catch (error) {
      if (error.response && error.response.status === 409) {
        const errorData = error.response.data;
        if (errorData.materialCount) {
          message.error(`Cannot delete subcategory. It is currently used by ${errorData.materialCount} material(s). Please reassign or delete those materials first.`);
        } else {
          message.error('Cannot delete subcategory as it is currently in use.');
        }
      } else {
        message.error('Failed to delete subcategory');
      }
      console.error('Error deleting subcategory:', error);
    }
  };
  const handleEditCategory = category => {
    setEditingCategory(category);
    form.setFieldsValue(category);
    setModalVisible(true);
  };
  const handleEditSubcategory = subcategory => {
    setEditingSubcategory(subcategory);
    subcategoryForm.setFieldsValue(subcategory);
    setSubcategoryModalVisible(true);
  };
  const categoryColumns = [{
    title: t('common.name'),
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => a.name.localeCompare(b.name)
  }, {
    title: t('common.description'),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t('categories.subcategories'),
    key: 'subcategories',
    render: (_, record) => {
      const categorySubcategories = subcategories.filter(sub => sub.category_id === record.id);
      return <Space wrap>
            {categorySubcategories.map(sub => <Tag key={sub.id} color="blue">{sub.name}</Tag>)}
          </Space>;
    }
  }, {
    title: t('common.actions'),
    key: 'actions',
    render: (_, record) => <Space>
          <Button type="link" icon={<EditOutlined />} onClick={() => handleEditCategory(record)}>
            {t('common.edit')}
          </Button>
          <Popconfirm title={t('categories.deleteConfirm')} onConfirm={() => handleDeleteCategory(record.id)} okText={t('common.yes')} cancelText={t('common.no')}>
            <Button type="link" danger icon={<DeleteOutlined />}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
  }];
  const subcategoryColumns = [{
    title: t('common.name'),
    dataIndex: 'name',
    key: 'name',
    sorter: (a, b) => a.name.localeCompare(b.name)
  }, {
    title: t('common.category'),
    key: 'category',
    render: (_, record) => {
      const category = categories.find(cat => cat.id === record.category_id);
      return category ? <Tag color="green">{category.name}</Tag> : 'Unknown';
    }
  }, {
    title: t('common.description'),
    dataIndex: 'description',
    key: 'description'
  }, {
    title: t('common.actions'),
    key: 'actions',
    render: (_, record) => <Space>
          <Button type="link" icon={<EditOutlined />} onClick={() => handleEditSubcategory(record)}>
            {t('common.edit')}
          </Button>
          <Popconfirm title={t('categories.deleteSubcategoryConfirm')} onConfirm={() => handleDeleteSubcategory(record)} okText={t('common.yes')} cancelText={t('common.no')}>
            <Button type="link" danger icon={<DeleteOutlined />}>
              {t('common.delete')}
            </Button>
          </Popconfirm>
        </Space>
  }];
  return <div style={{
    padding: '24px'
  }}>
      <Title level={2}>{t('categories.title')}</Title>

      {/* Statistics */}
      <Row gutter={16} style={{
      marginBottom: '24px'
    }}>
        <Col span={8}>
          <Card>
            <Statistic title={t('categories.totalCategories')} value={categories.length} prefix={<FolderOutlined />} />
          </Card>
        </Col>
        <Col span={8}>
          <Card>
            <Statistic title={t("auto.total_subcategories")} value={subcategories.length} prefix={<FileOutlined />} />
          </Card>
        </Col>
      </Row>

      {/* Categories Section */}
      <Card title={t("auto.categories")} style={{
      marginBottom: '24px'
    }}>
        <div style={{
        marginBottom: '16px'
      }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => {
          setEditingCategory(null);
          form.resetFields();
          setModalVisible(true);
        }}>{t("auto.add_category")}</Button>
        </div>

        <Table columns={categoryColumns} dataSource={Array.isArray(categories) ? categories : []} rowKey="id" loading={loading} pagination={{
        pageSize: 10
      }} />
      </Card>

      {/* Subcategories Section */}
      <Card title={t("auto.subcategories")}>
        <div style={{
        marginBottom: '16px'
      }}>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => {
          setEditingSubcategory(null);
          subcategoryForm.resetFields();
          setSubcategoryModalVisible(true);
        }} disabled={categories.length === 0}>{t("auto.add_subcategory")}</Button>
          {categories.length === 0 && <Text type="secondary" style={{
          marginLeft: '8px'
        }}>{t("auto.create_a_category_first_to_add")}</Text>}
        </div>

        <Table columns={subcategoryColumns} dataSource={Array.isArray(subcategories) ? subcategories : []} rowKey="id" loading={loading} pagination={{
        pageSize: 10
      }} />
      </Card>

      {/* Category Modal */}
      <Modal title={editingCategory ? 'Edit Category' : 'Add Category'} open={modalVisible} onCancel={() => {
      setModalVisible(false);
      setEditingCategory(null);
      form.resetFields();
    }} footer={null}>
        <Form form={form} layout="vertical" onFinish={handleCreateCategory}>
          <Form.Item name="name" label={t("auto.category_name")} rules={[{
          required: true,
          message: t("auto.please_enter_category_name")
        }]}>
            <Input placeholder={t("auto.enter_category_name")} />
          </Form.Item>

          <Form.Item name="description" label={t("auto.description")}>
            <TextArea rows={3} placeholder={t("auto.enter_category_description")} />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingCategory ? 'Update' : 'Create'}
              </Button>
              <Button onClick={() => {
              setModalVisible(false);
              setEditingCategory(null);
              form.resetFields();
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Subcategory Modal */}
      <Modal title={editingSubcategory ? 'Edit Subcategory' : 'Add Subcategory'} open={subcategoryModalVisible} onCancel={() => {
      setSubcategoryModalVisible(false);
      setEditingSubcategory(null);
      subcategoryForm.resetFields();
    }} footer={null}>
        <Form form={subcategoryForm} layout="vertical" onFinish={handleCreateSubcategory}>
          <Form.Item name="category_id" label={t("auto.parent_category")} rules={[{
          required: true,
          message: t("auto.please_select_a_category")
        }]}>
            <Select placeholder={t("auto.select_parent_category")}>
              {categories.map(category => <Option key={category.id} value={category.id}>
                  {category.name}
                </Option>)}
            </Select>
          </Form.Item>

          <Form.Item name="name" label={t("auto.subcategory_name")} rules={[{
          required: true,
          message: t("auto.please_enter_subcategory_name")
        }]}>
            <Input placeholder={t("auto.enter_subcategory_name")} />
          </Form.Item>

          <Form.Item name="description" label={t("auto.description")}>
            <TextArea rows={3} placeholder={t("auto.enter_subcategory_description")} />
          </Form.Item>

          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingSubcategory ? 'Update' : 'Create'}
              </Button>
              <Button onClick={() => {
              setSubcategoryModalVisible(false);
              setEditingSubcategory(null);
              subcategoryForm.resetFields();
            }}>{t("auto.cancel")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>;
};
export default Categories;