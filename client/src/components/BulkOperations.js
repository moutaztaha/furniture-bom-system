import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useCallback } from 'react';
import { Card, Button, Upload, Space, Typography, Tag, message, Row, Col, Statistic, Tabs, Alert, Progress, List, Divider, Form, Select, Table } from 'antd';
import { UploadOutlined, ReloadOutlined, DatabaseOutlined, FileExcelOutlined, CheckCircleOutlined, WarningOutlined, CloudUploadOutlined } from '@ant-design/icons';
import api from '../services/api';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const {
  Dragger
} = Upload;
const BulkOperations = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('materials');
  const [uploadResults, setUploadResults] = useState(null);
  const [validationResults, setValidationResults] = useState(null);

  // Handle bulk material import
  const handleMaterialImport = async file => {
    try {
      setLoading(true);
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post('/bulk/materials/import', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      setUploadResults(response.data);
      message.success(`Imported ${response.data.imported || 0} materials`);
    } catch (error) {
      message.error('Import failed: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
    return false; // Prevent default upload
  };

  // Handle bulk BOM import
  const handleBOMImport = async file => {
    try {
      setLoading(true);
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post('/bulk/boms/import', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      setUploadResults(response.data);
      message.success(`Imported ${response.data.imported || 0} BOMs`);
    } catch (error) {
      message.error('Import failed: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
    return false;
  };

  // Validate data before import
  const handleValidation = async (file, type) => {
    try {
      setLoading(true);
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post(`/bulk/${type}/validate`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });
      setValidationResults(response.data);
      if (response.data.valid) {
        message.success('Validation passed! Ready to import.');
      } else {
        message.warning(`Found ${response.data.errors?.length || 0} issues`);
      }
    } catch (error) {
      message.error('Validation failed');
    } finally {
      setLoading(false);
    }
    return false;
  };

  // Download template
  const downloadTemplate = type => {
    const templates = {
      materials: 'id,name,sku,category,unit,quantity,cost_per_unit,supplier_id\n,Material Name,SKU001,Category,pcs,100,10.00,1',
      boms: 'id,name,description,category,items\n,BOM Name,Description,Category,"[{""material_id"":1,""quantity"":10}]"',
      suppliers: 'id,name,contact_person,email,phone,address\n,Supplier Name,John Doe,email@example.com,+12345678,123 Street'
    };
    const blob = new Blob([templates[type] || ''], {
      type: 'text/csv'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${type}_template.csv`;
    a.click();
    URL.revokeObjectURL(url);
    message.success('Template downloaded');
  };
  const tabItems = [{
    key: 'materials',
    label: <Space><DatabaseOutlined />{t("auto.bulk_materials")}</Space>,
    children: <>
                    <Alert title={t("auto.upload_a_csv_or_excel_file_to")} type="info" showIcon style={{
        marginBottom: 16
      }} />

                    <Row gutter={16} style={{
        marginBottom: 16
      }}>
                        <Col span={12}>
                            <Button icon={<FileExcelOutlined />} onClick={() => downloadTemplate('materials')}>{t("auto.download_template")}</Button>
                        </Col>
                    </Row>

                    <Dragger name="file" accept=".csv,.xlsx,.xls" beforeUpload={file => handleMaterialImport(file)} showUploadList={false} disabled={loading}>
                        <p className="ant-upload-drag-icon">
                            <CloudUploadOutlined />
                        </p>
                        <p className="ant-upload-text">{t("auto.click_or_drag_csv_excel_file_t")}</p>
                        <p className="ant-upload-hint">{t("auto.support_for_single_file_upload")}</p>
                    </Dragger>
                </>
  }, {
    key: 'boms',
    label: <Space><FileExcelOutlined />{t("auto.bulk_boms")}</Space>,
    children: <>
                    <Alert title={t("auto.upload_a_csv_or_excel_file_to_1")} type="info" showIcon style={{
        marginBottom: 16
      }} />

                    <Row gutter={16} style={{
        marginBottom: 16
      }}>
                        <Col span={12}>
                            <Button icon={<FileExcelOutlined />} onClick={() => downloadTemplate('boms')}>{t("auto.download_template")}</Button>
                        </Col>
                    </Row>

                    <Dragger name="file" accept=".csv,.xlsx,.xls" beforeUpload={file => handleBOMImport(file)} showUploadList={false} disabled={loading}>
                        <p className="ant-upload-drag-icon">
                            <CloudUploadOutlined />
                        </p>
                        <p className="ant-upload-text">{t("auto.click_or_drag_csv_excel_file_t")}</p>
                        <p className="ant-upload-hint">{t("auto.support_for_single_file_upload")}</p>
                    </Dragger>
                </>
  }, {
    key: 'suppliers',
    label: <Space><DatabaseOutlined />{t("auto.bulk_suppliers")}</Space>,
    children: <>
                    <Alert title={t("auto.upload_a_csv_file_to_bulk_impo")} type="info" showIcon style={{
        marginBottom: 16
      }} />

                    <Row gutter={16} style={{
        marginBottom: 16
      }}>
                        <Col span={12}>
                            <Button icon={<FileExcelOutlined />} onClick={() => downloadTemplate('suppliers')}>{t("auto.download_template")}</Button>
                        </Col>
                    </Row>

                    <Dragger name="file" accept=".csv,.xlsx,.xls" showUploadList={false} disabled={loading}>
                        <p className="ant-upload-drag-icon">
                            <CloudUploadOutlined />
                        </p>
                        <p className="ant-upload-text">{t("auto.click_or_drag_csv_excel_file_t")}</p>
                        <p className="ant-upload-hint">{t("auto.support_for_single_file_upload")}</p>
                    </Dragger>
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
                        <Statistic title={t("auto.last_import")} value={uploadResults?.imported || 0} suffix={t("auto.records")} prefix={<CheckCircleOutlined style={{
            color: '#52c41a'
          }} />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.errors")} value={uploadResults?.errors?.length || 0} prefix={<WarningOutlined style={{
            color: uploadResults?.errors?.length > 0 ? '#ff4d4f' : '#52c41a'
          }} />} />
                    </Card>
                </Col>
                <Col span={8}>
                    <Card>
                        <Statistic title={t("auto.status")} value={loading ? 'Processing...' : 'Ready'} />
                    </Card>
                </Col>
            </Row>

            <Card title={<Space><CloudUploadOutlined /><span>{t("auto.bulk_operations")}</span></Space>}>
                <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />

                {uploadResults && <>
                        <Divider />
                        <Card title={t("auto.import_results")} size="small">
                            <Row gutter={16}>
                                <Col span={8}>
                                    <Statistic title={t("auto.total_processed")} value={uploadResults.total || 0} />
                                </Col>
                                <Col span={8}>
                                    <Statistic title={t("auto.successfully_imported")} value={uploadResults.imported || 0} styles={{
                content: {
                  color: '#52c41a'
                }
              }} />
                                </Col>
                                <Col span={8}>
                                    <Statistic title={t("auto.failed")} value={uploadResults.failed || 0} styles={{
                content: {
                  color: uploadResults.failed > 0 ? '#ff4d4f' : '#52c41a'
                }
              }} />
                                </Col>
                            </Row>

                            {uploadResults.errors && uploadResults.errors.length > 0 && <>
                                    <Divider />
                                    <Text type="secondary">{t("auto.errors_1")}</Text>
                                    <List size="small" dataSource={uploadResults.errors.slice(0, 10)} renderItem={(err, idx) => {
              return <List.Item>
                                                <Tag color="red">{t("auto.row")}{err.row || idx + 1}</Tag>
                                                <Text type="danger">{err.message || err}</Text>
                                            </List.Item>;
            }} />
                                    {uploadResults.errors.length > 10 && <Text type="secondary">{t("auto._and")}{uploadResults.errors.length - 10}{t("auto.more_errors")}</Text>}
                                </>}
                        </Card>
                    </>}

                {validationResults && <>
                        <Divider />
                        <Card title={t("auto.validation_results")} size="small">
                            <Alert title={validationResults.valid ? 'Validation Passed' : 'Validation Failed'} type={validationResults.valid ? 'success' : 'warning'} showIcon style={{
            marginBottom: 16
          }} />
                            <Text>{t("auto.total_rows")}{validationResults.totalRows || 0}</Text>
                        </Card>
                    </>}
            </Card>
        </div>;
};
export default BulkOperations;