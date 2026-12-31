// Centralized configuration module
// Loads env vars, applies defaults, and validates critical settings

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const parseList = (value, defaults = []) => {
  if (!value) return defaults;
  return value.split(',').map(v => v.trim()).filter(Boolean);
};

const PORT = parseInt(process.env.PORT || '3001', 10);
const JWT_SECRET = process.env.JWT_SECRET || '';
const NODE_ENV = process.env.NODE_ENV || 'development';
const ENABLE_AUDIT = (process.env.ENABLE_AUDIT || 'false').toLowerCase() === 'true';
const CORS_ALLOWED_ORIGINS = parseList(process.env.CORS_ALLOWED_ORIGINS, [
  'http://localhost:3000',
  'http://localhost:3001'
]);

const RATE_LIMIT_AUTH_MAX = parseInt(process.env.RATE_LIMIT_AUTH_MAX || '100', 10);
const RATE_LIMIT_AUTH_WINDOW_MS = parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS || String(15 * 60 * 1000), 10);
const RATE_LIMIT_EXPORT_MAX = parseInt(process.env.RATE_LIMIT_EXPORT_MAX || '60', 10);
const RATE_LIMIT_EXPORT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_EXPORT_WINDOW_MS || String(15 * 60 * 1000), 10);


function validateRequired() {
  const errors = [];
  if (NODE_ENV === 'production' && !JWT_SECRET) {
    errors.push('JWT_SECRET is required in production');
  }
  if (!Number.isFinite(PORT)) {
    errors.push('PORT must be a number');
  }
  if (errors.length) {
    const message = `Configuration validation failed: ${errors.join('; ')}`;
    // Throwing here will stop startup early with a clear message
    throw new Error(message);
  }
}

validateRequired();

module.exports = {
  PORT,
  JWT_SECRET,
  NODE_ENV,
  ENABLE_AUDIT,
  CORS_ALLOWED_ORIGINS,
  RATE_LIMIT_AUTH_MAX,
  RATE_LIMIT_AUTH_WINDOW_MS,
  RATE_LIMIT_EXPORT_MAX,
  RATE_LIMIT_EXPORT_WINDOW_MS,
};