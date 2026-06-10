/**
 * ─── Upload Middleware ────────────────────────────────────────────────────────
 * Handles multipart/form-data PDF uploads via Multer.
 * Validates file type, enforces size limits, and schedules temp-file cleanup.
 */

const multer = require('multer');
const path   = require('path');
const fs     = require('fs');
const logger = require('../utils/logger');

const UPLOAD_DIR     = path.join(process.cwd(), 'uploads');
const MAX_FILE_MB    = parseInt(process.env.MAX_UPLOAD_MB, 10) || 50;
const CLEANUP_DELAY  = parseInt(process.env.CLEANUP_DELAY_MS, 10) || 5 * 60 * 1000; // 5 min

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ─── Multer storage ───────────────────────────────────────────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename   : (_req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const name = `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, name);
  },
});

// ─── File filter ──────────────────────────────────────────────────────────────
const fileFilter = (_req, file, cb) => {
  const allowed = ['application/pdf'];
  const ext     = path.extname(file.originalname).toLowerCase();

  if (allowed.includes(file.mimetype) || ext === '.pdf') {
    cb(null, true);
  } else {
    cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'Only PDF files are accepted.'));
  }
};

// ─── Multer instance ──────────────────────────────────────────────────────────
const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 1 },
});

// ─── Schedule temp-file deletion ─────────────────────────────────────────────
function scheduleCleanup(filePath) {
  setTimeout(() => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      logger.debug(`Temp file deleted: ${filePath}`);
    }
  }, CLEANUP_DELAY);
}

// ─── Exported middleware ──────────────────────────────────────────────────────

/**
 * Middleware: expect a single 'pdf' field in the multipart body.
 * Attaches req.file and registers cleanup. Handles Multer errors.
 */
function uploadPDF(req, res, next) {
  const handler = upload.single('pdf');

  handler(req, res, err => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            success: false,
            error  : `File too large. Maximum allowed size is ${MAX_FILE_MB} MB.`,
          });
        }
        return res.status(400).json({ success: false, error: err.message });
      }
      return res.status(400).json({ success: false, error: err.message || 'File upload failed.' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No PDF file provided. Use field name "pdf".' });
    }

    // Schedule automatic temp cleanup
    scheduleCleanup(req.file.path);
    next();
  });
}

module.exports = { uploadPDF, scheduleCleanup };
