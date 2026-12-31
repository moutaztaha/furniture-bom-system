import { useLocalization } from "../context/LocalizationContext";
import React from 'react';
import { Tag, Tooltip, Badge, Space } from 'antd';
import { CloudServerOutlined } from '@ant-design/icons';
import api from '../services/api';
const STATUS = {
  checking: {
    text: 'Checking',
    color: '#faad14',
    badge: 'processing'
  },
  ok: {
    text: 'Online',
    color: '#52c41a',
    badge: 'success'
  },
  down: {
    text: 'Offline',
    color: '#ff4d4f',
    badge: 'error'
  }
};

/**
 * Lightweight API health indicator that pings `/api/health`.
 * - Shows Online/Offline with latency in ms
 * - Auto-refreshes every 15s; clickable to retry immediately
 * - Compact mode renders a small status dot for mobile
 */
export default function ApiHealthIndicator({
  compact = false
}) {
  const {
    t
  } = useLocalization();
  const [statusKey, setStatusKey] = React.useState('checking');
  const [latencyMs, setLatencyMs] = React.useState(null);
  const [lastChecked, setLastChecked] = React.useState(null);
  const abortRef = React.useRef(null);
  const checkHealth = React.useCallback(async () => {
    // Abort any in-flight request
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch (_) {}
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStatusKey('checking');
    const start = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    try {
      await api.get('/health', {
        signal: controller.signal
      });
      const end = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      setLatencyMs(Math.round(end - start));
      setStatusKey('ok');
      setLastChecked(new Date());
    } catch (err) {
      const end = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      setLatencyMs(Math.round(end - start));
      setStatusKey('down');
      setLastChecked(new Date());
    }
  }, []);
  React.useEffect(() => {
    let intervalId;
    checkHealth();
    intervalId = setInterval(checkHealth, 60000); // 60s instead of 15s for better performance
    return () => {
      clearInterval(intervalId);
      if (abortRef.current) {
        try {
          abortRef.current.abort();
        } catch (_) {}
      }
    };
  }, [checkHealth]);
  const s = STATUS[statusKey] || STATUS.checking;
  const title = `API ${s.text}${latencyMs != null ? ` • ${latencyMs}ms` : ''}${lastChecked ? ` • ${lastChecked.toLocaleTimeString()}` : ''}`;
  if (compact) {
    return <Tooltip title={title} placement="bottom">
        <Space onClick={checkHealth} style={{
        cursor: 'pointer'
      }}>
          <Badge status={s.badge} />
          <CloudServerOutlined style={{
          color: s.color
        }} />
        </Space>
      </Tooltip>;
  }
  return <Tooltip title={`${title} • Click to retry`} placement="bottom">
      <Tag onClick={checkHealth} style={{
      cursor: 'pointer',
      marginRight: 0
    }} color={s.color}>
        <Space size={6}>
          <CloudServerOutlined />
          <span>{t("auto.api")}{s.text}{latencyMs != null ? ` ${latencyMs}ms` : ''}</span>
        </Space>
      </Tag>
    </Tooltip>;
}