/**
 * Joi-based API Validation Schemas
 * Comprehensive validation for all major API endpoints
 */

const Joi = require('joi');

/**
 * Validation middleware factory
 * @param {Joi.Schema} schema - Joi schema to validate against
 * @param {string} property - Request property to validate ('body', 'query', 'params')
 */
const validate = (schema, property = 'body') => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[property], {
            abortEarly: false,
            stripUnknown: true
        });

        if (error) {
            const errors = error.details.map(d => ({
                field: d.path.join('.'),
                message: d.message.replace(/"/g, "'")
            }));
            return res.status(400).json({
                error: 'Validation failed',
                details: errors
            });
        }

        req[property] = value;
        next();
    };
};

// ============================================
// Cabinet/Production Schemas
// ============================================

const cabinetSchemas = {
    createInstance: Joi.object({
        template_id: Joi.number().integer().positive().required(),
        name: Joi.string().min(1).max(255).required(),
        source_id: Joi.number().integer().positive().allow(null),
        params: Joi.object({
            width_mm: Joi.number().positive().max(10000),
            height_mm: Joi.number().positive().max(10000),
            depth_mm: Joi.number().positive().max(10000),
            thickness_mm: Joi.number().positive().max(100),
            shelf_count: Joi.number().integer().min(0).max(20),
            door_count: Joi.number().integer().min(0).max(10),
            material_id: Joi.number().integer().positive(),
            edge_banding_id: Joi.number().integer().positive().allow(null)
        })
    }),

    nestingJob: Joi.object({
        sheet_width_mm: Joi.number().positive().max(10000).default(2440),
        sheet_height_mm: Joi.number().positive().max(10000).default(1220),
        kerf_mm: Joi.number().min(0).max(20).default(3),
        algorithm: Joi.string().valid('guillotine', 'maxrects', 'skyline', 'ffd', 'genetic').default('guillotine'),
        use_net_size: Joi.boolean().default(true)
    }),

    gcodeExport: Joi.object({
        sheet_width_mm: Joi.number().positive().default(2440),
        sheet_height_mm: Joi.number().positive().default(1220),
        algorithm: Joi.string().valid('guillotine', 'maxrects', 'skyline', 'ffd', 'genetic').default('guillotine'),
        feedRate: Joi.number().positive().max(50000).default(3000),
        plungeRate: Joi.number().positive().max(10000).default(1000),
        cutDepth: Joi.number().positive().max(100).default(18),
        passDepth: Joi.number().positive().max(50).default(6),
        toolDiameter: Joi.number().positive().max(50).default(6),
        spindleSpeed: Joi.number().positive().max(50000).default(18000),
        safeZ: Joi.number().positive().max(100).default(5)
    })
};

// ============================================
// Accounting Schemas
// ============================================

const accountingSchemas = {
    account: Joi.object({
        code: Joi.string().min(1).max(20).required(),
        name: Joi.string().min(1).max(255).required(),
        type: Joi.string().valid('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE').required()
    }),

    journalEntry: Joi.object({
        date: Joi.date().iso().required(),
        description: Joi.string().min(1).max(500).required(),
        reference: Joi.string().max(100).allow(null, ''),
        lines: Joi.array().min(2).items(
            Joi.object({
                account_code: Joi.string().required(),
                debit: Joi.number().min(0).default(0),
                credit: Joi.number().min(0).default(0)
            })
        ).required()
    }),

    exchangeRate: Joi.object({
        from_currency: Joi.string().length(3).uppercase().required(),
        to_currency: Joi.string().length(3).uppercase().required(),
        rate: Joi.number().positive().required(),
        rate_date: Joi.date().iso().required()
    })
};

// ============================================
// Inventory Schemas
// ============================================

const inventorySchemas = {
    material: Joi.object({
        name: Joi.string().min(1).max(255).required(),
        sku: Joi.string().max(100).allow(null, ''),
        category_id: Joi.number().integer().positive().allow(null),
        unit: Joi.string().max(20).default('each'),
        cost_per_unit: Joi.number().min(0).default(0),
        quantity: Joi.number().min(0).default(0),
        reorder_point: Joi.number().min(0).default(0)
    }),

    adjustment: Joi.object({
        material_id: Joi.number().integer().positive().required(),
        quantity: Joi.number().required(),
        reason: Joi.string().max(500).required()
    })
};

// ============================================
// Order/Purchase Schemas
// ============================================

const orderSchemas = {
    order: Joi.object({
        customer_name: Joi.string().min(1).max(255).required(),
        customer_email: Joi.string().email().allow(null, ''),
        due_date: Joi.date().iso().allow(null),
        notes: Joi.string().max(2000).allow(null, '')
    }),

    purchaseOrder: Joi.object({
        supplier_id: Joi.number().integer().positive().required(),
        expected_date: Joi.date().iso().allow(null),
        items: Joi.array().min(1).items(
            Joi.object({
                material_id: Joi.number().integer().positive().required(),
                quantity: Joi.number().positive().required(),
                unit_price: Joi.number().min(0).required()
            })
        ).required()
    })
};

// ============================================
// Common Schemas
// ============================================

const commonSchemas = {
    id: Joi.object({
        id: Joi.number().integer().positive().required()
    }),

    pagination: Joi.object({
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(1000).default(50)
    }),

    dateRange: Joi.object({
        start_date: Joi.date().iso(),
        end_date: Joi.date().iso()
    })
};

module.exports = {
    validate,
    cabinetSchemas,
    accountingSchemas,
    inventorySchemas,
    orderSchemas,
    commonSchemas
};
