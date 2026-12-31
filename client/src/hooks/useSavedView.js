import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';

export default function useSavedView(key) {
  const { apiCall, isAuthenticated } = useAuth();
  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(false);
  const hasToken = typeof window !== 'undefined' && !!localStorage.getItem('token');

  const load = useCallback(async () => {
    if (!isAuthenticated && !hasToken) return;
    try {
      setLoading(true);
      const res = await apiCall(`/auth/preferences/${encodeURIComponent(key)}`);
      if (res && res.value) setView(res.value);
    } catch (_) {}
    finally { setLoading(false); }
  }, [apiCall, isAuthenticated, hasToken, key]);

  const save = useCallback(async (value) => {
    if (!isAuthenticated && !hasToken) return;
    try {
      await apiCall(`/auth/preferences/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: JSON.stringify({ value })
      });
      setView(value);
    } catch (_) {}
  }, [apiCall, isAuthenticated, hasToken, key]);

  useEffect(() => { load(); }, [load]);

  return { view, loading, reload: load, save };
}
