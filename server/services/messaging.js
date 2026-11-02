import Class from "../models/Class.js";
import Conversation, { pairKeyFor } from "../models/Conversation.js";
import Message from "../models/Message.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { isLeader } from "./calendarService.js";
import { notifySafe } from "./notifications.js";

// Who may message whom, and the thread itself.
//
// The rule: a thread is always between ONE guardian of a student and ONE member of staff who
// looks after that student (their class teacher or one of their subject teachers; leaders may
// also write to any guardian). Parents can only START a thread with a teacher of their own child.
// Students don't use messaging. Nobody else, leaders included, can read a thread they aren't in.
export const MAX_PER_HOUR = 60;
const HOUR = 3_600_000;
const STAFF_ROLES = [ROLES.TEACHER, ROLES.FORM_TUTOR];

const sid = (x) => String(x?._id ?? x);

/** Teachers of a student's class, with what they teach, e.g. { userId, label: "Class teacher · Mathematics" }. */
export async function teachersOfStudent(student) {
  if (!student.class) return [];
  const cls = await Class.findById(student.class).populate("subjects.subject", "name").select("classTeacher subjects");
  if (!cls) return [];
  const byStaff = new Map();
  const add = (staffId, label) => staffId && byStaff.set(sid(staffId), [...(byStaff.get(sid(staffId)) ?? []), label]);
  add(cls.classTeacher, "Class teacher");
  for (const s of cls.subjects) add(s.teacher, s.subject?.name ?? "Teacher");
  const staff = await Staff.find({ _id: { $in: [...byStaff.keys()] } }).select("user");
  const users = await User.find({ _id: { $in: staff.map((s) => s.user) }, isActive: true, role: { $in: STAFF_ROLES } }).select("firstName lastName role");
  const userById = new Map(users.map((u) => [sid(u), u]));
  return staff.flatMap((s) => {
    const u = userById.get(sid(s.user));
    return u ? [{ userId: sid(u), name: `${u.firstName} ${u.lastName}`, role: u.role, label: [...new Set(byStaff.get(sid(s)))].join(" · ") }] : [];
  });
}

/** Is `other` someone this person may exchange messages with about this student? (Replies use this too, so
 *  a teacher who no longer teaches the child can't carry on, but the history stays readable.) */
async function mayExchange(me, other, student) {
  const guardianIds = student.guardians.map((g) => sid(g.parent));
  const meGuardian = guardianIds.includes(sid(me));
  const otherGuardian = guardianIds.includes(sid(other));
  if (meGuardian === otherGuardian) return false; // exactly one side must be the guardian
  const staffSide = meGuardian ? other : me;
  if (isLeader(staffSide)) return true;
  const teachers = await teachersOfStudent(student);
  return teachers.some((t) => t.userId === sid(staffSide));
}

/** People the current user can start a thread with, grouped by student. */
export async function contactsFor(user) {
  const names = (s) => ({ id: sid(s), name: `${s.user.firstName} ${s.user.lastName}`, className: s.class?.name ?? "" });
  if (user.role === ROLES.PARENT) {
    const students = await Student.find({ "guardians.parent": user._id, status: "active" }).populate("user", "firstName lastName").populate("class", "name");
    return Promise.all(students.map(async (s) => ({ student: names(s), people: await teachersOfStudent(s) })));
  }
  if (STAFF_ROLES.includes(user.role) || isLeader(user)) {
    const staff = STAFF_ROLES.includes(user.role) ? await Staff.findOne({ user: user._id }) : null;
    const classFilter = staff
      ? { $or: [{ classTeacher: staff._id }, { "subjects.teacher": staff._id }] }
      : {};
    const classIds = isLeader(user) ? null : await Class.find(classFilter).distinct("_id");
    if (classIds && classIds.length === 0) return [];
    const students = await Student.find({ status: "active", ...(classIds ? { class: { $in: classIds } } : { class: { $ne: null } }) })
      .populate("user", "firstName lastName").populate("class", "name").limit(isLeader(user) ? 300 : 2000);
    const guardians = await User.find({ _id: { $in: students.flatMap((s) => s.guardians.map((g) => g.parent)) }, isActive: true }).select("firstName lastName");
    const gById = new Map(guardians.map((g) => [sid(g), g]));
    return students.map((s) => ({
      student: names(s),
      people: s.guardians.flatMap((g) => {
        const u = gById.get(sid(g.parent));
        return u ? [{ userId: sid(u), name: `${u.firstName} ${u.lastName}`, role: ROLES.PARENT, label: g.relationship || "Parent" }] : [];
      }),
    })).filter((c) => c.people.length);
  }
  return [];
}

async function assertNotFlooding(sender) {
  const recent = await Message.countDocuments({ sender, createdAt: { $gt: new Date(Date.now() - HOUR) } });
  if (recent >= MAX_PER_HOUR) throw new ApiError(429, "You're sending messages very quickly. Please wait a little and try again.");
}

const preview = (text, n = 140) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** Append a message to a thread, update both people's unread state, and (gently) tell the other person. */
async function appendMessage(conversation, sender, body) {
  await assertNotFlooding(sender._id);
  const other = conversation.participants.find((p) => sid(p.user) !== sid(sender));
  const message = await Message.create({ conversation: conversation._id, sender: sender._id, body });
  const now = new Date();
  await Conversation.updateOne(
    { _id: conversation._id },
    {
      $set: { lastMessageAt: message.createdAt, lastMessagePreview: preview(body), lastSender: sender._id, "participants.$[me].lastReadAt": now, "participants.$[me].unread": 0 },
      $inc: { "participants.$[them].unread": 1 },
    },
    { arrayFilters: [{ "me.user": sender._id }, { "them.user": other.user }] }
  );

  // One notification (and so one email) per stretch of unread messages: the key changes only once the
  // recipient has read the thread, so a rapid back-and-forth never fills anyone's inbox.
  const student = await Student.findById(conversation.student).populate("user", "firstName");
  await notifySafe({
    users: [other.user],
    category: "messages",
    title: `New message from ${sender.firstName} ${sender.lastName}`,
    body: `About ${student?.user?.firstName ?? "your child"}: ${preview(body, 120)}`,
    link: `/dashboard/messages?c=${conversation._id}`,
    dedupeKey: `message:${conversation._id}:${other.lastReadAt ? new Date(other.lastReadAt).getTime() : 0}`,
    sms: `New school message from ${sender.firstName} ${sender.lastName}. Open the app to read it.`,
  });
  return message;
}

/** Start (or continue) the thread between the sender and recipient about a student, and send the first message. */
export async function startConversation(sender, { studentId, recipientId, body }) {
  const [student, recipient] = await Promise.all([
    Student.findById(studentId).select("guardians class status"),
    User.findOne({ _id: recipientId, isActive: true }).select("firstName lastName role"),
  ]);
  if (!student || !recipient) throw ApiError.notFound("We couldn't find that student or person");
  if (sid(recipient) === sid(sender)) throw ApiError.badRequest("You can't message yourself");
  if (!(await mayExchange(sender, recipient, student))) throw ApiError.forbidden("You can't message this person about this student");
  // Parents may only open a thread with a teacher of their own child (not with leaders).
  if (sender.role === ROLES.PARENT && !STAFF_ROLES.includes(recipient.role)) throw ApiError.forbidden("You can message your child's teachers");

  const pairKey = pairKeyFor(student._id, sender._id, recipient._id);
  const conversation = await Conversation.findOneAndUpdate(
    { pairKey },
    { $setOnInsert: { student: student._id, pairKey, participants: [{ user: sender._id }, { user: recipient._id }], lastMessageAt: new Date() } },
    { upsert: true, new: true }
  );
  const message = await appendMessage(conversation, sender, body);
  return { conversation: await Conversation.findById(conversation._id), message };
}

/** Reply in an existing thread. */
export async function reply(sender, conversation, body) {
  const other = conversation.participants.find((p) => sid(p.user) !== sid(sender));
  const [student, recipient] = await Promise.all([
    Student.findById(conversation.student).select("guardians class status"),
    User.findOne({ _id: other.user, isActive: true }).select("role"),
  ]);
  if (!student || !recipient || !(await mayExchange(sender, recipient, student))) {
    throw ApiError.conflict("This conversation has ended, because you no longer teach or look after this student");
  }
  return appendMessage(conversation, sender, body);
}

export const isParticipant = (conversation, user) => conversation.participants.some((p) => sid(p.user) === sid(user));
