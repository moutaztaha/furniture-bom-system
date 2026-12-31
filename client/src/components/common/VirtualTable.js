import { useLocalization } from "../../context/LocalizationContext";
import React, { useCallback, useRef, useEffect } from 'react';
import { Table, Spin } from 'antd';
import { FixedSizeList as List } from 'react-window';

/**
 * Virtual Table Component
 * Optimized for rendering large datasets with virtual scrolling
 */
const VirtualTable = ({
  columns,
  dataSource,
  rowHeight = 54,
  scroll = {
    y: 400
  },
  loading = false,
  rowKey = 'id',
  onRow,
  ...restProps
}) => {
  const {
    t
  } = useLocalization();
  const listRef = useRef(null);

  // Calculate visible height
  const tableHeight = typeof scroll.y === 'number' ? scroll.y : 400;

  // Merge cells with virtual list
  const mergedColumns = columns.map(col => ({
    ...col,
    ellipsis: col.ellipsis !== false
  }));

  // Reset scroll position when data changes
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTo(0);
    }
  }, [dataSource]);

  // Render virtual body
  const VirtualBody = useCallback(({
    className,
    children,
    ...props
  }) => {
    if (!dataSource?.length) {
      return <tbody {...props} className={className}>
                        {children}
                    </tbody>;
    }
    return <List ref={listRef} height={tableHeight} itemCount={dataSource.length} itemSize={rowHeight} width="100%" className="virtual-table-body">
                    {({
        index,
        style
      }) => {
        const record = dataSource[index];
        const rowProps = onRow ? onRow(record, index) : {};
        return <div key={record[rowKey] || index} className="virtual-table-row" style={{
          ...style,
          display: 'flex',
          alignItems: 'center',
          borderBottom: '1px solid #f0f0f0',
          cursor: rowProps.onClick ? 'pointer' : 'default',
          background: index % 2 === 0 ? '#fff' : '#fafafa'
        }} {...rowProps}>
                                {mergedColumns.map((column, colIndex) => {
            const value = column.dataIndex ? record[column.dataIndex] : record;
            const rendered = column.render ? column.render(value, record, index) : value;
            return <div key={column.key || column.dataIndex || colIndex} style={{
              flex: column.width ? `0 0 ${column.width}px` : 1,
              padding: '8px 16px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
                                            {rendered}
                                        </div>;
          })}
                            </div>;
      }}
                </List>;
  }, [dataSource, mergedColumns, rowHeight, tableHeight, rowKey, onRow]);
  if (loading) {
    return <div style={{
      textAlign: 'center',
      padding: '40px'
    }}>
                <Spin size="large" />
            </div>;
  }
  return <div className="virtual-table-wrapper">
            {/* Header */}
            <div className="virtual-table-header" style={{
      display: 'flex',
      background: '#fafafa',
      borderBottom: '1px solid #f0f0f0',
      fontWeight: 600
    }}>
                {mergedColumns.map((column, index) => <div key={column.key || column.dataIndex || index} style={{
        flex: column.width ? `0 0 ${column.width}px` : 1,
        padding: '12px 16px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
      }}>
                        {column.title}
                    </div>)}
            </div>

            {/* Virtual Body */}
            <VirtualBody />

            {/* Empty state */}
            {(!dataSource || dataSource.length === 0) && !loading && <div style={{
      textAlign: 'center',
      padding: '40px',
      color: '#999'
    }}>{t("auto.no_data_available")}</div>}
        </div>;
};

/**
 * Use this for standard Ant Design Table with virtual scroll hint
 * Falls back to pagination for very large datasets
 */
export const OptimizedTable = ({
  dataSource,
  virtualThreshold = 100,
  pageSize = 50,
  ...props
}) => {
  const needsVirtual = dataSource?.length > virtualThreshold;
  if (needsVirtual) {
    return <VirtualTable dataSource={dataSource} {...props} />;
  }
  return <Table dataSource={dataSource} pagination={{
    pageSize,
    showSizeChanger: true,
    showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`
  }} {...props} />;
};
export default VirtualTable;