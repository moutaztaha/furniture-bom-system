import { message } from 'antd';

export default function toastError(e, fallback = 'Operation failed') {
  const data = e?.response?.data;
  const status = e?.response?.status;
  const errMsg = data?.error || e?.message || fallback;
  const details = data?.details || data?.message;
  const code = data?.code || data?.error_code;
  const composed = `${errMsg}${details ? ' — ' + details : ''}${code ? ' (code: ' + code + ')' : ''}${status ? ' [HTTP ' + status + ']' : ''}`;
  try { message.error(composed); } catch (_) {}
  try {
    console.error('API error', { error: errMsg, details, code, status, url: e?.config?.url, method: e?.config?.method });
  } catch (_) {}
}