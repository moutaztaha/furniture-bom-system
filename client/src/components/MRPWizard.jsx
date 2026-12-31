import { useLocalization } from "../context/LocalizationContext";
import React, { useState } from 'react';
import { Card, Form, InputNumber, Button, Space, Typography, Skeleton } from 'antd';
import api from '../services/api';
import toastError from '../utils/toastError';
const {
  Title,
  Text
} = Typography;
export default function MRPWizard() {
  const {
    t
  } = useLocalization();
  const [form] = Form.useForm();
  const [running, setRunning] = useState(false);
  const [createdCount, setCreatedCount] = useState(null);
  const onRun = async () => {
    try {
      const {
        horizon_days
      } = await form.validateFields();
      setRunning(true);
      setCreatedCount(null);
      const res = await api.post('/mrp/run', {
        horizon_days
      });
      const count = res?.data?.created ?? 0;
      setCreatedCount(count);
    } catch (e) {
      toastError(e, 'MRP run failed');
    } finally {
      setRunning(false);
    }
  };
  return <Card style={{
    marginBottom: 16
  }}>
      <Space orientation="vertical" style={{
      width: '100%'
    }}>
        <Title level={4}>{t("auto.mrp_wizard")}</Title>
        {running ? <Skeleton active paragraph={{
        rows: 2
      }} /> : <Form form={form} layout="inline" initialValues={{
        horizon_days: 30
      }}>
            <Form.Item name="horizon_days" label={t("auto.horizon_days")} rules={[{
          required: true
        }]}>
              <InputNumber min={1} max={365} />
            </Form.Item>
            <Form.Item>
              <Button type="primary" onClick={onRun}>{t("auto.run")}</Button>
            </Form.Item>
          </Form>}
        {createdCount != null && <Text>{createdCount}{t("auto.recommendations_created")}</Text>}
      </Space>
    </Card>;
}