import { useLocalization } from "../../context/LocalizationContext";
import React, { useState } from 'react';
import { Card, Button, Space, Typography, message, Input } from 'antd';
import { accountingAPI } from '../../services/api';
const {
  Text
} = Typography;
const InvoicePosting = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = useState(false);
  const [receiptId, setReceiptId] = useState('');
  const post = async () => {
    const id = Number(receiptId);
    if (!Number.isFinite(id) || id <= 0) {
      return message.warning('Enter a valid receipt ID');
    }
    setLoading(true);
    try {
      await accountingAPI.postInvoiceForReceipt(id);
      message.success('Invoice posted: GRNI cleared and AP credited');
      setReceiptId('');
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post invoice');
    } finally {
      setLoading(false);
    }
  };
  return <Card variant="borderless">
            <Space>
                <Text>{t("auto.receipt_id")}</Text>
                <Input value={receiptId} onChange={e => setReceiptId(e.target.value)} style={{
        width: 160
      }} />
                <Button type="primary" onClick={post} loading={loading}>{t("auto.post_invoice")}</Button>
            </Space>
            <div style={{
      marginTop: 12
    }}>
                <Text type="secondary">{t("auto.this_reclassifies_grni_to_ap_f")}</Text>
            </div>
        </Card>;
};
export default InvoicePosting;