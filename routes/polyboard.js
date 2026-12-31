const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const PolyboardExtractor = require('../services/PolyboardExtractor');
const TemplateService = require('../services/TemplateService');
const { logger } = require('../utils/logger');

// Configure upload
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, '../uploads/temp');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        cb(null, `polyboard-${Date.now()}-${file.originalname}`);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') {
            cb(null, true);
        } else {
            cb(new Error('Only PDF files are allowed'), false);
        }
    }
});

/**
 * @route POST /api/polyboard/import
 * @desc Import a Polyboard PDF and create a Cabinet Template
 */
router.post('/import', upload.single('file'), async (req, res) => {
    let filePath = null;
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        filePath = req.file.path;
        logger.info(`Processing Polyboard import: ${req.file.originalname}`);

        // 1. Extract Text
        const text = await PolyboardExtractor.extractText(filePath);

        // 2. Parse Details (Faces, Shapes, Edge Banding included)
        const generateFormulas = req.body.generateFormulas === 'true' || req.body.generateFormulas === true;
        const templateData = PolyboardExtractor.parseCabinetDetails(text, req.file.originalname, { generateFormulas });

        if (!templateData.parts || templateData.parts.length === 0) {
            throw new Error('No compatible cabinet parts found in the PDF');
        }

        // 3. Create Template (with Smart Inference & Material Linking)
        const templateName = path.basename(req.file.originalname, '.pdf') + ` (Part Map)`; // Default name
        console.log(`Creating template: ${templateName}`);

        const result = await TemplateService.createFromPolyboard(templateData, templateName);

        res.json({
            success: true,
            message: 'Template imported successfully',
            template_id: result.id,
            details: result
        });

    } catch (error) {
        logger.error('Polyboard import failed:', error);
        res.status(500).json({
            error: 'Import failed',
            details: error.message
        });
    } finally {
        // Cleanup temp file
        if (filePath && fs.existsSync(filePath)) {
            try {
                fs.unlinkSync(filePath);
            } catch (cleanupErr) {
                logger.warn('Failed to cleanup temp PDF:', cleanupErr);
            }
        }
    }
});

module.exports = router;
