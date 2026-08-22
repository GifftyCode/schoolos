import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { ApiError } from "../utils/ApiError.js";

// Local disk storage for now (see PROJECT_STATE.md "Known simplification":
// this doesn't survive redeploys on ephemeral-filesystem hosts like
// Render/Heroku — swap for S3/Cloudinary before a real production deploy.
// The upload/download interface below is written so that swap only touches
// this file and the two controller functions that use it, not the routes,
// validators, or frontend).
const UPLOAD_ROOT = path.resolve("uploads", "admissions");

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOAD_ROOT, req.params.id);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    // Never trust the original filename for the on-disk name (path
    // traversal / collision risk) — generate a random one, keep the
    // original only as metadata for display/download.
    const ext = path.extname(file.originalname).slice(0, 10);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(ApiError.badRequest("Only PDF, JPG, PNG, DOC or DOCX files are accepted"));
  }
  cb(null, true);
}

export const uploadDocument = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
}).single("file");

export function deleteFileIfExists(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}
