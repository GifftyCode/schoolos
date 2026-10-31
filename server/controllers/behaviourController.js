import { emit } from "../utils/domainEvents.js";
import BehaviourRecord from "../models/BehaviourRecord.js";
import Student from "../models/Student.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { isLeader, profileAccess } from "../utils/studentProfileAccess.js";
import { normalizeDate } from "../utils/normalizeDate.js";
import { schoolToday } from "../utils/schoolDate.js";

const iso = (d) => new Date(d).toISOString().slice(0, 10);
const name = (u) => (u ? `${u.firstName} ${u.lastName}` : "");

const toItem = (r, user) => ({
  _id: r._id,
  kind: r.kind,
  category: r.category,
  points: r.points,
  description: r.description,
  date: iso(r.date),
  staffOnly: r.staffOnly,
  recordedBy: name(r.recordedBy),
  // Only the author (or leadership) may change a record.
  canEdit: isLeader(user) || String(r.recordedBy?._id ?? r.recordedBy) === String(user._id),
});

async function loadStudent(req) {
  const student = await Student.findById(req.params.id).populate("guardians.parent", "_id").populate("user", "_id");
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  return student;
}

const signed = (kind, magnitude) => (kind === "merit" ? Math.abs(magnitude) : -Math.abs(magnitude));

// GET /api/students/:id/behaviour
export const listBehaviour = asyncHandler(async (req, res) => {
  const student = await loadStudent(req);
  const access = profileAccess(req.user.role);
  if (!access.behaviour) throw ApiError.forbidden();
  const records = await BehaviourRecord.find({ student: student._id, ...(access.familyView ? { staffOnly: false } : {}) })
    .sort({ date: -1, createdAt: -1 })
    .populate("recordedBy", "firstName lastName");
  res.json({ success: true, data: { records: records.map((r) => toItem(r, req.user)), canRecord: access.canRecordBehaviour } });
});

// POST /api/students/:id/behaviour
export const createBehaviour = asyncHandler(async (req, res) => {
  const student = await loadStudent(req);
  if (!profileAccess(req.user.role).canRecordBehaviour) throw ApiError.forbidden("You can't record behaviour for this student");

  const { kind, category, points, description, date, staffOnly } = req.body;
  const day = date ? normalizeDate(date) : schoolToday();
  if (day > schoolToday()) throw ApiError.badRequest("The date can't be in the future");

  const record = await BehaviourRecord.create({
    student: student._id, kind, category, points: signed(kind, points), description, date: day, staffOnly, recordedBy: req.user._id,
  });
  await record.populate("recordedBy", "firstName lastName");
  await emit("behaviour.recorded", { recordId: record._id });
  res.status(201).json({ success: true, message: "Recorded", data: { record: toItem(record, req.user) } });
});

async function loadRecord(req) {
  const student = await loadStudent(req);
  const record = await BehaviourRecord.findOne({ _id: req.params.recordId, student: student._id });
  if (!record) throw ApiError.notFound("Record not found");
  if (!isLeader(req.user) && String(record.recordedBy) !== String(req.user._id)) {
    throw ApiError.forbidden("Only the person who recorded this, or leadership, can change it");
  }
  return record;
}

// PATCH /api/students/:id/behaviour/:recordId
export const updateBehaviour = asyncHandler(async (req, res) => {
  const record = await loadRecord(req);
  const b = req.body;
  const kind = b.kind ?? record.kind;
  const magnitude = b.points ?? Math.abs(record.points);
  const date = b.date ? normalizeDate(b.date) : record.date;
  if (date > schoolToday()) throw ApiError.badRequest("The date can't be in the future");
  record.set({
    kind, points: signed(kind, magnitude), date,
    ...(b.category && { category: b.category }),
    ...(b.description && { description: b.description }),
    ...(b.staffOnly !== undefined && { staffOnly: b.staffOnly }),
  });
  await record.save();
  await record.populate("recordedBy", "firstName lastName");
  res.json({ success: true, message: "Updated", data: { record: toItem(record, req.user) } });
});

// DELETE /api/students/:id/behaviour/:recordId
export const deleteBehaviour = asyncHandler(async (req, res) => {
  const record = await loadRecord(req);
  await record.deleteOne();
  res.json({ success: true, message: "Removed" });
});
