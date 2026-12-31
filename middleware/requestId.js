// Per-request correlation ID middleware
// Generates or propagates an X-Request-Id for tracing across logs and audits

const { randomUUID } = require('crypto');

module.exports = function requestId(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const id = incoming && String(incoming).trim() ? incoming : randomUUID();
  req.id = id;
  res.setHeader('x-request-id', id);
  next();
};