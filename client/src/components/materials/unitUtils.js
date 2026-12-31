/**
 * Unit Categories and Conversion Utilities
 * Extracted from Materials.js for reusability
 */

// Unit categories and their available units
export const UNIT_CATEGORIES = {
    COUNT: {
        name: 'Count/Pieces',
        units: ['pcs', 'each', 'units', 'items', 'pieces', 'holes']
    },
    LENGTH: {
        name: 'Length',
        units: ['mm', 'cm', 'm', 'in', 'ft', 'yd']
    },
    AREA: {
        name: 'Area',
        units: ['mm²', 'cm²', 'm²', 'in²', 'ft²']
    },
    VOLUME: {
        name: 'Volume',
        units: ['ml', 'l', 'cm³', 'm³', 'fl oz', 'gal']
    },
    WEIGHT: {
        name: 'Weight',
        units: ['g', 'kg', 'oz', 'lb']
    },
    PACKAGING: {
        name: 'Packaging',
        units: ['roll', 'sheet', 'box', 'pack', 'bundle', 'tube', 'bottle', 'bag', 'pallet', 'case']
    }
};

// Conversion factors (to base unit)
export const CONVERSION_FACTORS = {
    LENGTH: { base: 'mm', units: { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, yd: 914.4 } },
    AREA: { base: 'mm²', units: { 'mm²': 1, 'cm²': 100, 'm²': 1000000, 'in²': 645.16, 'ft²': 92903 } },
    VOLUME: { base: 'ml', units: { ml: 1, l: 1000, 'cm³': 1, 'm³': 1000000, 'fl oz': 29.574, 'gal': 3785.41 } },
    WEIGHT: { base: 'g', units: { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 } },
    COUNT: { base: 'pcs', units: { pcs: 1, each: 1, units: 1, items: 1, pieces: 1, holes: 1 } },
    PACKAGING: { base: 'unit', units: { unit: 1, pack: 1, box: 1, case: 1, pallet: 1, roll: 1, sheet: 1, bottle: 1, bundle: 1, tube: 1, bag: 1 } }
};

/**
 * Find the category for a given unit
 */
export const findCategoryForUnit = (unit) => {
    const u = (unit || '').toLowerCase();
    for (const [cat, data] of Object.entries(UNIT_CATEGORIES)) {
        if (data.units.map(x => x.toLowerCase()).includes(u)) return cat;
    }
    return null;
};

/**
 * Try to convert between units
 */
export const tryConvertUnits = (value, fromUnit, toUnit) => {
    const cat = findCategoryForUnit(fromUnit);
    if (!cat) return null;

    const factors = CONVERSION_FACTORS[cat];
    if (!factors) return null;

    const fromFactor = factors.units[fromUnit] || factors.units[fromUnit.toLowerCase()];
    const toFactor = factors.units[toUnit] || factors.units[toUnit.toLowerCase()];

    if (!fromFactor || !toFactor) return null;

    return (value * fromFactor) / toFactor;
};

/**
 * Get display name for a unit
 */
export const unitDisplayName = (unit) => {
    const displayNames = {
        'pcs': 'Pieces',
        'each': 'Each',
        'units': 'Units',
        'mm': 'Millimeters',
        'cm': 'Centimeters',
        'm': 'Meters',
        'in': 'Inches',
        'ft': 'Feet',
        'mm²': 'Square mm',
        'm²': 'Square m',
        'ml': 'Milliliters',
        'l': 'Liters',
        'g': 'Grams',
        'kg': 'Kilograms'
    };
    return displayNames[unit] || unit;
};

/**
 * Build conversion text for display
 */
export const buildConversionText = (material) => {
    if (!material.display_unit || material.display_unit === material.unit) {
        return null;
    }
    const converted = tryConvertUnits(material.quantity, material.unit, material.display_unit);
    if (converted === null) return null;

    return `(${converted.toFixed(2)} ${material.display_unit})`;
};
