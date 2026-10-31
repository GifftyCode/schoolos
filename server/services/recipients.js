import Student from "../models/Student.js";
import Class from "../models/Class.js";
import Staff from "../models/Staff.js";

const unique = (ids) => [...new Set(ids.filter(Boolean).map(String))];

/** The parents/guardians of these students. */
export async function guardianUserIds(studentIds) {
  if (!studentIds.length) return [];
  const students = await Student.find({ _id: { $in: studentIds } }).select("guardians.parent");
  return unique(students.flatMap((s) => s.guardians.map((g) => g.parent)));
}

/** The students' own accounts plus their parents/guardians. */
export async function familyUserIds(studentIds, { students = true, guardians = true } = {}) {
  if (!studentIds.length) return [];
  const docs = await Student.find({ _id: { $in: studentIds } }).select("user guardians.parent");
  return unique(docs.flatMap((s) => [...(students ? [s.user] : []), ...(guardians ? s.guardians.map((g) => g.parent) : [])]));
}

/** Everyone in a class's family circle: its students and their guardians. */
export async function classFamilyUserIds(classId, opts) {
  const ids = await Student.find({ class: classId, status: "active" }).distinct("_id");
  return familyUserIds(ids, opts);
}

/** User ids of the teachers of a class (class teacher and subject teachers). */
export async function classTeacherUserIds(classId) {
  const cls = await Class.findById(classId).select("classTeacher subjects.teacher");
  if (!cls) return [];
  const staffIds = unique([cls.classTeacher, ...cls.subjects.map((s) => s.teacher)]);
  const staff = await Staff.find({ _id: { $in: staffIds } }).select("user");
  return unique(staff.map((s) => s.user));
}

export { unique };
