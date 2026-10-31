import Student from "../models/Student.js";
import Attendance from "../models/Attendance.js";
import BehaviourRecord from "../models/BehaviourRecord.js";
import StudentDocument from "../models/StudentDocument.js";
import Invoice from "../models/Invoice.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanViewStudent } from "../utils/studentAccess.js";
import { profileAccess } from "../utils/studentProfileAccess.js";
import { buildAttendanceSummary } from "../utils/attendanceSummary.js";
import { findTermForDate } from "../utils/timetable.js";
import { computeReportCard } from "../services/reportCardService.js";

const DAY_MS = 86_400_000;
const fullName = (u) => (u ? `${u.firstName} ${u.lastName}` : "");
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

function ageOf(dob, now = new Date()) {
  const d = new Date(dob);
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age -= 1;
  return age;
}

/** Medical alerts teachers must see at a glance (allergies, conditions, medication, sickle cell). */
function alertsFor(student) {
  const h = student.health ?? {};
  const alerts = [];
  if (student.allergies) alerts.push({ kind: "allergy", text: student.allergies });
  if (h.conditions) alerts.push({ kind: "condition", text: h.conditions });
  if (h.genotype === "SS") alerts.push({ kind: "condition", text: "Sickle cell (genotype SS)" });
  if (h.medications) alerts.push({ kind: "medication", text: h.medications });
  return alerts;
}

const healthView = (student) => {
  const h = student.health ?? {};
  return {
    bloodGroup: h.bloodGroup || "",
    genotype: h.genotype || "",
    allergies: student.allergies || "",
    conditions: h.conditions || "",
    medications: h.medications || "",
    dietaryNotes: h.dietaryNotes || "",
    doctorName: h.doctorName || "",
    doctorPhone: h.doctorPhone || "",
    emergencyContactName: student.emergencyContactName || "",
    emergencyContactPhone: student.emergencyContactPhone || "",
    authorisedPickup: student.authorisedPickup ?? [],
    updatedAt: h.updatedAt ?? null,
  };
};

export const loadStudentForProfile = (id) =>
  Student.findById(id)
    .populate("user", "firstName lastName email avatarUrl")
    .populate({ path: "class", select: "name yearGroup academicYearId classTeacher", populate: { path: "classTeacher", select: "user", populate: { path: "user", select: "firstName lastName" } } })
    .populate("guardians.parent", "firstName lastName email phone");

async function termOverview(student, settings) {
  if (!student.class) return null;
  const year = settings.academicYears.id(student.class.academicYearId);
  if (!year || year.terms.length === 0) return null;
  const now = new Date();
  const term = findTermForDate(settings, now)?.year._id.equals(year._id)
    ? findTermForDate(settings, now).term
    : year.terms[year.terms.length - 1];
  const card = await computeReportCard({ student, year, term, settings });
  return {
    label: `${year.label}, ${term.name}`,
    overallAverage: card.overallAverage,
    overallGrade: card.overallGrade,
    position: card.position,
    classSize: card.classSize,
    rankedStudents: card.rankedStudents,
    subjects: card.subjects.map((s) => ({ name: s.name, average: s.average, grade: s.grade })),
  };
}

async function behaviourSummary(studentId, access, settings) {
  const year = settings.academicYears.find((y) => y.isCurrent);
  const since = year ? new Date(year.startDate) : new Date(Date.now() - 365 * DAY_MS);
  const filter = { student: studentId, date: { $gte: since }, ...(access.familyView ? { staffOnly: false } : {}) };
  const records = await BehaviourRecord.find(filter).sort({ date: -1, createdAt: -1 }).populate("recordedBy", "firstName lastName");
  const merits = records.filter((r) => r.points > 0).reduce((n, r) => n + r.points, 0);
  const concerns = records.filter((r) => r.points < 0).reduce((n, r) => n + Math.abs(r.points), 0);
  return {
    merits, concerns, net: merits - concerns,
    recent: records.slice(0, 5).map((r) => ({
      _id: r._id, kind: r.kind, category: r.category, points: r.points, description: r.description,
      date: iso(r.date), recordedBy: fullName(r.recordedBy),
    })),
  };
}

async function buildProfile(user, student) {
  const access = profileAccess(user.role);
  const settings = await SchoolSettings.getSettings();
  const since30 = new Date(Date.now() - 30 * DAY_MS);

  const [attendance, term, behaviour, invoices, documentsCount, siblings] = await Promise.all([
    Attendance.find({ student: student._id, date: { $gte: since30 } }).select("status"),
    termOverview(student, settings),
    access.behaviour ? behaviourSummary(student._id, access, settings) : null,
    access.fees ? Invoice.find({ student: student._id, status: { $ne: "cancelled" } }).select("totalAmount amountPaid") : null,
    access.documents ? StudentDocument.countDocuments({ student: student._id, ...(access.familyView ? { sharedWithFamily: true } : {}) }) : null,
    access.family
      ? Student.find({ _id: { $ne: student._id }, "guardians.parent": { $in: student.guardians.map((g) => g.parent._id) } })
          .populate("user", "firstName lastName").populate("class", "name")
      : [],
  ]);

  const klass = student.class;
  return {
    student: {
      _id: student._id,
      studentId: student.studentId,
      name: fullName(student.user),
      firstName: student.user.firstName,
      lastName: student.user.lastName,
      avatarUrl: student.user.avatarUrl || null,
      loginEmail: access.canManageDocuments || access.canRecordBehaviour ? student.user.email : undefined,
      gender: student.gender,
      dateOfBirth: iso(student.dateOfBirth),
      age: ageOf(student.dateOfBirth),
      nationality: student.nationality || "",
      yearGroup: student.yearGroup || "",
      boardingStatus: student.boardingStatus,
      status: student.status,
      admissionDate: iso(student.admissionDate),
      class: klass ? { _id: klass._id, name: klass.name, teacher: klass.classTeacher?.user ? fullName(klass.classTeacher.user) : null } : null,
    },
    access,
    alerts: access.health ? alertsFor(student) : [],
    health: access.health ? healthView(student) : null,
    guardians: access.family
      ? student.guardians.map((g) => ({
          _id: g.parent._id, name: fullName(g.parent), relationship: g.relationship, isPrimary: g.isPrimary,
          email: g.parent.email, phone: g.parent.phone || "",
        }))
      : [],
    siblings: siblings.map((s) => ({ _id: s._id, studentId: s.studentId, name: fullName(s.user), className: s.class?.name ?? null, status: s.status })),
    overview: {
      attendance: buildAttendanceSummary(attendance),
      term,
      behaviour,
      fees: invoices
        ? { currency: settings.currency, outstanding: Math.round(invoices.reduce((n, i) => n + Math.max(i.totalAmount - i.amountPaid, 0), 0) * 100) / 100 }
        : null,
      documentsCount,
    },
  };
}

// GET /api/students/:id/profile
export const getProfile = asyncHandler(async (req, res) => {
  const student = await loadStudentForProfile(req.params.id);
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  res.json({ success: true, data: await buildProfile(req.user, student) });
});

// GET /api/students/me/profile — a student's own profile
export const getMyProfile = asyncHandler(async (req, res) => {
  const mine = await Student.findOne({ user: req.user._id }).select("_id");
  if (!mine) throw ApiError.notFound("No student profile is linked to this account");
  const student = await loadStudentForProfile(mine._id);
  res.json({ success: true, data: await buildProfile(req.user, student) });
});

// PATCH /api/students/:id/health — school office, leadership and the student's own guardians
export const updateHealth = asyncHandler(async (req, res) => {
  const student = await loadStudentForProfile(req.params.id);
  if (!student) throw ApiError.notFound("Student not found");
  await assertCanViewStudent(req.user, student);
  if (!profileAccess(req.user.role).canEditHealth) throw ApiError.forbidden("You can't change this student's health details");

  const b = req.body;
  const set = (key, value) => value !== undefined && student.set(key, value);
  set("health.bloodGroup", b.bloodGroup);
  set("health.genotype", b.genotype);
  set("health.conditions", b.conditions);
  set("health.medications", b.medications);
  set("health.dietaryNotes", b.dietaryNotes);
  set("health.doctorName", b.doctorName);
  set("health.doctorPhone", b.doctorPhone);
  set("allergies", b.allergies);
  set("emergencyContactName", b.emergencyContactName);
  set("emergencyContactPhone", b.emergencyContactPhone);
  set("authorisedPickup", b.authorisedPickup);
  student.set("health.updatedAt", new Date());
  student.set("health.updatedBy", req.user._id);
  await student.save();

  res.json({ success: true, message: "Health details saved", data: { health: healthView(student), alerts: alertsFor(student) } });
});
