import StudentDocument from "../models/StudentDocument.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { profileAccess } from "../utils/studentProfileAccess.js";
import { deleteStored, openStored, saveUpload } from "../services/storage.js";
import { documentFieldsSchema } from "../validators/studentProfileValidators.js";

async function loadStudent(req) {
  const student = await Student.findById(req.params.id).populate("guardians.parent", "_id").populate("user", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  return student;
}

const toItem = (d, canManage) => ({
  _id: d._id, title: d.title, category: d.category, fileName: d.fileName, mimeType: d.mimeType, size: d.size,
  sharedWithFamily: d.sharedWithFamily, uploadedAt: d.createdAt, canDelete: canManage,
});

// GET /api/students/:id/documents
export const listDocuments = asyncHandler(async (req, res) => {
  const student = await loadStudent(req);
  const access = profileAccess(req.user.role);
  if (!access.documents) throw ApiError.forbidden();
  const docs = await StudentDocument.find({ student: student._id, ...(access.familyView ? { sharedWithFamily: true } : {}) }).sort({ createdAt: -1 });
  res.json({ success: true, data: { documents: docs.map((d) => toItem(d, access.canManageDocuments)), canUpload: access.canManageDocuments } });
});

// POST /api/students/:id/documents  (multipart: file, title, category, sharedWithFamily)
export const uploadStudentDocument = asyncHandler(async (req, res) => {
  const student = await loadStudent(req);
  if (!profileAccess(req.user.role).canManageDocuments) throw ApiError.forbidden("Only the school office can upload documents");
  if (!req.file) throw ApiError.badRequest("Choose a file to upload");

  const parsed = documentFieldsSchema.safeParse(req.body);
  if (!parsed.success) {
    throw ApiError.badRequest("Validation failed", parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  }
  const fileKey = await saveUpload(req.file, `students/${student._id}`);
  const doc = await StudentDocument.create({
    student: student._id, ...parsed.data, fileKey,
    fileName: req.file.originalname, mimeType: req.file.mimetype, size: req.file.size, uploadedBy: req.user._id,
  });
  res.status(201).json({ success: true, message: "Document uploaded", data: { document: toItem(doc, true) } });
});

async function loadDocument(req) {
  const student = await loadStudent(req);
  const access = profileAccess(req.user.role);
  if (!access.documents) throw ApiError.forbidden();
  const doc = await StudentDocument.findOne({ _id: req.params.docId, student: student._id }).select("+fileKey");
  // Hide documents a family isn't allowed to see as if they don't exist.
  if (!doc || (access.familyView && !doc.sharedWithFamily)) throw ApiError.notFound("Document not found");
  return { doc, access };
}

// GET /api/students/:id/documents/:docId/download — authenticated stream, never a public URL
export const downloadStudentDocument = asyncHandler(async (req, res) => {
  const { doc } = await loadDocument(req);
  let file;
  try {
    file = await openStored(doc.fileKey);
  } catch {
    throw ApiError.notFound("The stored file could not be found. Ask the school office to upload it again.");
  }
  res.setHeader("Content-Type", doc.mimeType || file.contentType);
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`);
  res.setHeader("Cache-Control", "private, no-store");
  file.stream.on("error", () => res.destroy());
  file.stream.pipe(res);
});

// DELETE /api/students/:id/documents/:docId
export const deleteStudentDocument = asyncHandler(async (req, res) => {
  const { doc, access } = await loadDocument(req);
  if (!access.canManageDocuments) throw ApiError.forbidden("Only the school office can delete documents");
  await deleteStored(doc.fileKey);
  await doc.deleteOne();
  res.json({ success: true, message: "Document deleted" });
});
