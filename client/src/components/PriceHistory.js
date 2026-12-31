import { useLocalization } from "../context/LocalizationContext";
import React, { useState, useEffect } from 'react';
import { Table, Select, Space, Typography, message, Card, Row, Col, DatePicker, Button, Statistic, Empty } from 'antd';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { HistoryOutlined, DollarOutlined, RiseOutlined, CalendarOutlined } from '@ant-design/icons';
import { materialsAPI } from '../services/api';
import moment from 'moment';
const {
  Title,
  Text
} = Typography;
const {
  Option
} = Select;
const {
  RangePicker
} = DatePicker;
const PriceHistory = () => {
  const {
    t
  } = useLocalization();
  const [materials, setMaterials] = useState([]);
  const [selectedMaterial, setSelectedMaterial] = useState(null);
  const [priceHistory, setPriceHistory] = useState([]);
  const [filteredHistory, setFilteredHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dateRange, setDateRange] = useState(null);

  // Load materials
  const loadMaterials = async () => {
    try {
      const response = await materialsAPI.getAll();
      setMaterials(response.data);
    } catch (error) {
      console.error('Error loading materials:', error);
      message.error('Failed to load materials');
    }
  };
  useEffect(() => {
    loadMaterials();
  }, []);

  // Load price history for selected material
  const loadPriceHistory = async materialId => {
    try {
      setLoading(true);
      const response = await materialsAPI.getPriceHistory(materialId);
      const history = response.data.map(item => ({
        ...item,
        date: moment(item.created_at).format('YYYY-MM-DD'),
        dateTime: moment(item.created_at).format('YYYY-MM-DD HH:mm'),
        timestamp: new Date(item.created_at).getTime()
      })).sort((a, b) => a.timestamp - b.timestamp);
      setPriceHistory(history);
      setFilteredHistory(history);
    } catch (error) {
      console.error('Error loading price history:', error);
      message.error('Failed to load price history');
    } finally {
      setLoading(false);
    }
  };

  // Handle material selection
  const handleMaterialSelect = materialId => {
    const material = materials.find(m => m.id === materialId);
    setSelectedMaterial(material);
    loadPriceHistory(materialId);
    setDateRange(null);
  };

  // Handle date range filter
  const handleDateRangeChange = dates => {
    setDateRange(dates);
    if (!dates || dates.length !== 2) {
      setFilteredHistory(priceHistory);
      return;
    }
    const [startDate, endDate] = dates;
    const filtered = priceHistory.filter(item => {
      const itemDate = moment(item.created_at);
      return itemDate.isBetween(startDate, endDate, 'day', '[]');
    });
    setFilteredHistory(filtered);
  };

  // Clear filters
  const handleClearFilters = () => {
    setDateRange(null);
    setFilteredHistory(priceHistory);
  };

  // Calculate statistics
  const calculateStats = () => {
    if (filteredHistory.length === 0) {
      return {
        currentPrice: 0,
        minPrice: 0,
        maxPrice: 0,
        avgPrice: 0,
        priceChange: 0,
        priceChangePercent: 0
      };
    }
    const prices = filteredHistory.map(item => item.cost);
    const currentPrice = prices[prices.length - 1];
    const previousPrice = prices.length > 1 ? prices[prices.length - 2] : currentPrice;
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const avgPrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;
    const priceChange = currentPrice - previousPrice;
    const priceChangePercent = previousPrice !== 0 ? priceChange / previousPrice * 100 : 0;
    return {
      currentPrice,
      minPrice,
      maxPrice,
      avgPrice,
      priceChange,
      priceChangePercent
    };
  };
  const stats = calculateStats();

  // Table columns
  const columns = [{
    title: t("auto.date_time"),
    dataIndex: 'dateTime',
    key: 'dateTime',
    sorter: (a, b) => a.timestamp - b.timestamp,
    render: dateTime => <Text>{dateTime}</Text>
  }, {
    title: t("auto.price"),
    dataIndex: 'cost',
    key: 'cost',
    sorter: (a, b) => a.cost - b.cost,
    render: cost => <Text strong style={{
      color: '#1890ff'
    }}>
      ${cost.toFixed(2)}
    </Text>
  }, {
    title: t("auto.change"),
    key: 'change',
    render: (_, record, index) => {
      if (index === 0) return <Text>-</Text>;
      const previousPrice = filteredHistory[index - 1]?.cost || 0;
      const change = record.cost - previousPrice;
      const changePercent = previousPrice !== 0 ? change / previousPrice * 100 : 0;
      const color = change > 0 ? '#52c41a' : change < 0 ? '#f5222d' : '#666';
      const sign = change > 0 ? '+' : '';
      return <Space orientation="vertical" size={0}>
        <Text style={{
          color
        }}>
          {sign}${change.toFixed(2)}
        </Text>
        <Text style={{
          color,
          fontSize: '12px'
        }}>
          ({sign}{changePercent.toFixed(1)}%)
        </Text>
      </Space>;
    }
  }];

  // Chart data preparation
  const chartData = filteredHistory.map((item, index) => ({
    date: item.date,
    price: item.cost,
    change: index > 0 ? item.cost - filteredHistory[index - 1].cost : 0
  }));
  return <div>
    {/* Header */}
    <div style={{
      marginBottom: '24px'
    }}>
      <Title level={2}>{t("auto.price_history")}</Title>
      <Text type="secondary">{t("auto.view_historical_price_data_and")}</Text>
    </div>

    {/* Material Selection */}
    <Card style={{
      marginBottom: '24px'
    }}>
      <Row gutter={[16, 16]} align="middle">
        <Col xs={24} sm={12} lg={8}>
          <Space orientation="vertical" style={{
            width: '100%'
          }}>
            <Text strong>{t("auto.select_material_1")}</Text>
            <Select style={{
              width: '100%'
            }} placeholder={t("auto.choose_a_material_to_view_pric")} value={selectedMaterial?.id} onChange={handleMaterialSelect} showSearch filterOption={(input, option) => (option?.children || '').toString().toLowerCase().indexOf(input.toLowerCase()) >= 0}>
              {materials.map(material => {
                return <Option key={material.id} value={material.id}>
                  {material.name} (${material.current_cost?.toFixed(2)}{t("auto.per")}{material.unit})
                </Option>;
              })}
            </Select>
          </Space>
        </Col>

        {selectedMaterial && <>
          <Col xs={24} sm={12} lg={8}>
            <Space orientation="vertical" style={{
              width: '100%'
            }}>
              <Text strong>{t("auto.date_range_filter")}</Text>
              <RangePicker style={{
                width: '100%'
              }} value={dateRange} onChange={handleDateRangeChange} placeholder={['Start Date', 'End Date']} />
            </Space>
          </Col>

          <Col xs={24} sm={12} lg={8}>
            <Space orientation="vertical" style={{
              width: '100%'
            }}>
              <Text strong>{t("auto._nbsp_")}</Text>
              <Button onClick={handleClearFilters}>{t("auto.clear_filters")}</Button>
            </Space>
          </Col>
        </>}
      </Row>
    </Card>

    {selectedMaterial ? <>
      {/* Statistics */}
      <Row gutter={[16, 16]} style={{
        marginBottom: '24px'
      }}>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic title={t("auto.current_price")} value={stats.currentPrice} precision={2} prefix="$" styles={{
              content: {
                color: '#1890ff'
              }
            }} />
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic title={t("auto.average_price")} value={stats.avgPrice} precision={2} prefix="$" />
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic title={t("auto.min_price")} value={stats.minPrice} precision={2} prefix="$" styles={{
              content: {
                color: '#52c41a'
              }
            }} />
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic title={t("auto.max_price")} value={stats.maxPrice} precision={2} prefix="$" styles={{
              content: {
                color: '#f5222d'
              }
            }} />
          </Card>
        </Col>
      </Row>

      {/* Price Change Indicator */}
      {filteredHistory.length > 1 && <Card style={{
        marginBottom: '24px'
      }}>
        <Row gutter={[16, 16]} align="middle">
          <Col>
            <Text strong>{t("auto.latest_price_change")}</Text>
          </Col>
          <Col>
            <Space>
              <Text style={{
                color: stats.priceChange > 0 ? '#52c41a' : stats.priceChange < 0 ? '#f5222d' : '#666',
                fontSize: '16px',
                fontWeight: 'bold'
              }}>
                {stats.priceChange > 0 ? '+' : ''}${stats.priceChange.toFixed(2)}
              </Text>
              <Text style={{
                color: stats.priceChange > 0 ? '#52c41a' : stats.priceChange < 0 ? '#f5222d' : '#666'
              }}>
                ({stats.priceChange > 0 ? '+' : ''}{stats.priceChangePercent.toFixed(1)}%)
              </Text>
            </Space>
          </Col>
        </Row>
      </Card>}

      {/* Price Chart */}
      {chartData.length > 0 && <Card title={t("auto.price_trend")} style={{
        marginBottom: '24px'
      }}>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="date" tick={{
              fontSize: 12
            }} />
            <YAxis tick={{
              fontSize: 12
            }} tickFormatter={value => `$${value.toFixed(2)}`} />
            <Tooltip formatter={value => [`$${value.toFixed(2)}`, 'Price']} labelFormatter={label => `Date: ${label}`} />
            <Area type="monotone" dataKey="price" stroke="#1890ff" fill="#1890ff" fillOpacity={0.3} />
          </AreaChart>
        </ResponsiveContainer>
      </Card>}

      {/* Price History Table */}
      <Card title={`Price History - ${selectedMaterial.name}`}>
        <Table columns={columns} dataSource={filteredHistory} rowKey="id" loading={loading} pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} records`
        }} scroll={{
          x: 600
        }} />
      </Card>
    </> : <Card>
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("auto.select_a_material_to_view_its")} />
    </Card>}
  </div>;
};
export default PriceHistory;