import { useLocalization } from "../context/LocalizationContext";
import React from 'react';
import { Modal, Table, Tabs, Button, Alert, Tag, Space, Typography } from 'antd';
import { WarningOutlined, FileSearchOutlined, CheckCircleOutlined } from '@ant-design/icons';
const {
  Text
} = Typography;
const {
  TabPane
} = Tabs;
const ImportValidationModal = ({
  visible,
  onCancel,
  onConfirm,
  validationData,
  loading
}) => {
  const {
    t
  } = useLocalization();
  if (!validationData) return null;
  const {
    previewBoms,
    missingMaterials,
    mismatches
  } = validationData;
  const hasErrors = missingMaterials?.length > 0 || mismatches?.length > 0;
  const missingColumns = [{
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code'
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.pdf_unit"),
    dataIndex: 'unit',
    key: 'unit'
  }, {
    title: t("auto.pdf_price"),
    dataIndex: 'price',
    key: 'price',
    render: val => `$${val?.toFixed(2)}`
  }];
  const mismatchColumns = [{
    title: t("auto.item"),
    dataIndex: 'item',
    key: 'item'
  }, {
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code'
  }, {
    title: t("auto.issue"),
    dataIndex: 'issue',
    key: 'issue',
    render: text => <Tag color={text === 'Price Variance' ? 'red' : 'orange'}>
                    {text}
                </Tag>
  }, {
    title: t("auto.details"),
    dataIndex: 'details',
    key: 'details'
  }];
  const previewColumns = [{
    title: t("auto.bom_name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.items"),
    dataIndex: 'items',
    key: 'items',
    render: items => items.length
  }, {
    title: t("auto.status"),
    key: 'status',
    render: (_, record) => {
      const hasMissing = record.items.some(i => i.status === 'Missing');
      return hasMissing ? <Tag color="orange">{t("auto.new_items_detected")}</Tag> : <Tag color="green">{t("auto.ready")}</Tag>;
    }
  }];
  return <Modal title={<Space>
                    <FileSearchOutlined />
                    <span>{t("auto.import_analysis_report")}</span>
                </Space>} open={visible} onCancel={onCancel} width={800} footer={[<Button key="cancel" onClick={onCancel}>{t("auto.cancel")}</Button>, <Button key="import" type="primary" danger={hasErrors && missingMaterials.length > 0} onClick={onConfirm} loading={loading}>
                    {missingMaterials?.length > 0 ? 'Create Missing Materials & Import' : 'Proceed with Import'}
                </Button>]}>
            <Alert title={hasErrors ? "Attention Required" : "Validation Successful"} description={hasErrors ? "The import file contains missing materials or discrepancies. Please review below." : "The file structure is valid and all materials match perfectly."} type={hasErrors ? "warning" : "success"} showIcon icon={hasErrors ? <WarningOutlined /> : <CheckCircleOutlined />} style={{
      marginBottom: 16
    }} />

            <Tabs defaultActiveKey={missingMaterials?.length > 0 ? "missing" : "preview"}>

                {missingMaterials?.length > 0 && <TabPane tab={<Space>{t("auto.missing_materials")}<Tag color="red">{missingMaterials.length}</Tag>
                            </Space>} key="missing">
                        <Alert title={t("auto.these_materials_will_be_automa")} type="info" showIcon style={{
          marginBottom: 10
        }} />
                        <Table dataSource={missingMaterials} columns={missingColumns} rowKey="code" size="small" pagination={{
          pageSize: 5
        }} />
                    </TabPane>}

                {mismatches?.length > 0 && <TabPane tab={<Space>{t("auto.mismatches")}<Tag color="orange">{mismatches.length}</Tag>
                            </Space>} key="mismatches">
                        <Table dataSource={mismatches} columns={mismatchColumns} rowKey={r => r.code + r.issue} size="small" pagination={{
          pageSize: 5
        }} />
                    </TabPane>}

                <TabPane tab="Import Preview" key="preview">
                    <Table dataSource={previewBoms} columns={previewColumns} rowKey="name" size="small" pagination={false} />
                </TabPane>

            </Tabs>
        </Modal>;
};
export default ImportValidationModal;