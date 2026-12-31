/**
 * Validation Middleware
 * Express middleware for validating requests using Joi schemas
 */

const Joi = require('joi');

/**
 * Create validation middleware for request body
 * @param {Joi.Schema} schema - Joi validation schema
 * @param {Object} options - Validation options
 * @returns {Function} Express middleware
 */
function validateBody(schema, options = {}) {
    const defaultOptions = {
        abortEarly: false, // Return all errors, not just the first one
        stripUnknown: true, // Remove unknown fields
        ...options
    };

    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, defaultOptions);

        if (error) {
            const errors = error.details.map(detail => ({
                field: detail.path.join('.'),
                message: detail.message,
                type: detail.type
            }));

            return res.status(400).json({
                error: 'Validation failed',
                details: errors
            });
        }

        // Replace body with validated value (with defaults applied)
        req.body = value;
        next();
    };
}

/**
 * Create validation middleware for query parameters
 * @param {Joi.Schema} schema - Joi validation schema
 * @param {Object} options - Validation options
 * @returns {Function} Express middleware
 */
function validateQuery(schema, options = {}) {
    const defaultOptions = {
        abortEarly: false,
        stripUnknown: true,
        ...options
    };

    return (req, res, next) => {
        const { error, value } = schema.validate(req.query, defaultOptions);

        if (error) {
            const errors = error.details.map(detail => ({
                field: detail.path.join('.'),
                message: detail.message,
                type: detail.type
            }));

            return res.status(400).json({
                error: 'Invalid query parameters',
                details: errors
            });
        }

        req.query = value;
        next();
    };
}

/**
 * Create validation middleware for URL parameters
 * @param {Joi.Schema} schema - Joi validation schema
 * @returns {Function} Express middleware
 */
function validateParams(schema) {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.params, {
            abortEarly: false
        });

        if (error) {
            const errors = error.details.map(detail => ({
                field: detail.path.join('.'),
                message: detail.message,
                type: detail.type
            }));

            return res.status(400).json({
                error: 'Invalid URL parameters',
                details: errors
            });
        }

        req.params = value;
        next();
    };
}

/**
 * Combined validation for body, query, and params
 * @param {Object} schemas - Object with body, query, params schemas
 * @returns {Function} Express middleware
 */
function validate(schemas) {
    return (req, res, next) => {
        const errors = [];

        if (schemas.body) {
            const { error, value } = schemas.body.validate(req.body, {
                abortEarly: false,
                stripUnknown: true
            });
            if (error) {
                errors.push(...error.details.map(d => ({
                    location: 'body',
                    field: d.path.join('.'),
                    message: d.message
                })));
            } else {
                req.body = value;
            }
        }

        if (schemas.query) {
            const { error, value } = schemas.query.validate(req.query, {
                abortEarly: false,
                stripUnknown: true
            });
            if (error) {
                errors.push(...error.details.map(d => ({
                    location: 'query',
                    field: d.path.join('.'),
                    message: d.message
                })));
            } else {
                req.query = value;
            }
        }

        if (schemas.params) {
            const { error, value } = schemas.params.validate(req.params, {
                abortEarly: false
            });
            if (error) {
                errors.push(...error.details.map(d => ({
                    location: 'params',
                    field: d.path.join('.'),
                    message: d.message
                })));
            } else {
                req.params = value;
            }
        }

        if (errors.length > 0) {
            return res.status(400).json({
                error: 'Validation failed',
                details: errors
            });
        }

        next();
    };
}

module.exports = {
    validateBody,
    validateQuery,
    validateParams,
    validate
};
