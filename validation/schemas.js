/**
 * Joi Validation Schemas
 * Centralized validation schemas for all API endpoints
 */

const Joi = require('joi');

// ==================== COMMON SCHEMAS ====================

const idParam = Joi.object({
    id: Joi.number().integer().positive().required()
});

const paginationQuery = Joi.object({
    limit: Joi.number().integer().min(1).max(200).default(50),
    offset: Joi.number().integer().min(0).default(0)
});

// ==================== MATERIALS ====================

const materialCreate = Joi.object({
    name: Joi.string().min(1).max(255).required(),
    description: Joi.string().max(1000).allow('', null),
    category_id: Joi.number().integer().positive().allow(null),
    price: Joi.number().min(0).required(),
    unit: Joi.string().max(50).default('pcs'),
    stock_quantity: Joi.number().min(0).default(0),
    reorder_point: Joi.number().min(0).default(0),
    supplier_id: Joi.number().integer().positive().allow(null),
    sku: Joi.string().max(100).allow('', null),
    barcode: Joi.string().max(100).allow('', null)
});

const materialUpdate = materialCreate.fork(
    ['name', 'price'],
    (schema) => schema.optional()
);

const priceHistoryCreate = Joi.object({
    price: Joi.number().min(0).required(),
    effective_date: Joi.date().iso().allow(null),
    notes: Joi.string().max(500).allow('', null)
});

// ==================== BOMs ====================

const bomCreate = Joi.object({
    name: Joi.string().min(1).max(255).required(),
    description: Joi.string().max(1000).allow('', null),
    parent_id: Joi.number().integer().positive().allow(null)
});

const bomItemCreate = Joi.object({
    material_id: Joi.number().integer().positive().required(),
    quantity: Joi.number().positive().required(),
    unit: Joi.string().max(50).default('pcs'),
    unit_cost: Joi.number().min(0).allow(null),
    notes: Joi.string().max(500).allow('', null)
});

const bomVersionCreate = Joi.object({
    notes: Joi.string().max(1000).allow('', null),
    created_by: Joi.number().integer().positive().allow(null)
});

// ==================== ORDERS ====================

const orderCreate = Joi.object({
    bom_id: Joi.number().integer().positive().allow(null),
    customer_name: Joi.string().max(255).allow('', null),
    status: Joi.string().valid('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED').default('PENDING'),
    due_date: Joi.date().iso().allow(null),
    notes: Joi.string().max(2000).allow('', null),
    priority: Joi.number().integer().min(1).max(5).default(3)
});

const orderStatusUpdate = Joi.object({
    status: Joi.string().valid('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED').required()
});

// ==================== CABINETS ====================

const cabinetInstanceCreate = Joi.object({
    template_id: Joi.number().integer().positive().required(),
    name: Joi.string().min(1).max(255).required(),
    width_mm: Joi.number().positive().min(100).max(5000),
    height_mm: Joi.number().positive().min(100).max(3000),
    depth_mm: Joi.number().positive().min(100).max(1000),
    door_count: Joi.number().integer().min(0).max(4),
    drawer_count: Joi.number().integer().min(0).max(10),
    shelf_count: Joi.number().integer().min(0).max(10),
    notes: Joi.string().max(1000).allow('', null)
});

const nestingJob = Joi.object({
    sheet_width_mm: Joi.number().positive().default(2440),
    sheet_height_mm: Joi.number().positive().default(1220),
    kerf_mm: Joi.number().min(0).max(10).default(3),
    algorithm: Joi.string().valid('guillotine', 'maxrects', 'skyline', 'ffd', 'genetic').default('guillotine'),
    edge_banding_thickness_mm: Joi.number().min(0).max(5).default(0.5),
    parts: Joi.array().items(
        Joi.object({
            id: Joi.alternatives().try(Joi.string(), Joi.number()).required(),
            width: Joi.number().positive().required(),
            height: Joi.number().positive().required(),
            qty: Joi.number().integer().positive().default(1),
            name: Joi.string().max(255).allow('', null),
            material_id: Joi.number().integer().positive().allow(null),
            grain_direction: Joi.string().valid('horizontal', 'vertical', 'none').default('none'),
            edge_left: Joi.boolean().default(false),
            edge_right: Joi.boolean().default(false),
            edge_top: Joi.boolean().default(false),
            edge_bottom: Joi.boolean().default(false)
        })
    ).min(1).required()
});

// ==================== CNC ====================

const hardwareCalculation = Joi.object({
    width: Joi.number().positive().required(),
    height: Joi.number().positive().required(),
    depth: Joi.number().positive().required(),
    doors: Joi.array().items(
        Joi.object({
            width: Joi.number().positive().required(),
            height: Joi.number().positive().required(),
            side: Joi.string().valid('left', 'right').default('left')
        })
    ).default([]),
    drawers: Joi.array().items(
        Joi.object({
            width: Joi.number().positive().required(),
            height: Joi.number().positive().required()
        })
    ).default([]),
    shelves: Joi.number().integer().min(0).max(10).default(0),
    hingeType: Joi.string().valid('clip-top', 'soft-close', 'standard').default('clip-top'),
    slideType: Joi.string().valid('tandembox', 'standard', 'heavy-duty').default('tandembox')
});

const cutSequenceOptimization = Joi.object({
    placements: Joi.array().items(
        Joi.object({
            x: Joi.number().min(0).required(),
            y: Joi.number().min(0).required(),
            width: Joi.number().positive().required(),
            height: Joi.number().positive().required(),
            name: Joi.string().max(255).allow('', null),
            rotated: Joi.boolean().default(false)
        })
    ).min(1).required(),
    sheetDimensions: Joi.object({
        width: Joi.number().positive().required(),
        height: Joi.number().positive().required()
    }).required(),
    options: Joi.object({
        kerf: Joi.number().min(0).max(10).default(3),
        preferRipFirst: Joi.boolean().default(true),
        minimizeToolChanges: Joi.boolean().default(true),
        optimizePath: Joi.boolean().default(true)
    }).default({})
});

// ==================== ACCOUNTING ====================

const journalEntryCreate = Joi.object({
    entry_date: Joi.date().iso().required(),
    description: Joi.string().max(500).allow('', null),
    reference: Joi.string().max(100).allow('', null),
    currency: Joi.string().length(3).uppercase().default('EGP'),
    lines: Joi.array().items(
        Joi.object({
            account_code: Joi.string().required(),
            debit_amount: Joi.number().min(0).default(0),
            credit_amount: Joi.number().min(0).default(0),
            description: Joi.string().max(255).allow('', null)
        })
    ).min(2).required()
});

const invoiceCreate = Joi.object({
    receipt_id: Joi.number().integer().positive().allow(null),
    supplier_id: Joi.number().integer().positive().allow(null),
    invoice_no: Joi.string().max(100).allow('', null),
    invoice_date: Joi.date().iso().allow(null),
    currency: Joi.string().length(3).uppercase().default('EGP'),
    total_amount: Joi.number().positive().required(),
    subtotal_amount: Joi.number().min(0).allow(null),
    tax_rate: Joi.number().min(0).max(100).allow(null),
    tax_amount: Joi.number().min(0).allow(null),
    is_tax_inclusive: Joi.boolean().default(false),
    tax_code: Joi.string().max(50).allow('', null),
    status: Joi.string().valid('DRAFT', 'POSTED', 'VOID').default('DRAFT')
});

// ==================== EXPORTS ====================

module.exports = {
    // Common
    idParam,
    paginationQuery,

    // Materials
    materialCreate,
    materialUpdate,
    priceHistoryCreate,

    // BOMs
    bomCreate,
    bomItemCreate,
    bomVersionCreate,

    // Orders
    orderCreate,
    orderStatusUpdate,

    // Cabinets
    cabinetInstanceCreate,
    nestingJob,

    // CNC
    hardwareCalculation,
    cutSequenceOptimization,

    // Accounting
    journalEntryCreate,
    invoiceCreate
};
