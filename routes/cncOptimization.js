/**
 * CNC Optimization Routes
 * API endpoints for hardware auto-placement and cut sequence optimization
 */

const express = require('express');
const router = express.Router();
const { getDatabase } = require('../database/init');
const {
    calculateAllHardwarePlacements,
    calculateHingePositions,
    calculateDrawerSlidePositions,
    calculateShelfPinPositions,
    generateDrillingPattern,
    PLACEMENT_RULES
} = require('../services/hardwareAutoPlacement');
const {
    optimizeCutSequence,
    optimizeMultiSheetSequence,
    generateCutGCode
} = require('../services/cutSequenceOptimizer');

// ==================== HARDWARE AUTO-PLACEMENT ====================

// Get hardware placement rules/defaults
router.get('/hardware/rules', (req, res) => {
    res.json(PLACEMENT_RULES);
});

// Calculate hardware placements for a cabinet
router.post('/hardware/calculate', (req, res) => {
    try {
        const {
            width = 600,
            height = 720,
            depth = 560,
            doors = [],
            drawers = [],
            shelves = 0,
            hingeType = 'clip-top',
            slideType = 'tandembox'
        } = req.body;

        const placements = calculateAllHardwarePlacements({
            width, height, depth,
            doors, drawers, shelves,
            hingeType, slideType
        });

        res.json(placements);
    } catch (error) {
        console.error('Hardware calculation error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Calculate hardware placements for a cabinet instance by ID
router.get('/hardware/cabinet/:id', async (req, res) => {
    try {
        const cabinetId = req.params.id;
        const db = await getDatabase();

        // Get cabinet instance
        const cabinet = await new Promise((resolve, reject) => {
            db.get(
                'SELECT * FROM cabinet_instances WHERE id = ?',
                [cabinetId],
                (err, row) => err ? reject(err) : resolve(row)
            );
        });

        if (!cabinet) {
            return res.status(404).json({ error: 'Cabinet not found' });
        }

        // Determine doors and drawers from cabinet type/configuration
        const doors = [];
        const drawers = [];

        // Simple logic - can be expanded based on cabinet design data
        if (cabinet.door_count && cabinet.door_count > 0) {
            for (let i = 0; i < cabinet.door_count; i++) {
                doors.push({
                    width: cabinet.door_width || (cabinet.width_mm / cabinet.door_count - 3),
                    height: cabinet.height_mm - 4, // Standard gap
                    side: i === 0 ? 'left' : 'right'
                });
            }
        }

        if (cabinet.drawer_count && cabinet.drawer_count > 0) {
            const drawerHeight = Math.floor((cabinet.height_mm - 50) / cabinet.drawer_count);
            for (let i = 0; i < cabinet.drawer_count; i++) {
                drawers.push({
                    width: cabinet.width_mm - 32, // Tandembox standard
                    height: drawerHeight
                });
            }
        }

        const placements = calculateAllHardwarePlacements({
            width: cabinet.width_mm,
            height: cabinet.height_mm,
            depth: cabinet.depth_mm,
            doors,
            drawers,
            shelves: cabinet.shelf_count || 0,
            hingeType: 'clip-top',
            slideType: 'tandembox'
        });

        res.json({
            cabinet: {
                id: cabinet.id,
                name: cabinet.name,
                dimensions: {
                    width: cabinet.width_mm,
                    height: cabinet.height_mm,
                    depth: cabinet.depth_mm
                }
            },
            placements
        });
    } catch (error) {
        console.error('Cabinet hardware error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Generate drilling pattern for CNC
router.post('/hardware/drilling-pattern', (req, res) => {
    try {
        const placements = req.body;

        if (!placements || !placements.hinges) {
            return res.status(400).json({ error: 'Invalid placements data' });
        }

        const drillingPattern = generateDrillingPattern(placements);
        res.json(drillingPattern);
    } catch (error) {
        console.error('Drilling pattern error:', error);
        res.status(500).json({ error: error.message });
    }
});

// ==================== CUT SEQUENCE OPTIMIZATION ====================

// Optimize cut sequence for a single sheet
router.post('/cuts/optimize', (req, res) => {
    try {
        const { placements, sheetDimensions, options = {} } = req.body;

        if (!placements || !Array.isArray(placements)) {
            return res.status(400).json({ error: 'placements array required' });
        }

        if (!sheetDimensions || !sheetDimensions.width || !sheetDimensions.height) {
            return res.status(400).json({ error: 'sheetDimensions with width and height required' });
        }

        const optimized = optimizeCutSequence(placements, sheetDimensions, options);
        res.json(optimized);
    } catch (error) {
        console.error('Cut optimization error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Optimize cuts for multiple sheets
router.post('/cuts/optimize-multi', (req, res) => {
    try {
        const { sheets, options = {} } = req.body;

        if (!sheets || !Array.isArray(sheets)) {
            return res.status(400).json({ error: 'sheets array required' });
        }

        const optimized = optimizeMultiSheetSequence(sheets, options);
        res.json(optimized);
    } catch (error) {
        console.error('Multi-sheet optimization error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Generate G-code for optimized cuts
router.post('/cuts/gcode', (req, res) => {
    try {
        const { optimizedSequence = { sequence: [], metrics: {} }, options = {} } = req.body;

        // Generate gcode (function handles empty data gracefully)
        const gcode = generateCutGCode(optimizedSequence, options);

        // Return as downloadable file or text
        if (req.query.download === 'true') {
            res.setHeader('Content-Type', 'text/plain');
            res.setHeader('Content-Disposition', 'attachment; filename="cut_program.nc"');
        }

        res.send(gcode);
    } catch (error) {
        console.error('G-code generation error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Optimize cuts from a nesting result
router.post('/cuts/from-nesting/:jobId', async (req, res) => {
    try {
        const { jobId } = req.params;
        const { options = {} } = req.body;
        const db = await getDatabase();

        // Get nesting result
        const nestingResult = await new Promise((resolve, reject) => {
            db.get(
                'SELECT * FROM nesting_results WHERE id = ?',
                [jobId],
                (err, row) => err ? reject(err) : resolve(row)
            );
        });

        if (!nestingResult) {
            return res.status(404).json({ error: 'Nesting result not found' });
        }

        const result = JSON.parse(nestingResult.result_json || '{}');

        if (!result.sheets || result.sheets.length === 0) {
            return res.status(400).json({ error: 'No sheets in nesting result' });
        }

        // Convert to format expected by optimizer
        const sheets = result.sheets.map(sheet => ({
            dimensions: {
                width: sheet.width || 2440,
                height: sheet.height || 1220
            },
            placements: (sheet.placements || []).map(p => ({
                x: p.x,
                y: p.y,
                width: p.width,
                height: p.height,
                name: p.name || p.id,
                rotated: p.rotated || false
            }))
        }));

        const optimized = optimizeMultiSheetSequence(sheets, options);
        res.json(optimized);
    } catch (error) {
        console.error('Nesting cut optimization error:', error);
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;

