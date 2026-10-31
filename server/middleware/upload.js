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

// Coursework: worksheets and student submissions. Broader than admissions
// documents (slides, spreadsheets, plain text) but still no archives or scripts.
const ALLOWED_WORK_TYPES = new Set([
  ...ALLOWED_MIME_TYPES,
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
]);
export const MAX_WORK_FILES = 5;

export const uploadWork = multer({
  storage: multer.memoryStorage(),
  fileFilter(req, file, cb) {
    if (!ALLOWED_WORK_TYPES.has(file.mimetype)) {
      return cb(ApiError.badRequest("Attach PDF, image, Word, Excel, PowerPoint or text files only"));
    }
    cb(null, true);
  },
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_WORK_FILES },
}).array("files", MAX_WORK_FILES);
