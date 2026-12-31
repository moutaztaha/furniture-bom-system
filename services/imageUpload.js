const multer = require('multer');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

// Uploads directory
const UPLOADS_DIR = path.join(__dirname, '../uploads/cabinets');

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Configure multer storage
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, `cabinet-${uniqueSuffix}${ext}`);
    }
});

// File filter for images only
const fileFilter = (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('Invalid file type. Only JPEG, PNG and WebP images are allowed.'), false);
    }
};

// Multer upload middleware
const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: fileFilter
});

/**
 * Generate thumbnails for uploaded image
 * @param {string} imagePath - Path to original image
 * @returns {Promise<{thumbnail150: string, thumbnail300: string}>} - Paths to generated thumbnails
 */
async function generateThumbnails(imagePath) {
    const dir = path.dirname(imagePath);
    const ext = path.extname(imagePath);
    const basename = path.basename(imagePath, ext);

    const thumbnail150Path = path.join(dir, `${basename}-thumb-150${ext}`);
    const thumbnail300Path = path.join(dir, `${basename}-thumb-300${ext}`);

    try {
        // Generate 150x150 thumbnail
        await sharp(imagePath)
            .resize(150, 150, { fit: 'cover', position: 'center' })
            .toFile(thumbnail150Path);

        // Generate 300x300 thumbnail
        await sharp(imagePath)
            .resize(300, 300, { fit: 'cover', position: 'center' })
            .toFile(thumbnail300Path);

        return {
            thumbnail150: `/uploads/cabinets/${path.basename(thumbnail150Path)}`,
            thumbnail300: `/uploads/cabinets/${path.basename(thumbnail300Path)}`
        };
    } catch (error) {
        console.error('Error generating thumbnails:', error);
        throw error;
    }
}

/**
 * Delete image and its thumbnails
 * @param {string} imagePath - Path to image (can be full path or relative URL)
 */
function deleteImage(imagePath) {
    try {
        // Convert URL to file path if needed
        const filename = imagePath.startsWith('/uploads/')
            ? path.join(__dirname, '..', imagePath)
            : imagePath;

        const dir = path.dirname(filename);
        const ext = path.extname(filename);
        const basename = path.basename(filename, ext);

        // Delete original and thumbnails
        const filesToDelete = [
            filename,
            path.join(dir, `${basename}-thumb-150${ext}`),
            path.join(dir, `${basename}-thumb-300${ext}`)
        ];

        filesToDelete.forEach(file => {
            if (fs.existsSync(file)) {
                fs.unlinkSync(file);
            }
        });
    } catch (error) {
        console.error('Error deleting image:', error);
    }
}

module.exports = {
    upload,
    generateThumbnails,
    deleteImage,
    UPLOADS_DIR
};
