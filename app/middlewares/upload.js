const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { v4: uuidv4 } = require("uuid");

const { uploadDir } = require("../config/uploads");
const ApiError = require("../../error/ApiError");

const MAX_UPLOAD_SIZE_MB = 5;
const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;

fs.mkdirSync(uploadDir, { recursive: true });
fs.accessSync(uploadDir, fs.constants.R_OK | fs.constants.W_OK);

// Allowed MIME types — zip removed (security risk)
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".jpeg",
  ".jpg",
  ".png",
  ".gif",
  ".webp",
  ".pdf",
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // UUID filename — prevents path traversal and originalname injection
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuidv4()}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const mimeOk = ALLOWED_MIME_TYPES.has(file.mimetype);
  const extOk = ALLOWED_EXTENSIONS.has(ext);

  if (mimeOk && extOk) {
    cb(null, true);
  } else {
    cb(new ApiError(400, "Invalid file format. Allowed: jpeg, jpg, png, gif, webp, pdf"));
  }
};

const uploadFile = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter,
}).single("file");

const uploadPdf = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter,
}).single("file");

const uploadSingle = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter,
}).single("image");

// Logo & favicon: browsers need .ico (and png) favicons, so this set is wider
// than ALLOWED_* above. SVG is deliberately excluded (script risk when served
// from the API origin).
const BRAND_MIME_TYPES = new Set([
  ...ALLOWED_MIME_TYPES,
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);
const BRAND_EXTENSIONS = new Set([...ALLOWED_EXTENSIONS, ".ico"]);

const brandAssetFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (BRAND_MIME_TYPES.has(file.mimetype) && BRAND_EXTENSIONS.has(ext)) {
    cb(null, true);
  } else {
    cb(new ApiError(400, "Invalid file format. Allowed: jpeg, jpg, png, webp, ico"));
  }
};

const uploadBrandAsset = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter: brandAssetFileFilter,
}).single("file");

const uploadUserDocuments = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter,
}).fields([
  { name: "image", maxCount: 1 },
  { name: "idCard", maxCount: 1 },
  { name: "cv", maxCount: 1 },
  { name: "guardianPhoto", maxCount: 1 },
  { name: "guardianIdCard", maxCount: 1 },
]);

const uploadMultiple = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter,
}).array("gallery_images", 10);

module.exports = {
  MAX_UPLOAD_SIZE_MB,
  uploadFile,
  uploadBrandAsset,
  uploadPdf,
  uploadSingle,
  uploadUserDocuments,
  uploadMultiple,
};
