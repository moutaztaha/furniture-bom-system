const NodeCache = require('node-cache');

// Create cache instances with different TTL settings
const shortCache = new NodeCache({ stdTTL: 300 }); // 5 minutes
const mediumCache = new NodeCache({ stdTTL: 1800 }); // 30 minutes
const longCache = new NodeCache({ stdTTL: 3600 }); // 1 hour

// Cache middleware factory
const createCacheMiddleware = (cacheInstance, keyGenerator, ttl) => {
    return (req, res, next) => {
        // Skip caching for non-GET requests
        if (req.method !== 'GET') {
            return next();
        }

        const cacheKey = keyGenerator ? keyGenerator(req) : `${req.originalUrl}`;
        const cachedData = cacheInstance.get(cacheKey);

        if (cachedData) {
            console.log(`Cache hit for key: ${cacheKey}`);
            return res.json(cachedData);
        }

        // Store original json method
        const originalJson = res.json;

        // Override json method to cache the response
        res.json = function(data) {
            // Cache the response data
            if (res.statusCode === 200 && data) {
                console.log(`Caching data for key: ${cacheKey}`);
                cacheInstance.set(cacheKey, data, ttl);
            }
            
            // Call original json method
            return originalJson.call(this, data);
        };

        next();
    };
};

// Predefined cache middleware for different use cases
const shortTermCache = createCacheMiddleware(shortCache, null, 300);
const mediumTermCache = createCacheMiddleware(mediumCache, null, 1800);
const longTermCache = createCacheMiddleware(longCache, null, 3600);

// Custom cache key generators
const materialsCacheKey = (req) => {
    const {
        search,
        page,
        pageSize,
        sortField,
        sortOrder,
        categoryId,
        subcategoryId,
        minCost,
        maxCost
    } = req.query;

    const normalizedSortField = (sortField || 'name').toLowerCase();
    const normalizedSortOrder = (sortOrder || 'ascend').toLowerCase();

    // Build a comprehensive cache key respecting all relevant query params
    return [
        'materials',
        `search:${(search || 'none').toLowerCase()}`,
        `cat:${categoryId || 'all'}`,
        `sub:${subcategoryId || 'all'}`,
        `page:${page || 1}`,
        `size:${pageSize || 10}`,
        `sort:${normalizedSortField}:${normalizedSortOrder}`,
        `cost:${isNaN(parseFloat(minCost)) ? 'min-all' : parseFloat(minCost)}:${isNaN(parseFloat(maxCost)) ? 'max-all' : parseFloat(maxCost)}`
    ].join('|');
};

const analyticsCacheKey = (req) => {
    const { period, type } = req.query;
    return `analytics:${type || 'all'}:${period || 'month'}`;
};

const inventoryCacheKey = (req) => {
    const { status, location } = req.query;
    return `inventory:${status || 'all'}:${location || 'all'}`;
};

// Specialized cache middleware
const materialsCache = createCacheMiddleware(mediumCache, materialsCacheKey, 1800);
const analyticsCache = createCacheMiddleware(longCache, analyticsCacheKey, 3600);
const inventoryCache = createCacheMiddleware(shortCache, inventoryCacheKey, 300);

// Cache invalidation helpers
const invalidateCache = (pattern) => {
    const keys = shortCache.keys().concat(mediumCache.keys()).concat(longCache.keys());
    const matchingKeys = keys.filter(key => key.includes(pattern));
    
    matchingKeys.forEach(key => {
        shortCache.del(key);
        mediumCache.del(key);
        longCache.del(key);
    });
    
    console.log(`Invalidated ${matchingKeys.length} cache entries matching pattern: ${pattern}`);
};

const invalidateMaterialsCache = () => invalidateCache('materials');
const invalidateInventoryCache = () => invalidateCache('inventory');
const invalidateAnalyticsCache = () => invalidateCache('analytics');
const invalidateSuppliersCache = () => invalidateCache('suppliers');

// Cache invalidation middleware for write operations
const invalidateCacheMiddleware = (patterns) => {
    return (req, res, next) => {
        // Store original json method
        const originalJson = res.json;

        // Override json method to invalidate cache after successful operations
        res.json = function(data) {
            // Invalidate cache only for successful operations
            if (res.statusCode >= 200 && res.statusCode < 300) {
                patterns.forEach(pattern => invalidateCache(pattern));
            }
            
            // Call original json method
            return originalJson.call(this, data);
        };

        next();
    };
};

// Cache statistics
const getCacheStats = () => {
    return {
        shortCache: {
            keys: shortCache.keys().length,
            hits: shortCache.getStats().hits,
            misses: shortCache.getStats().misses,
            hitRate: shortCache.getStats().hits / (shortCache.getStats().hits + shortCache.getStats().misses) || 0
        },
        mediumCache: {
            keys: mediumCache.keys().length,
            hits: mediumCache.getStats().hits,
            misses: mediumCache.getStats().misses,
            hitRate: mediumCache.getStats().hits / (mediumCache.getStats().hits + mediumCache.getStats().misses) || 0
        },
        longCache: {
            keys: longCache.keys().length,
            hits: longCache.getStats().hits,
            misses: longCache.getStats().misses,
            hitRate: longCache.getStats().hits / (longCache.getStats().hits + longCache.getStats().misses) || 0
        }
    };
};

// Clear all caches
const clearAllCaches = () => {
    shortCache.flushAll();
    mediumCache.flushAll();
    longCache.flushAll();
    console.log('All caches cleared');
};

module.exports = {
    // Cache middleware
    shortTermCache,
    mediumTermCache,
    longTermCache,
    materialsCache,
    analyticsCache,
    inventoryCache,
    
    // Cache invalidation
    invalidateCache,
    invalidateMaterialsCache,
    invalidateInventoryCache,
    invalidateAnalyticsCache,
    invalidateSuppliersCache,
    invalidateCacheMiddleware,
    
    // Cache management
    getCacheStats,
    clearAllCaches,
    
    // Cache instances (for direct access if needed)
    shortCache,
    mediumCache,
    longCache
};