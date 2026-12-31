import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Custom hook for client-side caching with TTL (Time To Live)
 * Reduces API calls by caching responses for a specified duration
 * 
 * @param {string} key - Unique cache key
 * @param {number} ttl - Time to live in milliseconds (default: 5 minutes)
 * @returns {object} - Cache operations and state
 */
export const useCache = (key, ttl = 5 * 60 * 1000) => {
  const [cache, setCache] = useState(() => {
    try {
      const stored = localStorage.getItem(`cache_${key}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Date.now() - parsed.timestamp < ttl) {
          return parsed.data;
        }
        localStorage.removeItem(`cache_${key}`);
      }
    } catch (error) {
      console.warn('Cache retrieval error:', error);
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const set = useCallback((data) => {
    try {
      const cacheData = {
        data,
        timestamp: Date.now()
      };
      localStorage.setItem(`cache_${key}`, JSON.stringify(cacheData));
      setCache(data);
      setError(null);
    } catch (error) {
      console.warn('Cache storage error:', error);
      setError(error);
    }
  }, [key]);

  const get = useCallback(() => {
    return cache;
  }, [cache]);

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(`cache_${key}`);
      setCache(null);
      setError(null);
    } catch (error) {
      console.warn('Cache clear error:', error);
    }
  }, [key]);

  const isValid = useCallback(() => {
    try {
      const stored = localStorage.getItem(`cache_${key}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        return Date.now() - parsed.timestamp < ttl;
      }
    } catch (error) {
      console.warn('Cache validation error:', error);
    }
    return false;
  }, [key, ttl]);

  return {
    data: cache,
    isLoading,
    error,
    set,
    get,
    clear,
    isValid
  };
};

/**
 * Custom hook for API caching with automatic fetching
 * Combines caching with API calls for seamless data management
 * 
 * @param {string} cacheKey - Unique cache key
 * @param {function} fetchFunction - Function to fetch data from API
 * @param {object} options - Configuration options
 * @returns {object} - Data, loading state, and cache operations
 */
export const useApiCache = (cacheKey, fetchFunction, options = {}) => {
  const {
    ttl = 5 * 60 * 1000, // 5 minutes default
    dependencies = [],
    autoFetch = true
  } = options;

  const { data: cachedData, set: setCachedData, clear: clearCache, isValid } = useCache(cacheKey, ttl);
  const [data, setData] = useState(cachedData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const fetchRef = useRef(fetchFunction);

  // Update fetch function reference
  useEffect(() => {
    fetchRef.current = fetchFunction;
  }, [fetchFunction]);

  const fetchData = useCallback(async (forceRefresh = false) => {
    // Return cached data if valid and not forcing refresh
    if (!forceRefresh && isValid() && cachedData) {
      setData(cachedData);
      return cachedData;
    }

    try {
      setIsLoading(true);
      setError(null);
      
      const result = await fetchRef.current();
      
      setCachedData(result);
      setData(result);
      
      return result;
    } catch (err) {
      console.error('API fetch error:', err);
      setError(err);
      
      // Return cached data if available, even if stale
      if (cachedData) {
        setData(cachedData);
        return cachedData;
      }
      
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [cachedData, isValid, setCachedData]);

  const refresh = useCallback(() => {
    return fetchData(true);
  }, [fetchData]);

  const invalidate = useCallback(() => {
    clearCache();
    setData(null);
  }, [clearCache]);

  // Auto-fetch on mount and dependency changes
  useEffect(() => {
    if (autoFetch) {
      fetchData();
    }
  }, [fetchData, autoFetch, ...dependencies]);

  return {
    data,
    isLoading,
    error,
    fetchData,
    refresh,
    invalidate,
    isCached: !!cachedData && isValid()
  };
};

/**
 * Cache manager for global cache operations
 */
export const CacheManager = {
  clearAll: () => {
    try {
      const keys = Object.keys(localStorage);
      keys.forEach(key => {
        if (key.startsWith('cache_')) {
          localStorage.removeItem(key);
        }
      });
    } catch (error) {
      console.warn('Cache clear all error:', error);
    }
  },

  clearByPattern: (pattern) => {
    try {
      const keys = Object.keys(localStorage);
      keys.forEach(key => {
        if (key.startsWith('cache_') && key.includes(pattern)) {
          localStorage.removeItem(key);
        }
      });
    } catch (error) {
      console.warn('Cache clear by pattern error:', error);
    }
  },

  getStats: () => {
    try {
      const keys = Object.keys(localStorage);
      const cacheKeys = keys.filter(key => key.startsWith('cache_'));
      
      let totalSize = 0;
      const caches = cacheKeys.map(key => {
        const data = localStorage.getItem(key);
        const size = new Blob([data]).size;
        totalSize += size;
        
        try {
          const parsed = JSON.parse(data);
          return {
            key: key.replace('cache_', ''),
            size,
            timestamp: parsed.timestamp,
            age: Date.now() - parsed.timestamp
          };
        } catch {
          return {
            key: key.replace('cache_', ''),
            size,
            timestamp: null,
            age: null
          };
        }
      });

      return {
        totalCaches: cacheKeys.length,
        totalSize,
        caches
      };
    } catch (error) {
      console.warn('Cache stats error:', error);
      return {
        totalCaches: 0,
        totalSize: 0,
        caches: []
      };
    }
  }
};

export default useCache;