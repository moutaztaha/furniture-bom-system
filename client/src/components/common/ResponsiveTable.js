import { useLocalization } from "../../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Table, Card, Descriptions, Button, Space, Drawer, Typography } from 'antd';
import { EyeOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
const {
  Text,
  Title
} = Typography;
const ResponsiveTable = ({
  dataSource,
  columns,
  loading,
  pagination,
  rowSelection,
  onEdit,
  onDelete,
  onView,
  title,
  ...tableProps
}) => {
  const {
    t
  } = useLocalization();
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [drawerVisible, setDrawerVisible] = useState(false);
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Mobile card view
  const renderMobileCards = () => {
    return <div className="mobile-cards">
        {dataSource?.map((record, index) => {
        return <Card key={record.id || index} size="small" style={{
          marginBottom: 12
        }} actions={[onView && <Button type="text" icon={<EyeOutlined />} onClick={() => handleViewRecord(record)}>{t("auto.view")}</Button>{t("auto._onedit_") }<Button type="text" icon={<EditOutlined />} onClick={() => onEdit(record)}>{t("auto.edit")}</Button>{t("auto._ondelete_") }<Button type="text" danger icon={<DeleteOutlined />} onClick={() => onDelete(record)}>{t("auto.delete")}</Button>].filter(Boolean)}>
            <div className="mobile-card-content">
              {columns.slice(0, 3).map(col => <div key={col.dataIndex} className="mobile-card-row">
                  <Text strong style={{
                fontSize: '12px',
                color: '#666'
              }}>
                    {col.title}:
                  </Text>
                  <div style={{
                marginTop: '4px'
              }}>
                    {col.render ? col.render(record[col.dataIndex], record, index) : record[col.dataIndex]}
                  </div>
                </div>)}
              {columns.length > 3 && <Button type="link" size="small" onClick={() => handleViewRecord(record)} style={{
              padding: 0,
              height: 'auto',
              fontSize: '12px'
            }}>{t("auto.view_more_details")}</Button>}
            </div>
          </Card>;
      })}
      </div>;
  };
  const handleViewRecord = record => {
    setSelectedRecord(record);
    setDrawerVisible(true);
  };
  const renderRecordDetails = () => {
    if (!selectedRecord) return null;
    const items = columns.map(col => ({
      key: col.dataIndex,
      label: col.title,
      children: col.render ? col.render(selectedRecord[col.dataIndex], selectedRecord) : selectedRecord[col.dataIndex]
    }));
    return <Descriptions column={1} size="small" items={items} />;
  };

  // Desktop table columns with responsive adjustments
  const responsiveColumns = columns.map(col => ({
    ...col,
    width: isMobile ? undefined : col.width,
    ellipsis: true,
    responsive: col.responsive || ['lg']
  }));
  if (isMobile) {
    return <>
        <div className="responsive-table-mobile">
          {title && <Title level={4} style={{
          marginBottom: 16
        }}>
              {title}
            </Title>}
          {loading ? <Card loading={true} /> : renderMobileCards()}
          {pagination && <div style={{
          textAlign: 'center',
          marginTop: 16
        }}>
              <Button disabled={pagination.current === 1} onClick={() => pagination.onChange(pagination.current - 1)}>{t("auto.previous")}</Button>
              <span style={{
            margin: '0 16px'
          }}>{t("auto.page")}{pagination.current}{t("auto.of")}{Math.ceil(pagination.total / pagination.pageSize)}
              </span>
              <Button disabled={pagination.current >= Math.ceil(pagination.total / pagination.pageSize)} onClick={() => pagination.onChange(pagination.current + 1)}>{t("auto.next")}</Button>
            </div>}
        </div>

        <Drawer title={t("auto.record_details")} placement="bottom" height="70%" onClose={() => setDrawerVisible(false)} open={drawerVisible}>
          {renderRecordDetails()}
          {selectedRecord && <div style={{
          marginTop: 24
        }}>
              <Space>
                {onEdit && <Button type="primary" icon={<EditOutlined />} onClick={() => {
              onEdit(selectedRecord);
              setDrawerVisible(false);
            }}>{t("auto.edit")}</Button>}
                {onDelete && <Button danger icon={<DeleteOutlined />} onClick={() => {
              onDelete(selectedRecord);
              setDrawerVisible(false);
            }}>{t("auto.delete")}</Button>}
              </Space>
            </div>}
        </Drawer>
      </>;
  }
  return <div className="responsive-table-desktop">
      <Table dataSource={Array.isArray(dataSource) ? dataSource : []} columns={responsiveColumns} loading={loading} pagination={pagination} rowSelection={rowSelection} scroll={{
      x: 'max-content'
    }} size="middle" {...tableProps} />
    </div>;
};
export default ResponsiveTable;