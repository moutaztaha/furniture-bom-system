const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const router = express.Router();

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    // Generate unique filename with timestamp
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});

// File filter to only allow images
const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error('Only image files are allowed!'));
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: fileFilter
});

// Add a simple test route to verify the upload router is working
router.get('/test', async (req, res) => {
  res.json({ message: 'Upload router is working' });
});

// Upload endpoint
router.post('/image', upload.single('image'), async (req, res) => {
  console.log('Upload endpoint hit:', req.file);
  try {
    if (!req.file) {
      console.log('No file uploaded');
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const tempPath = req.file.path; // Full path of the just-saved file

    // Determine original extension and normalize to .jpg/.png only
    const originalExt = (path.extname(req.file.originalname) || '').toLowerCase();
    const isJpgOrPng = originalExt === '.jpg' || originalExt === '.jpeg' || originalExt === '.png';

    let finalPath;
    let deduped = false;

    if (isJpgOrPng) {
      // Compute hash of the uploaded file as-is
      const hash = await new Promise((resolve, reject) => {
        const hasher = crypto.createHash('sha256');
        const input = fs.createReadStream(tempPath);
        input.on('error', reject);
        input.on('data', (chunk) => hasher.update(chunk));
        input.on('end', () => resolve(hasher.digest('hex')));
      });

      const canonicalExt = originalExt === '.jpeg' ? '.jpg' : originalExt; // prefer .jpg
      const candidate = path.join(uploadsDir, `${hash}${canonicalExt || '.jpg'}`);
      if (fs.existsSync(candidate)) {
        // Remove temp and reuse existing file
        try { fs.unlinkSync(tempPath); } catch (_) { }
        finalPath = candidate;
        deduped = true;
        console.log('Deduplicated upload (jpg/png); reusing existing file:', path.basename(finalPath));
      } else {
        // Rename temp to canonical hash filename
        try {
          fs.renameSync(tempPath, candidate);
          finalPath = candidate;
        } catch (e) {
          console.error('Error finalizing uploaded jpg/png:', e);
          return res.status(500).json({ error: 'Failed to save uploaded image' });
        }
      }
    } else {
      // Normalize other formats (e.g., webp/gif) to jpg/png using sharp
      try {
        const image = sharp(tempPath);
        const metadata = await image.metadata();
        const targetExt = metadata.hasAlpha ? '.png' : '.jpg';
        const outputBuffer = await image
          .toFormat(targetExt === '.png' ? 'png' : 'jpeg', targetExt === '.png' ? { compressionLevel: 9 } : { quality: 85, mozjpeg: true })
          .toBuffer();

        // Compute hash of normalized content for canonical naming and dedupe
        const normalizedHash = crypto.createHash('sha256').update(outputBuffer).digest('hex');
        const candidate = path.join(uploadsDir, `${normalizedHash}${targetExt}`);
        if (fs.existsSync(candidate)) {
          // Reuse existing normalized file
          try { fs.unlinkSync(tempPath); } catch (_) { }
          finalPath = candidate;
          deduped = true;
          console.log('Deduplicated normalized upload; reusing existing file:', path.basename(finalPath));
        } else {
          // Write normalized buffer to disk
          fs.writeFileSync(candidate, outputBuffer);
          finalPath = candidate;
          // Cleanup temp
          try { fs.unlinkSync(tempPath); } catch (_) { }
          console.log(`Normalized upload ${originalExt} -> ${path.extname(finalPath)} (${path.basename(finalPath)})`);
        }
      } catch (e) {
        console.error('Error normalizing uploaded image:', e);
        // As a fallback, keep original file with its extension but hashed name
        try {
          const hash = await new Promise((resolve, reject) => {
            const hasher = crypto.createHash('sha256');
            const input = fs.createReadStream(tempPath);
            input.on('error', reject);
            input.on('data', (chunk) => hasher.update(chunk));
            input.on('end', () => resolve(hasher.digest('hex')));
          });
          const fallbackName = path.join(uploadsDir, `${hash}${originalExt || '.jpg'}`);
          fs.renameSync(tempPath, fallbackName);
          finalPath = fallbackName;
        } catch (e2) {
          console.error('Error finalizing fallback uploaded image:', e2);
          return res.status(500).json({ error: 'Failed to save uploaded image' });
        }
      }
    }

    const imagePath = `/api/upload/image/${path.basename(finalPath)}`;
    console.log('Image available at:', imagePath);

    res.json({
      success: true,
      imagePath,
      originalName: req.file.originalname,
      size: (() => { try { return fs.statSync(finalPath).size; } catch (_) { return req.file.size; } })(),
      deduped: deduped
    });
  } catch (error) {
    console.error('Upload error:', error);
    // Best-effort cleanup of temp file
    try { if (req?.file?.path) fs.unlinkSync(req.file.path); } catch (_) { }
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// Serve uploaded images
router.get('/image/:filename', async (req, res) => {
  const filename = req.params.filename;
  const imagePath = path.join(uploadsDir, filename);

  // Check if file exists
  if (fs.existsSync(imagePath)) {
    res.sendFile(imagePath);
  } else {
    res.status(404).json({ error: 'Image not found' });
  }
});

module.exports = router;

