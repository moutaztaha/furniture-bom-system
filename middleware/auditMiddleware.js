const { auditLogger, AUDIT_EVENTS, ENTITY_TYPES } = require('../utils/auditLogger');

// Basic middleware to capture request information for audit logging
const auditMiddleware = (req, res, next) => {
  // Store original methods
  const originalSend = res.send;
  const originalJson = res.json;

  // Extract user information (assuming it's available in req.user after authentication)
  const userId = req.user?.id || (req.headers && req.headers['x-user-id']) || null;
  const userIP = req.ip || req.connection?.remoteAddress || (req.headers && req.headers['x-forwarded-for']);
  const sessionId = req.session?.id || (req.headers && req.headers['x-session-id']) || null;

  // Store audit context in request
  req.auditContext = {
    userId,
    userIP,
    sessionId,
    method: req.method,
    url: req.url,
    userAgent: (req.headers && req.headers['user-agent']) || null,
    timestamp: new Date().toISOString(),
    requestId: req.id || (req.headers && req.headers['x-request-id']) || null
  };

  // Override response methods to capture response data
  res.send = function (data) {
    res.auditData = data;
    return originalSend.call(this, data);
  };

  res.json = function (data) {
    res.auditData = data;
    return originalJson.call(this, data);
  };

  next();
};

// Factory function for creating audit middleware with specific event and entity type
const createAuditMiddleware = (event, entityType) => {
  return async (req, res, next) => {
    // First apply basic audit middleware
    auditMiddleware(req, res, () => { });

    // Store specific audit info
    req.auditEvent = event;
    req.auditEntityType = entityType;

    // Override response methods to log the specific event
    const originalSend = res.send;
    const originalJson = res.json;

    const logAuditEvent = async (data) => {
      try {
        const { userId, userIP, requestId } = req.auditContext;

        // Log the specific audit event
        await auditLogger.log(event, entityType, null, {
          request: {
            method: req.method,
            url: req.url,
            body: req.body,
            query: req.query,
            requestId
          },
          response: data
        }, userId, userIP);
      } catch (error) {
        console.error('Audit logging error:', error);
      }
    };

    res.send = function (data) {
      logAuditEvent(data);
      return originalSend.call(this, data);
    };

    res.json = function (data) {
      logAuditEvent(data);
      return originalJson.call(this, data);
    };

    next();
  };
};

// Helper function to determine entity type from URL
const getEntityTypeFromUrl = (url) => {
  if (url.includes('/materials')) return ENTITY_TYPES.MATERIAL;
  if (url.includes('/boms')) return ENTITY_TYPES.BOM;
  if (url.includes('/orders')) return ENTITY_TYPES.ORDER;
  if (url.includes('/categories')) return ENTITY_TYPES.CATEGORY;
  if (url.includes('/subcategories')) return ENTITY_TYPES.SUBCATEGORY;
  if (url.includes('/bundles')) return ENTITY_TYPES.BUNDLE;
  if (url.includes('/users')) return ENTITY_TYPES.USER;
  if (url.includes('/reports')) return ENTITY_TYPES.REPORT;
  return 'unknown';
};

// Helper function to determine audit event from HTTP method and URL
const getAuditEvent = (method, url) => {
  switch (method) {
    case 'POST':
      if (url.includes('/export')) return AUDIT_EVENTS.EXPORT;
      if (url.includes('/import')) return AUDIT_EVENTS.IMPORT;
      if (url.includes('/search')) return AUDIT_EVENTS.SEARCH;
      return AUDIT_EVENTS.CREATE;
    case 'PUT':
    case 'PATCH':
      return AUDIT_EVENTS.UPDATE;
    case 'DELETE':
      return AUDIT_EVENTS.DELETE;
    case 'GET':
      if (url.includes('/search')) return AUDIT_EVENTS.SEARCH;
      if (url.includes('/export')) return AUDIT_EVENTS.EXPORT;
      return AUDIT_EVENTS.VIEW;
    default:
      return 'UNKNOWN';
  }
};

// Helper function to extract entity ID from URL
const getEntityIdFromUrl = (url, method) => {
  // For URLs like /api/materials/123, extract 123
  const matches = url.match(/\/(\d+)(?:\/|$)/);
  if (matches) {
    return matches[1];
  }

  // For POST requests, entity ID might be in response
  if (method === 'POST') {
    return null; // Will be set from response data
  }

  return null;
};

// Specific audit logging functions for different operations
const auditLog = {
  async create(req, res, entityType, entityData) {
    const { userId, userIP } = req.auditContext || {};
    const entityId = entityData.id || entityData._id;
    await auditLogger.logCreate(entityType, entityId, entityData, userId, userIP);
  },

  async update(req, res, entityType, entityId, oldData, newData) {
    const { userId, userIP } = req.auditContext || {};
    await auditLogger.logUpdate(entityType, entityId, oldData, newData, userId, userIP);
  },

  async delete(req, res, entityType, entityId, deletedData) {
    const { userId, userIP } = req.auditContext || {};
    await auditLogger.logDelete(entityType, entityId, deletedData, userId, userIP);
  },

  async view(req, res, entityType, entityId = null) {
    const { userId, userIP } = req.auditContext || {};
    await auditLogger.logView(entityType, entityId, userId, userIP);
  },

  async export(req, res, entityType, exportType, filters = {}) {
    const { userId, userIP } = req.auditContext || {};
    await auditLogger.logExport(entityType, exportType, filters, userId, userIP);
  },

  async import(req, res, entityType, importType, recordCount) {
    const { userId, userIP } = req.auditContext || {};
    await auditLogger.logImport(entityType, importType, recordCount, userId, userIP);
  },

  async search(req, res, entityType, searchQuery, resultCount) {
    const { userId, userIP } = req.auditContext || {};
    await auditLogger.logSearch(entityType, searchQuery, resultCount, userId, userIP);
  }
};

// Automatic audit logging middleware for standard CRUD operations
const autoAuditMiddleware = (entityType) => {
  return async (req, res, next) => {
    if (!req.auditContext) {
      auditMiddleware(req, res, () => { });
    }

    const originalSend = res.send;
    const originalJson = res.json;

    // Override response methods to capture and log data
    const auditResponse = async (data) => {
      try {
        const event = getAuditEvent(req.method, req.url);
        const entityId = getEntityIdFromUrl(req.url, req.method);
        const { userId, userIP } = req.auditContext;

        let parsedData = data;
        if (typeof data === 'string') {
          try {
            parsedData = JSON.parse(data);
          } catch (e) {
            parsedData = { response: data };
          }
        }

        switch (event) {
          case AUDIT_EVENTS.CREATE:
            if (parsedData && (parsedData.id || parsedData._id)) {
              await auditLogger.logCreate(
                entityType,
                parsedData.id || parsedData._id,
                parsedData,
                userId,
                userIP
              );
            }
            break;

          case AUDIT_EVENTS.UPDATE:
            if (entityId) {
              await auditLogger.logUpdate(
                entityType,
                entityId,
                req.body.oldData || {},
                req.body,
                userId,
                userIP
              );
            }
            break;

          case AUDIT_EVENTS.DELETE:
            if (entityId) {
              await auditLogger.logDelete(
                entityType,
                entityId,
                req.body || {},
                userId,
                userIP
              );
            }
            break;

          case AUDIT_EVENTS.VIEW:
            if (parsedData && Array.isArray(parsedData)) {
              // List view
              await auditLogger.logView(entityType, null, userId, userIP);
            } else if (entityId) {
              // Single item view
              await auditLogger.logView(entityType, entityId, userId, userIP);
            }
            break;

          case AUDIT_EVENTS.SEARCH:
            const searchQuery = req.query.search || req.body.search || '';
            const resultCount = Array.isArray(parsedData) ? parsedData.length :
              (parsedData.data && Array.isArray(parsedData.data)) ? parsedData.data.length : 0;
            await auditLogger.logSearch(entityType, searchQuery, resultCount, userId, userIP);
            break;

          case AUDIT_EVENTS.EXPORT:
            await auditLogger.logExport(
              entityType,
              req.query.format || 'unknown',
              req.query,
              userId,
              userIP
            );
            break;
        }
      } catch (error) {
        console.error('Audit logging error:', error);
      }
    };

    res.send = function (data) {
      auditResponse(data);
      return originalSend.call(this, data);
    };

    res.json = function (data) {
      auditResponse(data);
      return originalJson.call(this, data);
    };

    next();
  };
};

// Error audit logging
const auditError = async (req, error, entityType = null) => {
  try {
    const { userId, userIP, requestId } = req.auditContext || {};
    await auditLogger.log('ERROR', entityType || 'system', null, {
      error: error.message,
      stack: error.stack,
      url: req.url,
      method: req.method,
      body: req.body,
      requestId
    }, userId, userIP);
  } catch (auditError) {
    console.error('Failed to log error audit:', auditError);
  }
};

module.exports = {
  auditMiddleware: createAuditMiddleware, // Export the factory function as auditMiddleware
  autoAuditMiddleware,
  auditLog,
  auditError,
  getEntityTypeFromUrl,
  getAuditEvent,
  getEntityIdFromUrl,
  ENTITY_TYPES
};