/**
 * Hardware Auto-Placement Service
 * Automatically calculates optimal positions for hinges, drawer slides, handles, and other hardware
 */

/**
 * Standard hardware placement rules based on industry best practices
 */
const PLACEMENT_RULES = {
    hinges: {
        // Distance from top/bottom edge of door
        margin: 100, // mm
        // For doors > 1200mm, add middle hinge
        middleHingeThreshold: 1200,
        // For doors > 2000mm, add 4th hinge
        fourthHingeThreshold: 2000,
        // Hinge types and their properties
        types: {
            'clip-top': { offset: 37, boreDiameter: 35, boreDepth: 13 },
            'soft-close': { offset: 37, boreDiameter: 35, boreDepth: 13 },
            'standard': { offset: 35, boreDiameter: 35, boreDepth: 12 }
        }
    },
    drawerSlides: {
        // Distance from bottom of drawer opening
        bottomMargin: 37, // mm (center of runner)
        // Types and their mounting requirements
        types: {
            'tandembox': { sideOffset: 16, loadCapacity: 30 }, // kg
            'standard': { sideOffset: 12.5, loadCapacity: 25 },
            'heavy-duty': { sideOffset: 16, loadCapacity: 50 }
        }
    },
    handles: {
        // Door handle positions
        door: {
            verticalPosition: 0.4, // 40% from top
            horizontalOffset: 40 // mm from edge
        },
        // Drawer handle positions
        drawer: {
            verticalPosition: 0.5, // center
            horizontalPosition: 'center' // or 'offset' for dual handles
        }
    },
    shelfPins: {
        // Distance from edges
        frontBackMargin: 37, // mm
        sideMargin: 37, // mm
        // Pin spacing options
        spacing: [32, 64] // mm (system 32 standard)
    }
};

/**
 * Calculate hinge positions for a door
 * @param {Object} door - Door dimensions { width, height }
 * @param {string} hingeType - Type of hinge
 * @param {string} side - 'left' or 'right' opening
 * @returns {Object[]} Array of hinge positions
 */
function calculateHingePositions(door, hingeType = 'clip-top', side = 'left') {
    const { height } = door;
    const rules = PLACEMENT_RULES.hinges;
    const hingeConfig = rules.types[hingeType] || rules.types['standard'];

    const positions = [];

    // Top hinge
    positions.push({
        id: 1,
        name: 'Top Hinge',
        yFromTop: rules.margin,
        yFromBottom: height - rules.margin,
        xOffset: side === 'left' ? hingeConfig.offset : door.width - hingeConfig.offset,
        side,
        type: hingeType,
        boreDiameter: hingeConfig.boreDiameter,
        boreDepth: hingeConfig.boreDepth
    });

    // Bottom hinge
    positions.push({
        id: 2,
        name: 'Bottom Hinge',
        yFromTop: height - rules.margin,
        yFromBottom: rules.margin,
        xOffset: side === 'left' ? hingeConfig.offset : door.width - hingeConfig.offset,
        side,
        type: hingeType,
        boreDiameter: hingeConfig.boreDiameter,
        boreDepth: hingeConfig.boreDepth
    });

    // Middle hinge for tall doors
    if (height > rules.middleHingeThreshold) {
        positions.push({
            id: 3,
            name: 'Middle Hinge',
            yFromTop: height / 2,
            yFromBottom: height / 2,
            xOffset: side === 'left' ? hingeConfig.offset : door.width - hingeConfig.offset,
            side,
            type: hingeType,
            boreDiameter: hingeConfig.boreDiameter,
            boreDepth: hingeConfig.boreDepth
        });
    }

    // Fourth hinge for very tall doors
    if (height > rules.fourthHingeThreshold) {
        // Distribute evenly
        positions.length = 0; // Reset
        const spacing = height / 4;
        for (let i = 1; i <= 4; i++) {
            positions.push({
                id: i,
                name: `Hinge ${i}`,
                yFromTop: spacing * i - spacing / 2,
                yFromBottom: height - (spacing * i - spacing / 2),
                xOffset: side === 'left' ? hingeConfig.offset : door.width - hingeConfig.offset,
                side,
                type: hingeType,
                boreDiameter: hingeConfig.boreDiameter,
                boreDepth: hingeConfig.boreDepth
            });
        }
    }

    return positions;
}

/**
 * Calculate drawer slide positions
 * @param {Object} cabinet - Cabinet dimensions { width, height, depth }
 * @param {Object[]} drawers - Array of drawer definitions { height, position }
 * @param {string} slideType - Type of drawer slide
 * @returns {Object[]} Array of drawer slide positions
 */
function calculateDrawerSlidePositions(cabinet, drawers, slideType = 'tandembox') {
    const rules = PLACEMENT_RULES.drawerSlides;
    const slideConfig = rules.types[slideType] || rules.types['standard'];

    const positions = [];
    let currentY = 0;

    drawers.forEach((drawer, index) => {
        const drawerId = index + 1;
        const drawerBottom = currentY + drawer.height;

        positions.push({
            id: drawerId,
            name: `Drawer ${drawerId} - Left Runner`,
            side: 'left',
            yFromBottom: currentY + rules.bottomMargin,
            xFromSide: slideConfig.sideOffset,
            length: cabinet.depth - 50, // Standard front clearance
            type: slideType,
            loadCapacity: slideConfig.loadCapacity
        });

        positions.push({
            id: drawerId + 100,
            name: `Drawer ${drawerId} - Right Runner`,
            side: 'right',
            yFromBottom: currentY + rules.bottomMargin,
            xFromSide: cabinet.width - slideConfig.sideOffset,
            length: cabinet.depth - 50,
            type: slideType,
            loadCapacity: slideConfig.loadCapacity
        });

        currentY = drawerBottom;
    });

    return positions;
}

/**
 * Calculate handle positions
 * @param {Object} panel - Panel dimensions { width, height }
 * @param {string} panelType - 'door' or 'drawer'
 * @param {string} handleType - Type of handle
 * @returns {Object[]} Array of handle positions
 */
function calculateHandlePositions(panel, panelType = 'door', handleType = 'bar') {
    const rules = PLACEMENT_RULES.handles[panelType] || PLACEMENT_RULES.handles.door;

    const positions = [];

    if (panelType === 'door') {
        positions.push({
            id: 1,
            name: 'Door Handle',
            yFromTop: panel.height * rules.verticalPosition,
            xFromEdge: rules.horizontalOffset,
            type: handleType,
            screwSpacing: handleType === 'bar' ? 128 : 0 // Common bar handle spacing
        });
    } else if (panelType === 'drawer') {
        positions.push({
            id: 1,
            name: 'Drawer Handle',
            yFromTop: panel.height * rules.verticalPosition,
            xFromEdge: panel.width / 2, // Center
            type: handleType,
            screwSpacing: handleType === 'bar' ? 128 : 0
        });
    }

    return positions;
}

/**
 * Calculate shelf pin positions
 * @param {Object} cabinet - Cabinet dimensions { width, height, depth }
 * @param {number} numberOfShelves - Number of adjustable shelves
 * @returns {Object[]} Array of shelf pin positions
 */
function calculateShelfPinPositions(cabinet, numberOfShelves = 2) {
    const rules = PLACEMENT_RULES.shelfPins;
    const positions = [];

    // Calculate usable height (minus top and bottom clearance)
    const topClearance = 50;
    const bottomClearance = 50;
    const usableHeight = cabinet.height - topClearance - bottomClearance;

    // Spacing between shelves
    const shelfSpacing = usableHeight / (numberOfShelves + 1);

    for (let shelf = 1; shelf <= numberOfShelves; shelf++) {
        const shelfY = bottomClearance + (shelfSpacing * shelf);

        // 4 pins per shelf (front-left, front-right, back-left, back-right)
        positions.push(
            {
                id: (shelf - 1) * 4 + 1,
                name: `Shelf ${shelf} - Front Left`,
                position: 'front-left',
                x: rules.sideMargin,
                y: shelfY,
                z: rules.frontBackMargin
            },
            {
                id: (shelf - 1) * 4 + 2,
                name: `Shelf ${shelf} - Front Right`,
                position: 'front-right',
                x: cabinet.width - rules.sideMargin,
                y: shelfY,
                z: rules.frontBackMargin
            },
            {
                id: (shelf - 1) * 4 + 3,
                name: `Shelf ${shelf} - Back Left`,
                position: 'back-left',
                x: rules.sideMargin,
                y: shelfY,
                z: cabinet.depth - rules.frontBackMargin
            },
            {
                id: (shelf - 1) * 4 + 4,
                name: `Shelf ${shelf} - Back Right`,
                position: 'back-right',
                x: cabinet.width - rules.sideMargin,
                y: shelfY,
                z: cabinet.depth - rules.frontBackMargin
            }
        );
    }

    return positions;
}

/**
 * Calculate all hardware positions for a complete cabinet
 * @param {Object} cabinet - Full cabinet specification
 * @returns {Object} Complete hardware placement plan
 */
function calculateAllHardwarePlacements(cabinet) {
    const {
        width = 600,
        height = 720,
        depth = 560,
        doors = [],
        drawers = [],
        shelves = 0,
        hingeType = 'clip-top',
        slideType = 'tandembox'
    } = cabinet;

    const placements = {
        cabinet: { width, height, depth },
        hinges: [],
        drawerSlides: [],
        handles: [],
        shelfPins: [],
        summary: {}
    };

    // Calculate hinges for each door
    doors.forEach((door, index) => {
        const doorHinges = calculateHingePositions(door, hingeType, door.side || (index === 0 ? 'left' : 'right'));
        doorHinges.forEach(h => {
            h.doorId = index + 1;
            placements.hinges.push(h);
        });

        // Handle for door
        const doorHandle = calculateHandlePositions(door, 'door');
        doorHandle.forEach(h => {
            h.doorId = index + 1;
            placements.handles.push(h);
        });
    });

    // Calculate drawer slides and handles
    if (drawers.length > 0) {
        placements.drawerSlides = calculateDrawerSlidePositions({ width, height, depth }, drawers, slideType);

        drawers.forEach((drawer, index) => {
            const drawerHandle = calculateHandlePositions(drawer, 'drawer');
            drawerHandle.forEach(h => {
                h.drawerId = index + 1;
                placements.handles.push(h);
            });
        });
    }

    // Calculate shelf pins
    if (shelves > 0) {
        placements.shelfPins = calculateShelfPinPositions({ width, height, depth }, shelves);
    }

    // Summary
    placements.summary = {
        totalHinges: placements.hinges.length,
        totalDrawerSlides: placements.drawerSlides.length,
        totalHandles: placements.handles.length,
        totalShelfPins: placements.shelfPins.length,
        totalHardwareItems: placements.hinges.length + placements.drawerSlides.length +
            placements.handles.length + placements.shelfPins.length
    };

    return placements;
}

/**
 * Generate drilling pattern for CNC
 * @param {Object} placements - Hardware placements from calculateAllHardwarePlacements
 * @returns {Object} CNC drilling instructions
 */
function generateDrillingPattern(placements) {
    const drillPoints = [];

    // Hinge bore holes
    placements.hinges.forEach(hinge => {
        drillPoints.push({
            type: 'bore',
            x: hinge.xOffset,
            y: hinge.yFromTop,
            diameter: hinge.boreDiameter,
            depth: hinge.boreDepth,
            description: `Hinge bore - ${hinge.name}`
        });
    });

    // Shelf pin holes
    placements.shelfPins.forEach(pin => {
        drillPoints.push({
            type: 'drill',
            x: pin.x,
            y: pin.y,
            diameter: 5, // Standard shelf pin diameter
            depth: 12,
            description: pin.name
        });
    });

    // Handle holes
    placements.handles.forEach(handle => {
        if (handle.screwSpacing > 0) {
            // Bar handle - two holes
            drillPoints.push({
                type: 'through',
                x: handle.xFromEdge - handle.screwSpacing / 2,
                y: handle.yFromTop,
                diameter: 5,
                depth: 'through',
                description: `${handle.name} - Left screw`
            });
            drillPoints.push({
                type: 'through',
                x: handle.xFromEdge + handle.screwSpacing / 2,
                y: handle.yFromTop,
                diameter: 5,
                depth: 'through',
                description: `${handle.name} - Right screw`
            });
        } else {
            // Knob - single hole
            drillPoints.push({
                type: 'through',
                x: handle.xFromEdge,
                y: handle.yFromTop,
                diameter: 5,
                depth: 'through',
                description: handle.name
            });
        }
    });

    return {
        totalDrillPoints: drillPoints.length,
        drillPoints: drillPoints.sort((a, b) => a.y - b.y) // Sort by Y for efficient machining
    };
}

module.exports = {
    PLACEMENT_RULES,
    calculateHingePositions,
    calculateDrawerSlidePositions,
    calculateHandlePositions,
    calculateShelfPinPositions,
    calculateAllHardwarePlacements,
    generateDrillingPattern
};
