import multer from "multer";
import { ApiError } from "../utils/ApiError.js";

// Files are buffered in memory (10MB cap) and handed to services/storage.js,
// which writes them to Cloudinary (or local disk in dev). The original
// filename is only ever kept as display metadata, never used as a path.
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

function fileFilter(req, file, cb) {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(ApiError.badRequest("Only PDF, JPG, PNG, DOC or DOCX files are accepted"));
  }
  cb(null, true);
}

export const uploadDocument = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
}).single("file");
