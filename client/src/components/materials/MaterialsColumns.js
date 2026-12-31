/**
 * Materials Table Columns Configuration
 * Extracted from Materials.js for better maintainability
 */

import React from 'react';
import { Button, Popconfirm, Tag, Tooltip, Image, Space } from 'antd';
import { EditOutlined, DeleteOutlined, PlusOutlined, HistoryOutlined } from '@ant-design/icons';
import { unitDisplayName, buildConversionText } from './unitUtils';
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

/**
 * Generate columns configuration for materials table
 */
export const getMaterialsColumns = ({
  onEdit,
  onDelete,
  onAddToInventory,
  onViewPriceHistory,
  hasPermission,
  inventoryIds
}) => [{
  title: t("auto.image"),
  dataIndex: 'image_path',
  key: 'image_path',
  width: 80,
  render: (imagePath, record) => {
    if (!imagePath) return <span style={{
      color: '#ccc'
    }}>{t("auto.no_image")}</span>;
    const fullUrl = imagePath.startsWith('http') ? imagePath : `${API_BASE_URL.replace('/api', '')}${imagePath}`;
    return <Image src={fullUrl} alt={record.name} width={60} height={60} style={{
      objectFit: 'cover',
      borderRadius: 4
    }} fallback="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" />;
  }
}, {
  title: t("auto.name"),
  dataIndex: 'name',
  key: 'name',
  sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
  render: (text, record) => text ? (
    <span style={{ fontWeight: 500 }}>
      {text}
      {record.sku && (
        <>
          <br />
          <Text type="secondary" style={{ fontSize: 11 }}>{record.sku}</Text>
        </>
      )}
    </span>
  ) : '-'
}, {
  title: t("auto.sku"),
  dataIndex: 'sku',
  key: 'sku',
  width: 100,
  render: text => text || <span style={{
    color: '#ccc'
  }}>-</span>
}, {
  title: t("auto.category"),
  dataIndex: 'category_name',
  key: 'category_name',
  width: 120,
  render: text => {
    return text || <Tag>{t("auto.uncategorized")}</Tag>;
  }
}, {
  title: t("auto.quantity"),
  dataIndex: 'quantity',
  key: 'quantity',
  width: 100,
  sorter: (a, b) => (a.quantity || 0) - (b.quantity || 0),
  render: (qty, record) => {
    const convText = buildConversionText(record);
    return <span>
      {qty} {record.unit}
      {convText && <span style={{
        color: '#888',
        marginLeft: 4
      }}>{convText}</span>}
    </span>;
  }
}, {
  title: t("auto.cost_unit"),
  dataIndex: 'cost_per_unit',
  key: 'cost_per_unit',
  width: 100,
  sorter: (a, b) => (a.cost_per_unit || 0) - (b.cost_per_unit || 0),
  render: cost => `$${(cost || 0).toFixed(2)}`
}, {
  title: t("auto.total_value"),
  key: 'total_value',
  width: 100,
  render: (_, record) => `$${((record.quantity || 0) * (record.cost_per_unit || 0)).toFixed(2)}`
}, {
  title: t("auto.reorder_point"),
  dataIndex: 'reorder_point',
  key: 'reorder_point',
  width: 100,
  render: (point, record) => {
    const isLow = record.quantity <= point;
    return <span style={{
      color: isLow ? '#ff4d4f' : 'inherit'
    }}>
      {point || 0}
      {isLow && <Tag color="red" style={{
        marginLeft: 4
      }}>{t("auto.low")}</Tag>}
    </span>;
  }
}, {
  title: t("auto.actions"),
  key: 'actions',
  width: 150,
  fixed: 'right',
  render: (_, record) => {
    return <Space size="small">
      {hasPermission('materials', 'update') && <Tooltip title={t("auto.edit")}>
        <Button type="text" icon={<EditOutlined />} onClick={() => onEdit(record)} />
      </Tooltip>}
      {hasPermission('materials', 'delete') && <Popconfirm title={t("auto.delete_this_material")} onConfirm={() => onDelete(record.id)} okText={t("auto.yes")} cancelText={t("auto.no")}>
        <Tooltip title={t("auto.delete")}>
          <Button type="text" danger icon={<DeleteOutlined />} />
        </Tooltip>
      </Popconfirm>}
      {!inventoryIds.has(record.id) && <Tooltip title={t("auto.add_to_inventory")}>
        <Button type="text" icon={<PlusOutlined />} onClick={() => onAddToInventory(record)} />
      </Tooltip>}
      <Tooltip title={t("auto.price_history")}>
        <Button type="text" icon={<HistoryOutlined />} onClick={() => onViewPriceHistory(record)} />
      </Tooltip>
    </Space>;
  }
}];
export default getMaterialsColumns;