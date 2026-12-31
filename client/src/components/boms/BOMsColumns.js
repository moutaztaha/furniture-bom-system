/**
 * BOM Table Columns Configuration
 * Extracted from BOMs.js for better maintainability
 */

import React from 'react';
import { Button, Tag, Tooltip, Space, Popconfirm, Image } from 'antd';
import {
    EditOutlined,
    DeleteOutlined,
    EyeOutlined,
    FilePdfOutlined,
    HistoryOutlined,
    CopyOutlined
} from '@ant-design/icons';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

/**
 * Generate columns configuration for BOMs table
 */
export const getBOMsColumns = ({
    onView,
    onEdit,
    onDelete,
    onExportPDF,
    onVersionHistory,
    onDuplicate,
    hasPermission
}) => [
        {
            title: t("auto.image"),
            dataIndex: 'image_url',
            key: 'image_url',
            width: 80,
            render: (imageUrl) => {
                if (!imageUrl) return <span style={{ color: '#ccc' }}>-</span>;
                const fullUrl = imageUrl.startsWith('http')
                    ? imageUrl
                    : `${API_BASE_URL.replace('/api', '')}${imageUrl}`;
                return (
                    <Image
                        src={fullUrl}
                        alt="BOM"
                        width={50}
                        height={50}
                        style={{ objectFit: 'cover', borderRadius: 4 }}
                    />
                );
            }
        },
        {
            title: t("auto.name"),
            dataIndex: 'name',
            key: 'name',
            sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
            render: (text, record) => (
                <a onClick={() => onView(record)}>
                    <strong>{text}</strong>
                </a>
            )
        },
        {
            title: t("auto.description"),
            dataIndex: 'description',
            key: 'description',
            width: 200,
            ellipsis: true,
            render: (text) => text || <span style={{ color: '#ccc' }}>-</span>
        },
        {
            title: t("auto.version"),
            dataIndex: 'version',
            key: 'version',
            width: 80,
            sorter: (a, b) => (a.version || 1) - (b.version || 1),
            render: (version) => <Tag color="blue">v{version || 1}</Tag>
        },
        {
            title: t("auto.items"),
            dataIndex: 'item_count',
            key: 'item_count',
            width: 80,
            sorter: (a, b) => (a.item_count || 0) - (b.item_count || 0),
            render: (count) => <Tag>{count || 0}</Tag>
        },
        {
            title: t("auto.total_cost"),
            dataIndex: 'total_cost',
            key: 'total_cost',
            width: 100,
            sorter: (a, b) => (a.total_cost || 0) - (b.total_cost || 0),
            render: (cost) => (
                <span style={{ fontWeight: 500 }}>
                    ${(cost || 0).toFixed(2)}
                </span>
            )
        },
        {
            title: t("auto.updated"),
            dataIndex: 'updated_at',
            key: 'updated_at',
            width: 100,
            sorter: (a, b) => new Date(a.updated_at) - new Date(b.updated_at),
            render: (date) => date ? new Date(date).toLocaleDateString() : '-'
        },
        {
            title: t("auto.actions"),
            key: 'actions',
            width: 180,
            fixed: 'right',
            render: (_, record) => (
                <Space size="small">
                    <Tooltip title={t("auto.view")}>
                        <Button type="text" icon={<EyeOutlined />} onClick={() => onView(record)} />
                    </Tooltip>
                    {hasPermission('boms', 'update') && (
                        <Tooltip title={t("auto.edit")}>
                            <Button type="text" icon={<EditOutlined />} onClick={() => onEdit(record)} />
                        </Tooltip>
                    )}
                    <Tooltip title={t("auto.export_pdf")}>
                        <Button type="text" icon={<FilePdfOutlined />} onClick={() => onExportPDF(record)} />
                    </Tooltip>
                    <Tooltip title={t("auto.version_history")}>
                        <Button type="text" icon={<HistoryOutlined />} onClick={() => onVersionHistory(record)} />
                    </Tooltip>
                    <Tooltip title={t("auto.duplicate")}>
                        <Button type="text" icon={<CopyOutlined />} onClick={() => onDuplicate(record)} />
                    </Tooltip>
                    {hasPermission('boms', 'delete') && (
                        <Popconfirm
                            title={t("auto.delete_this_bom_")}
                            onConfirm={() => onDelete(record.id)}
                            okText="Yes"
                            cancelText="No"
                        >
                            <Tooltip title={t("auto.delete")}>
                                <Button type="text" danger icon={<DeleteOutlined />} />
                            </Tooltip>
                        </Popconfirm>
                    )}
                </Space>
            )
        }
    ];

export default getBOMsColumns;
