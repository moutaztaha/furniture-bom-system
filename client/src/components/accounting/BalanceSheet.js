import { useLocalization } from "../../context/LocalizationContext";
import React, { useEffect, useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Table, Space, Typography, message, Divider } from 'antd';
import dayjs from 'dayjs';
import { accountingAPI } from '../../services/api';
const {
  Text
} = Typography;
const BalanceSheet = () => {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [assets, setAssets] = useState([]);
  const [fixedAssets, setFixedAssets] = useState([]);
  const [currentAssets, setCurrentAssets] = useState([]);
  const [intangibleAssets, setIntangibleAssets] = useState([]);
  const [liabilities, setLiabilities] = useState([]);
  const [currentLiabilities, setCurrentLiabilities] = useState([]);
  const [longTermLiabilities, setLongTermLiabilities] = useState([]);
  const [equity, setEquity] = useState([]);
  const [totals, setTotals] = useState({
    assets: 0,
    liabilities_equity: 0
  });
  useEffect(() => {
    form.setFieldsValue({
      currency: 'EGP',
      as_of: dayjs()
    });
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const load = async () => {
    try {
      const values = await form.getFieldsValue();
      const as_of = values.as_of && typeof values.as_of.toISOString === 'function' ? values.as_of.toISOString() : dayjs(values.as_of || new Date()).toISOString();
      setLoading(true);
      const {
        data
      } = await accountingAPI.getBalanceSheet({
        currency: values.currency || 'EGP',
        as_of
      });
      setAssets(data.assets || []);
      setFixedAssets(data.fixed_assets || []);
      setCurrentAssets(data.current_assets || []);
      setIntangibleAssets(data.intangible_assets || []);
      setLiabilities(data.liabilities || []);
      setCurrentLiabilities(data.current_liabilities || []);
      setLongTermLiabilities(data.long_term_liabilities || []);
      setEquity(data.equity || []);
      setTotals(data.totals || {
        assets: 0,
        liabilities_equity: 0
      });
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to load balance sheet');
    } finally {
      setLoading(false);
    }
  };
  const cols = [{
    title: t("auto.code"),
    dataIndex: 'code',
    key: 'code',
    width: 100
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.balance"),
    dataIndex: 'closing_balance',
    key: 'closing_balance',
    align: 'right',
    render: v => Number(v || 0).toFixed(2)
  }];
  return <Card variant="borderless">
            <Form form={form} layout="inline" onFinish={load} style={{
      marginBottom: 16
    }}>
                <Form.Item name="currency" label={t("auto.currency")} initialValue="EGP">
                    <Select style={{
          width: 160
        }} options={[{
          value: 'EGP',
          label: t("auto.l_e_egp_1")
        }, {
          value: 'USD',
          label: t("auto.usd")
        }]} />
                </Form.Item>
                <Form.Item name="as_of" label={t("auto.as_of_1")}>
                    <DatePicker />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit" loading={loading}>{t("auto.load")}</Button>
                </Form.Item>
            </Form>

            <Space style={{
      marginBottom: 12
    }}>
                <Text strong>{t("auto.totals")}</Text>
                <Text>{t("auto.assets")}{Number(totals.assets || 0).toFixed(2)}</Text>
                <Text>{t("auto.liabilities_equity")}{Number(totals.liabilities_equity || 0).toFixed(2)}</Text>
            </Space>

            <Divider titlePlacement="left">{t("auto.assets")}</Divider>
            {/* Show Fixed Assets first as requested */}
            {fixedAssets.length > 0 && <><Typography.Title level={5}>{t("auto.fixed_assets")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={fixedAssets} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}
            {currentAssets.length > 0 && <><Typography.Title level={5}>{t("auto.current_assets")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={currentAssets} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}
            {intangibleAssets.length > 0 && <><Typography.Title level={5}>{t("auto.intangible_assets")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={intangibleAssets} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}
            {assets.length > 0 && <><Typography.Title level={5}>{t("auto.other_assets")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={assets} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}

            <Divider titlePlacement="left">{t("auto.liabilities")}</Divider>
            {currentLiabilities.length > 0 && <><Typography.Title level={5}>{t("auto.current_liabilities")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={currentLiabilities} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}
            {longTermLiabilities.length > 0 && <><Typography.Title level={5}>{t("auto.long_term_liabilities")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={longTermLiabilities} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}
            {liabilities.length > 0 && <><Typography.Title level={5}>{t("auto.other_liabilities")}</Typography.Title><Table rowKey={r => `${r.code}`} columns={cols} dataSource={liabilities} loading={loading} pagination={false} style={{
        marginBottom: 16
      }} /></>}

            <Divider titlePlacement="left">{t("auto.equity")}</Divider>
            <Table rowKey={r => `${r.code}`} columns={cols} dataSource={equity} loading={loading} pagination={{
      pageSize: 20
    }} />
        </Card>;
};
export default BalanceSheet;