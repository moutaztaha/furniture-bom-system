/**
 * Unit Conversion System for BOM Management
 * Handles conversions between different units for materials
 */

// Predefined unit categories and conversion factors
const UNIT_CATEGORIES = {
    WEIGHT: {
        name: 'Weight',
        baseUnit: 'g', // grams as base unit
        units: {
            'mg': { name: 'Milligrams', factor: 0.001 },
            'g': { name: 'Grams', factor: 1 },
            'kg': { name: 'Kilograms', factor: 1000 },
            'lb': { name: 'Pounds', factor: 453.592 },
            'oz': { name: 'Ounces', factor: 28.3495 }
        }
    },
    VOLUME: {
        name: 'Volume',
        baseUnit: 'ml', // milliliters as base unit
        units: {
            'ml': { name: 'Milliliters', factor: 1 },
            'l': { name: 'Liters', factor: 1000 },
            'gal': { name: 'Gallons', factor: 3785.41 },
            'qt': { name: 'Quarts', factor: 946.353 },
            'pt': { name: 'Pints', factor: 473.176 },
            'fl_oz': { name: 'Fluid Ounces', factor: 29.5735 }
        }
    },
    LENGTH: {
        name: 'Length',
        baseUnit: 'mm', // millimeters as base unit
        units: {
            'mm': { name: 'Millimeters', factor: 1 },
            'cm': { name: 'Centimeters', factor: 10 },
            'm': { name: 'Meters', factor: 1000 },
            'in': { name: 'Inches', factor: 25.4 },
            'ft': { name: 'Feet', factor: 304.8 },
            'yd': { name: 'Yards', factor: 914.4 }
        }
    },
    AREA: {
        name: 'Area',
        baseUnit: 'sq_mm', // square millimeters as base unit
        units: {
            'sq_mm': { name: 'Square Millimeters', factor: 1 },
            'sq_cm': { name: 'Square Centimeters', factor: 100 },
            'sq_m': { name: 'Square Meters', factor: 1000000 },
            'sq_in': { name: 'Square Inches', factor: 645.16 },
            'sq_ft': { name: 'Square Feet', factor: 92903.04 }
        }
    },
    // New TIME category for machine cost center units
    TIME: {
        name: 'Time',
        baseUnit: 'min',
        units: {
            'min': { name: 'Minutes', factor: 1 },
            'hour': { name: 'Hours', factor: 60 }
        }
    },
    COUNT: {
        name: 'Count',
        baseUnit: 'pcs', // pieces as base unit
        units: {
            'pcs': { name: 'Pieces', factor: 1 },
            'pair': { name: 'Pairs', factor: 2 },
            'dozen': { name: 'Dozen', factor: 12 },
            'gross': { name: 'Gross', factor: 144 },
            'hundred': { name: 'Hundred', factor: 100 },
            'thousand': { name: 'Thousand', factor: 1000 },
            // New unit for drilling hole counts
            'holes': { name: 'Holes', factor: 1 }
        }
    },
    PACKAGING: {
        name: 'Packaging',
        baseUnit: 'unit', // individual unit as base
        units: {
            'unit': { name: 'Unit', factor: 1 },
            'pack': { name: 'Pack', factor: 1 }, // Custom factor per material
            'box': { name: 'Box', factor: 1 }, // Custom factor per material
            'case': { name: 'Case', factor: 1 }, // Custom factor per material
            'pallet': { name: 'Pallet', factor: 1 }, // Custom factor per material
            'roll': { name: 'Roll', factor: 1 }, // Custom factor per material
            'sheet': { name: 'Sheet', factor: 1 },
            'bottle': { name: 'Bottle', factor: 1 },
            'bundle': { name: 'Bundle', factor: 1 }, // Example: new unit
            'tube': { name: 'Tube', factor: 1 }, // Example: new unit
            'bag': { name: 'Bag', factor: 1 } // Example: new unit
        }
    }
};

// Common material-specific conversions
const MATERIAL_CONVERSIONS = {
    'edge_banding_glue': {
        category: 'WEIGHT',
        baseUnit: 'g',
        bomUnit: 'g',
        purchaseUnit: 'kg',
        purchasePackSize: 25, // 25kg per packet
        conversions: {
            'packet_25kg': { name: '25KG Packet', factor: 25000 } // 25kg = 25000g
        }
    },
    'wood_glue': {
        category: 'VOLUME',
        baseUnit: 'ml',
        bomUnit: 'ml',
        purchaseUnit: 'bottle',
        purchasePackSize: 500, // 500ml per bottle
        conversions: {
            'bottle_500ml': { name: '500ml Bottle', factor: 500 }
        }
    },
    'screws': {
        category: 'COUNT',
        baseUnit: 'pcs',
        bomUnit: 'pcs',
        purchaseUnit: 'box',
        purchasePackSize: 100, // 100 pieces per box
        conversions: {
            'box_100pcs': { name: '100pcs Box', factor: 100 }
        }
    }
};

/**
 * Get all available units for a category
 * @param {string} category - Unit category
 * @returns {Object} Available units with conversion factors
 */
function getUnitsForCategory(category) {
    if (!UNIT_CATEGORIES[category]) {
        throw new Error(`Unknown unit category: ${category}`);
    }
    return UNIT_CATEGORIES[category].units;
}

/**
 * Get unit category for a specific unit
 * @param {string} unit - Unit code
 * @returns {string|null} Category name or null if not found
 */
function getCategoryForUnit(unit) {
    for (const [categoryName, category] of Object.entries(UNIT_CATEGORIES)) {
        if (category.units[unit]) {
            return categoryName;
        }
    }
    return null;
}

/**
 * Convert between units within the same category
 * @param {number} value - Value to convert
 * @param {string} fromUnit - Source unit
 * @param {string} toUnit - Target unit
 * @param {Object} customConversions - Custom conversion factors
 * @returns {number} Converted value
 */
function convertUnits(value, fromUnit, toUnit, customConversions = {}) {
    if (fromUnit === toUnit) {
        return value;
    }

    // Check custom conversions first
    if (customConversions[fromUnit] && customConversions[toUnit]) {
        const fromFactor = customConversions[fromUnit].factor;
        const toFactor = customConversions[toUnit].factor;
        return (value * fromFactor) / toFactor;
    }

    // Find category for units
    const category = getCategoryForUnit(fromUnit);
    if (!category || category !== getCategoryForUnit(toUnit)) {
        throw new Error(`Cannot convert between ${fromUnit} and ${toUnit} - different categories or unknown units`);
    }

    const units = UNIT_CATEGORIES[category].units;
    const fromFactor = units[fromUnit].factor;
    const toFactor = units[toUnit].factor;

    return (value * fromFactor) / toFactor;
}

/**
 * Convert to base unit for a category
 * @param {number} value - Value to convert
 * @param {string} unit - Source unit
 * @param {Object} customConversions - Custom conversion factors
 * @returns {number} Value in base unit
 */
function convertToBaseUnit(value, unit, customConversions = {}) {
    if (customConversions[unit]) {
        return value * customConversions[unit].factor;
    }

    const category = getCategoryForUnit(unit);
    if (!category) {
        throw new Error(`Unknown unit: ${unit}`);
    }

    const baseUnit = UNIT_CATEGORIES[category].baseUnit;
    return convertUnits(value, unit, baseUnit);
}

/**
 * Convert from base unit to target unit
 * @param {number} value - Value in base unit
 * @param {string} targetUnit - Target unit
 * @param {Object} customConversions - Custom conversion factors
 * @returns {number} Converted value
 */
function convertFromBaseUnit(value, targetUnit, customConversions = {}) {
    if (customConversions[targetUnit]) {
        return value / customConversions[targetUnit].factor;
    }

    const category = getCategoryForUnit(targetUnit);
    if (!category) {
        throw new Error(`Unknown unit: ${targetUnit}`);
    }

    const baseUnit = UNIT_CATEGORIES[category].baseUnit;
    return convertUnits(value, baseUnit, targetUnit);
}

/**
 * Calculate purchase quantity needed based on BOM requirements
 * @param {number} bomQuantity - Quantity needed in BOM unit
 * @param {string} bomUnit - BOM unit
 * @param {string} purchaseUnit - Purchase unit
 * @param {number} purchasePackSize - Size of purchase package
 * @param {Object} customConversions - Custom conversion factors
 * @returns {Object} Purchase calculation result
 */
function calculatePurchaseQuantity(bomQuantity, bomUnit, purchaseUnit, purchasePackSize, customConversions = {}) {
    // Determine how many BOM units are contained in one purchase unit
    const packMul = Number(purchasePackSize) > 0 ? Number(purchasePackSize) : 1;
    let unitsPerPurchaseUnit = packMul;
    try {
        if (purchaseUnit && bomUnit) {
            if (purchaseUnit === bomUnit) {
                unitsPerPurchaseUnit = packMul; // e.g., pair -> pcs via pack size
            } else {
                // Try to convert 1 purchase unit to BOM unit using conversions
                let conv;
                try {
                    conv = convertUnits(1, purchaseUnit, bomUnit, customConversions);
                } catch (_) {
                    conv = null;
                }
                if (typeof conv === 'number' && isFinite(conv) && conv > 0) {
                    unitsPerPurchaseUnit = conv * packMul;
                } else {
                    // Cross-category or undefined conversion: rely solely on pack size
                    unitsPerPurchaseUnit = packMul;
                }
            }
        }
    } catch (_) {
        unitsPerPurchaseUnit = packMul;
    }

    // Purchase units needed (not rounded): how many purchase units are required
    const purchaseUnitsNeededRaw = unitsPerPurchaseUnit > 0 ? (bomQuantity / unitsPerPurchaseUnit) : bomQuantity;
    const packagesNeeded = Math.ceil(purchaseUnitsNeededRaw);

    // Total BOM units covered by purchased packages
    const totalPurchaseQuantity = packagesNeeded * unitsPerPurchaseUnit;
    const excessQuantity = totalPurchaseQuantity - bomQuantity;

    return {
        bomQuantity,
        bomUnit,
        // decimal purchase units needed before rounding up to whole packages
        purchaseQuantityNeeded: Math.round(purchaseUnitsNeededRaw * 1000) / 1000,
        purchaseUnit,
        packagesNeeded,
        purchasePackSize: packMul,
        totalPurchaseQuantity,
        excessQuantity: Math.round(excessQuantity * 1000) / 1000
    };
}

/**
 * Get material conversion configuration
 * @param {string} materialType - Material type key
 * @returns {Object|null} Conversion configuration or null
 */
function getMaterialConversion(materialType) {
    return MATERIAL_CONVERSIONS[materialType] || null;
}

/**
 * Format unit display name
 * @param {string} unit - Unit code
 * @param {Object} customConversions - Custom conversion factors
 * @returns {string} Display name
 */
function formatUnitName(unit, customConversions = {}) {
    if (customConversions[unit]) {
        return customConversions[unit].name;
    }

    const category = getCategoryForUnit(unit);
    if (category && UNIT_CATEGORIES[category].units[unit]) {
        return UNIT_CATEGORIES[category].units[unit].name;
    }

    return unit.toUpperCase();
}

module.exports = {
    UNIT_CATEGORIES,
    MATERIAL_CONVERSIONS,
    getUnitsForCategory,
    getCategoryForUnit,
    convertUnits,
    convertToBaseUnit,
    convertFromBaseUnit,
    calculatePurchaseQuantity,
    getMaterialConversion,
    formatUnitName
};