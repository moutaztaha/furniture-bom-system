/**
 * Cut Sequence Optimization Service
 * Optimizes the order of cuts for CNC efficiency - minimizes tool changes,
 * travel distance, and respects grain direction
 */

/**
 * Cut types and their priorities
 * Lower priority executes first
 */
const CUT_PRIORITIES = {
    'rip': 1,       // Cuts along the grain (length-wise)
    'crosscut': 2,  // Cuts across the grain
    'edge': 3,      // Edge trimming
    'pocket': 4,    // Pocket cuts (usually require tool change)
    'bore': 5,      // Boring operations
    'groove': 6     // Groove cuts
};

/**
 * Tool types for different operations
 */
const TOOL_TYPES = {
    'rip': 'saw_blade',
    'crosscut': 'saw_blade',
    'edge': 'edge_router',
    'pocket': 'end_mill',
    'bore': 'drill_bit',
    'groove': 'slot_cutter'
};

/**
 * Calculate distance between two points
 */
function distance(p1, p2) {
    return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
}

/**
 * Nearest neighbor algorithm for path optimization
 * @param {Object[]} cuts - Array of cuts with start positions
 * @returns {Object[]} Optimized cut sequence
 */
function nearestNeighborPath(cuts) {
    if (cuts.length <= 1) return cuts;

    const visited = new Set();
    const result = [];

    // Start from origin (0, 0)
    let current = { x: 0, y: 0 };

    while (visited.size < cuts.length) {
        let nearest = null;
        let nearestDist = Infinity;
        let nearestIndex = -1;

        cuts.forEach((cut, index) => {
            if (!visited.has(index)) {
                const start = { x: cut.startX, y: cut.startY };
                const dist = distance(current, start);

                if (dist < nearestDist) {
                    nearestDist = dist;
                    nearest = cut;
                    nearestIndex = index;
                }
            }
        });

        if (nearest) {
            visited.add(nearestIndex);
            result.push({ ...nearest, travelDistance: nearestDist });
            current = { x: nearest.endX, y: nearest.endY };
        }
    }

    return result;
}

/**
 * Group cuts by tool type to minimize tool changes
 * @param {Object[]} cuts - Array of cuts
 * @returns {Object} Cuts grouped by tool
 */
function groupByTool(cuts) {
    const groups = {};

    cuts.forEach(cut => {
        const tool = TOOL_TYPES[cut.type] || 'saw_blade';
        if (!groups[tool]) {
            groups[tool] = [];
        }
        groups[tool].push(cut);
    });

    return groups;
}

/**
 * Optimize cut sequence for a single sheet
 * @param {Object[]} placements - Part placements on the sheet
 * @param {Object} sheetDimensions - Sheet width and height
 * @param {Object} options - Optimization options
 * @returns {Object} Optimized cut sequence
 */
function optimizeCutSequence(placements, sheetDimensions, options = {}) {
    const {
        kerf = 3,
        preferRipFirst = true,
        minimizeToolChanges = true,
        optimizePath = true
    } = options;

    // Generate all required cuts from placements
    const cuts = [];

    placements.forEach((placement, index) => {
        const { x, y, width, height, name, rotated } = placement;

        // Determine cut types based on orientation
        const isHorizontalCut = rotated ? width > height : height > width;

        // Left edge cut (vertical)
        cuts.push({
            id: `${index}-left`,
            partId: index,
            partName: name,
            type: isHorizontalCut ? 'crosscut' : 'rip',
            direction: 'vertical',
            startX: x,
            startY: y,
            endX: x,
            endY: y + height,
            length: height
        });

        // Right edge cut (vertical)
        cuts.push({
            id: `${index}-right`,
            partId: index,
            partName: name,
            type: isHorizontalCut ? 'crosscut' : 'rip',
            direction: 'vertical',
            startX: x + width + kerf,
            startY: y,
            endX: x + width + kerf,
            endY: y + height,
            length: height
        });

        // Top edge cut (horizontal)
        cuts.push({
            id: `${index}-top`,
            partId: index,
            partName: name,
            type: isHorizontalCut ? 'rip' : 'crosscut',
            direction: 'horizontal',
            startX: x,
            startY: y,
            endX: x + width,
            endY: y,
            length: width
        });

        // Bottom edge cut (horizontal)
        cuts.push({
            id: `${index}-bottom`,
            partId: index,
            partName: name,
            type: isHorizontalCut ? 'rip' : 'crosscut',
            direction: 'horizontal',
            startX: x,
            startY: y + height + kerf,
            endX: x + width,
            endY: y + height + kerf,
            length: width
        });
    });

    // Remove duplicate cuts (shared edges)
    const uniqueCuts = removeDuplicateCuts(cuts, kerf);

    // Sort by priority (rip before crosscut)
    let sortedCuts = [...uniqueCuts].sort((a, b) => {
        const priorityA = CUT_PRIORITIES[a.type] || 99;
        const priorityB = CUT_PRIORITIES[b.type] || 99;
        return priorityA - priorityB;
    });

    // Group by tool if minimizing tool changes
    let optimizedSequence;
    if (minimizeToolChanges) {
        const toolGroups = groupByTool(sortedCuts);
        optimizedSequence = [];

        // Process each tool group
        Object.entries(toolGroups).forEach(([tool, toolCuts]) => {
            const optimizedGroup = optimizePath
                ? nearestNeighborPath(toolCuts)
                : toolCuts;

            optimizedSequence.push({
                tool,
                cuts: optimizedGroup,
                toolChangeRequired: optimizedSequence.length > 0
            });
        });
    } else {
        optimizedSequence = [{
            tool: 'saw_blade',
            cuts: optimizePath ? nearestNeighborPath(sortedCuts) : sortedCuts,
            toolChangeRequired: false
        }];
    }

    // Calculate metrics
    const totalCuts = uniqueCuts.length;
    const totalLength = uniqueCuts.reduce((sum, c) => sum + c.length, 0);
    const totalTravel = calculateTotalTravel(optimizedSequence);
    const toolChanges = optimizedSequence.filter(g => g.toolChangeRequired).length;

    return {
        sheetDimensions,
        sequence: optimizedSequence,
        metrics: {
            totalCuts,
            totalCutLength: Math.round(totalLength),
            totalTravelDistance: Math.round(totalTravel),
            toolChanges,
            estimatedTime: estimateCuttingTime(totalLength, totalTravel, toolChanges)
        }
    };
}

/**
 * Remove duplicate cuts (shared edges between parts)
 */
function removeDuplicateCuts(cuts, tolerance = 3) {
    const unique = [];
    const seen = new Set();

    cuts.forEach(cut => {
        // Create a key for this cut position
        const key = `${cut.direction}-${Math.round(cut.startX / tolerance)}-${Math.round(cut.startY / tolerance)}-${Math.round(cut.endX / tolerance)}-${Math.round(cut.endY / tolerance)}`;

        if (!seen.has(key)) {
            seen.add(key);
            unique.push(cut);
        }
    });

    return unique;
}

/**
 * Calculate total travel distance for the sequence
 */
function calculateTotalTravel(sequence) {
    let total = 0;
    let current = { x: 0, y: 0 };

    sequence.forEach(group => {
        group.cuts.forEach(cut => {
            total += distance(current, { x: cut.startX, y: cut.startY });
            current = { x: cut.endX, y: cut.endY };
        });
    });

    // Return to origin
    total += distance(current, { x: 0, y: 0 });

    return total;
}

/**
 * Estimate cutting time in minutes
 */
function estimateCuttingTime(cutLength, travelDistance, toolChanges) {
    const cutSpeed = 500; // mm per second
    const travelSpeed = 1000; // mm per second (rapid)
    const toolChangeTime = 30; // seconds per change

    const cutTime = cutLength / cutSpeed;
    const travelTime = travelDistance / travelSpeed;
    const changeTime = toolChanges * toolChangeTime;

    return Math.round((cutTime + travelTime + changeTime) / 60 * 10) / 10; // minutes, 1 decimal
}

/**
 * Generate G-code for the cut sequence
 * @param {Object} optimizedSequence - Output from optimizeCutSequence
 * @param {Object} options - G-code options
 * @returns {string} G-code program
 */
function generateCutGCode(optimizedSequence, options = {}) {
    const {
        feedRate = 3000, // mm/min
        rapidRate = 6000,
        safeZ = 10,
        cutDepth = -3,
        spindleSpeed = 18000
    } = options;

    // Handle missing or empty data gracefully
    const metrics = optimizedSequence.metrics || { totalCuts: 0, estimatedTime: 0 };
    const sequence = optimizedSequence.sequence || [];

    const lines = [
        '; Generated by Cut Sequence Optimizer',
        `; Total cuts: ${metrics.totalCuts || 0}`,
        `; Estimated time: ${metrics.estimatedTime || 0} min`,
        '',
        'G21 ; mm mode',
        'G90 ; absolute positioning',
        `G0 Z${safeZ} ; safe height`,
        `S${spindleSpeed} M3 ; spindle on`,
        ''
    ];

    if (sequence.length === 0) {
        lines.push('; No cuts to process');
    }

    sequence.forEach((group, groupIndex) => {
        if (group.toolChangeRequired) {
            lines.push(`; TOOL CHANGE: ${group.tool}`);
            lines.push('M0 ; pause for tool change');
            lines.push('');
        }

        lines.push(`; Tool: ${group.tool || 'default'}`);

        (group.cuts || []).forEach((cut, cutIndex) => {
            lines.push(`; Cut ${groupIndex + 1}.${cutIndex + 1}: ${cut.partName || 'Part'} - ${cut.type || 'cut'}`);

            // Rapid to start position
            lines.push(`G0 X${(cut.startX || 0).toFixed(2)} Y${(cut.startY || 0).toFixed(2)}`);

            // Plunge
            lines.push(`G1 Z${cutDepth} F${feedRate / 2}`);

            // Cut
            lines.push(`G1 X${(cut.endX || 0).toFixed(2)} Y${(cut.endY || 0).toFixed(2)} F${feedRate}`);

            // Retract
            lines.push(`G0 Z${safeZ}`);
            lines.push('');
        });
    });

    // End program
    lines.push('G0 X0 Y0 ; return to origin');
    lines.push('M5 ; spindle off');
    lines.push('M30 ; program end');

    return lines.join('\n');
}

/**
 * Optimize cuts across multiple sheets
 * @param {Object[]} sheets - Array of sheets with placements
 * @param {Object} options - Optimization options
 * @returns {Object} Multi-sheet optimized sequence
 */
function optimizeMultiSheetSequence(sheets, options = {}) {
    const results = sheets.map((sheet, index) => ({
        sheetNumber: index + 1,
        ...optimizeCutSequence(sheet.placements, sheet.dimensions, options)
    }));

    const totalMetrics = {
        totalSheets: sheets.length,
        totalCuts: results.reduce((sum, r) => sum + r.metrics.totalCuts, 0),
        totalCutLength: results.reduce((sum, r) => sum + r.metrics.totalCutLength, 0),
        totalTravelDistance: results.reduce((sum, r) => sum + r.metrics.totalTravelDistance, 0),
        totalToolChanges: results.reduce((sum, r) => sum + r.metrics.toolChanges, 0),
        totalEstimatedTime: results.reduce((sum, r) => sum + r.metrics.estimatedTime, 0)
    };

    return {
        sheets: results,
        totalMetrics
    };
}

module.exports = {
    CUT_PRIORITIES,
    TOOL_TYPES,
    optimizeCutSequence,
    optimizeMultiSheetSequence,
    generateCutGCode,
    nearestNeighborPath,
    groupByTool
};
