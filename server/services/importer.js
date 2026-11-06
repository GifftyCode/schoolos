import Class from "../models/Class.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { parseCsv } from "../utils/csv.js";
import { isXlsx, parseXlsx } from "../utils/xlsx.js";
import { normalizePhone } from "../utils/phone.js";
import { ROLES, STAFF_ROLES } from "../utils/roles.js";
import { createStaffMember, enrolStudent, inviteNewGuardians } from "./enrolment.js";
import { sendAccountInvite } from "../utils/invites.js";

export const MAX_ROWS = 500;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, "");
const cap = (s) => String(s).trim().replace(/\s+/g, " ");

// ── Columns ───────────────────────────────────────────────────────────────────
// Each field lists the header names it answers to (after lower-casing and dropping spaces and punctuation), so a
// school's own spreadsheet usually works without renaming anything.
const STUDENT_COLUMNS = {
  firstName: { label: "First name", required: true, aliases: ["firstname", "givenname", "forename", "first"] },
  lastName: { label: "Last name", required: true, aliases: ["lastname", "surname", "familyname", "last"] },
  dateOfBirth: { label: "Date of birth", required: true, aliases: ["dateofbirth", "dob", "birthdate", "birthday"] },
  gender: { label: "Gender", required: true, aliases: ["gender", "sex"] },
  yearGroup: { label: "Year group", aliases: ["yeargroup", "year", "grade", "level", "form"] },
  className: { label: "Class", aliases: ["class", "classname", "arm"] },
  boarding: { label: "Day or boarding", aliases: ["boarding", "dayorboarding", "boardingstatus", "type", "boarder"] },
  nationality: { label: "Nationality", aliases: ["nationality", "country"] },
  allergies: { label: "Allergies", aliases: ["allergies", "allergy"] },
  emergencyName: { label: "Emergency contact name", aliases: ["emergencycontactname", "emergencyname", "emergencycontact"] },
  emergencyPhone: { label: "Emergency contact phone", aliases: ["emergencycontactphone", "emergencyphone"] },
  studentEmail: { label: "Student email", aliases: ["studentemail", "email"] },
  g1First: { label: "Guardian 1 first name", required: true, aliases: ["guardian1firstname", "parent1firstname", "guardianfirstname", "parentfirstname", "guardian1first"] },
  g1Last: { label: "Guardian 1 last name", required: true, aliases: ["guardian1lastname", "parent1lastname", "guardianlastname", "parentlastname", "guardian1last"] },
  g1Email: { label: "Guardian 1 email", required: true, aliases: ["guardian1email", "parent1email", "guardianemail", "parentemail"] },
  g1Phone: { label: "Guardian 1 phone", aliases: ["guardian1phone", "parent1phone", "guardianphone", "parentphone"] },
  g1Relationship: { label: "Guardian 1 relationship", aliases: ["guardian1relationship", "parent1relationship", "relationship"] },
  g2First: { label: "Guardian 2 first name", aliases: ["guardian2firstname", "parent2firstname", "guardian2first"] },
  g2Last: { label: "Guardian 2 last name", aliases: ["guardian2lastname", "parent2lastname", "guardian2last"] },
  g2Email: { label: "Guardian 2 email", aliases: ["guardian2email", "parent2email"] },
  g2Phone: { label: "Guardian 2 phone", aliases: ["guardian2phone", "parent2phone"] },
  g2Relationship: { label: "Guardian 2 relationship", aliases: ["guardian2relationship", "parent2relationship"] },
};

const STAFF_IMPORT_ROLES = STAFF_ROLES.filter((r) => r !== ROLES.SUPER_ADMIN && r !== ROLES.ADMIN);
const STAFF_COLUMNS = {
  firstName: { label: "First name", required: true, aliases: ["firstname", "givenname", "forename", "first"] },
  lastName: { label: "Last name", required: true, aliases: ["lastname", "surname", "familyname", "last"] },
  email: { label: "Email", required: true, aliases: ["email", "emailaddress", "workemail"] },
  phone: { label: "Phone", aliases: ["phone", "phonenumber", "mobile", "telephone"] },
  role: { label: "Role", required: true, aliases: ["role", "position", "accounttype"] },
  department: { label: "Department", aliases: ["department", "dept"] },
  jobTitle: { label: "Job title", aliases: ["jobtitle", "title", "designation"] },
  employmentType: { label: "Employment type", aliases: ["employmenttype", "contract", "contracttype"] },
};

export const TEMPLATES = {
  students: {
    header: ["First name", "Last name", "Date of birth", "Gender", "Year group", "Class", "Day or boarding", "Nationality", "Allergies", "Emergency contact name", "Emergency contact phone", "Student email", "Guardian 1 first name", "Guardian 1 last name", "Guardian 1 email", "Guardian 1 phone", "Guardian 1 relationship", "Guardian 2 first name", "Guardian 2 last name", "Guardian 2 email", "Guardian 2 phone", "Guardian 2 relationship"],
    example: [["Ada", "Eze", "17/05/2013", "Female", "Year 7", "Year 7 Gold", "Day", "Nigerian", "Peanuts", "Aunty Bisi", "0803 555 0100", "", "Ngozi", "Eze", "ngozi.eze@example.com", "0803 555 0101", "Mother", "Chidi", "Eze", "chidi.eze@example.com", "0803 555 0102", "Father"]],
  },
  staff: {
    header: ["First name", "Last name", "Email", "Phone", "Role", "Department", "Job title", "Employment type"],
    example: [["Tola", "Adeyemi", "tola.adeyemi@example.com", "0803 555 0110", "teacher", "Sciences", "Chemistry teacher", "full_time"]],
  },
};
export const roleHelp = () => STAFF_IMPORT_ROLES.join(", ");

// ── Reading a file ────────────────────────────────────────────────────────────
function readTable(buffer, columns) {
  // Excel workbooks are read directly; anything else is treated as a CSV (text) file.
  const rows = isXlsx(buffer) ? parseXlsx(buffer) : parseCsv(buffer.toString("utf8"));
  if (rows.length < 2) throw ApiError.badRequest("The file has no data rows. Use the template: a header row, then one row per person.");
  if (rows.length - 1 > MAX_ROWS) throw ApiError.badRequest(`That file has ${rows.length - 1} rows. Import at most ${MAX_ROWS} at a time; split it into several files.`);
  const index = {};
  const headers = rows[0].map(norm);
  for (const [key, def] of Object.entries(columns)) {
    const i = headers.findIndex((h) => def.aliases.includes(h));
    if (i >= 0) index[key] = i;
  }
  const missing = Object.entries(columns).filter(([k, d]) => d.required && index[k] === undefined).map(([, d]) => d.label);
  if (missing.length) throw ApiError.badRequest(`The file is missing these columns: ${missing.join(", ")}. Download the template to see the layout.`);
  const cell = (r, key) => (index[key] === undefined ? "" : cap(r[index[key]] ?? ""));
  return { records: rows.slice(1).map((r, i) => ({ line: i + 2, get: (k) => cell(r, k) })), found: Object.keys(index).length };
}

/** Day first, as written in Nigeria: 17/05/2013, 17-05-2013, 17.05.2013, 2013-05-17, 17 May 2013, or an Excel date number. */
export function parseDate(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  let y, m, d;
  let t;
  if ((t = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, m, d] = t;
  else if ((t = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) [, d, m, y] = t;
  else if ((t = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s))) {
    const mi = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(t[2].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [d, m, y] = [t[1], mi + 1, t[3]];
  } else if (/^\d{5}$/.test(s) && Number(s) > 10000 && Number(s) < 80000) { // Excel stores dates as days since 1900
    const dt = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000);
    return Number.isNaN(dt.getTime()) ? null : dt;
  } else return null;
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d) ? dt : null;
}

const GENDERS = { male: "male", m: "male", boy: "male", female: "female", f: "female", girl: "female" };
const BOARDING = { day: "day", d: "day", "day student": "day", boarding: "boarding", boarder: "boarding", b: "boarding", boarders: "boarding", yes: "boarding", no: "day" };
const EMPLOYMENT = { "full time": "full_time", fulltime: "full_time", full_time: "full_time", "part time": "part_time", parttime: "part_time", part_time: "part_time", contract: "contract", contractor: "contract" };

// ── Students ──────────────────────────────────────────────────────────────────
function checkStudent(rec, ctx) {
  const errors = [], warnings = [];
  const g = (k) => rec.get(k);
  const data = { firstName: g("firstName"), lastName: g("lastName") };
  if (!data.firstName) errors.push("First name is missing");
  if (!data.lastName) errors.push("Last name is missing");

  const dob = parseDate(g("dateOfBirth"));
  if (!g("dateOfBirth")) errors.push("Date of birth is missing");
  else if (!dob) errors.push(`Date of birth "${g("dateOfBirth")}" isn't a real date. Write it like 17/05/2013 (day, month, year)`);
  else {
    const age = (Date.now() - dob.getTime()) / (365.25 * 86_400_000);
    if (age < 1 || age > 30) errors.push(`Date of birth ${g("dateOfBirth")} gives an age of ${Math.round(age)}. Check the day, month and year`);
    data.dateOfBirth = dob;
  }
  const gender = GENDERS[g("gender").toLowerCase()];
  if (!g("gender")) errors.push("Gender is missing"); else if (!gender) errors.push(`Gender "${g("gender")}" should be Male or Female`); else data.gender = gender;

  if (g("yearGroup")) data.yearGroup = g("yearGroup");
  if (g("className")) {
    const c = ctx.classes.get(g("className").toLowerCase());
    if (c) { data.classId = c._id; if (!data.yearGroup) data.yearGroup = c.yearGroup; } else warnings.push(`There's no class called "${g("className")}", so they won't be placed in one yet`);
  }
  if (g("boarding")) { const b = BOARDING[g("boarding").toLowerCase()]; if (b) data.boardingStatus = b; else warnings.push(`"${g("boarding")}" isn't Day or Boarding, so Day is used`); }
  if (g("nationality")) data.nationality = g("nationality");
  if (g("allergies")) data.allergies = g("allergies");
  if (g("emergencyName")) data.emergencyContactName = g("emergencyName");
  if (g("emergencyPhone")) { if (normalizePhone(g("emergencyPhone"))) data.emergencyContactPhone = g("emergencyPhone"); else warnings.push(`Emergency phone "${g("emergencyPhone")}" doesn't look like a phone number, so it was left out`); }
  if (g("studentEmail")) { const e = g("studentEmail").toLowerCase(); if (!EMAIL.test(e)) errors.push(`Student email "${g("studentEmail")}" isn't valid (or leave it blank)`); else if (ctx.emailsInFile.has(e) || ctx.existingEmails.has(e)) errors.push(`Student email ${e} is already used`); else { data.email = e; ctx.emailsInFile.add(e); } }

  data.guardians = [];
  const guardianErrorsBefore = errors.length;
  for (const n of ["1", "2"]) {
    const first = g(`g${n}First`), last = g(`g${n}Last`), email = g(`g${n}Email`).toLowerCase();
    if (n === "2" && !first && !last && !email) continue;
    const label = `Guardian ${n}`;
    if (!first || !last) { errors.push(`${label}'s first and last name are both needed`); continue; }
    if (!EMAIL.test(email)) { errors.push(email ? `${label}'s email "${email}" isn't valid` : `${label}'s email is missing (families sign in with it)`); continue; }
    if (data.guardians.some((x) => x.email === email)) { warnings.push(`${label} has the same email as Guardian 1, so only one is added`); continue; }
    const existing = ctx.users.get(email);
    if (existing && existing.role !== ROLES.PARENT) { errors.push(`${email} already belongs to a ${existing.role.replace("_", " ")}, so it can't be a guardian`); continue; }
    if (existing) warnings.push(`${label} (${email}) already has an account. The child is added to it`);
    const phone = g(`g${n}Phone`);
    if (phone && !normalizePhone(phone)) warnings.push(`${label}'s phone "${phone}" doesn't look like a phone number, so it was left out`);
    data.guardians.push({ firstName: first, lastName: last, email, phone: phone && normalizePhone(phone) ? phone : undefined, relationship: g(`g${n}Relationship`) || "Parent", isPrimary: n === "1" });
  }
  if (!data.guardians.length && errors.length === guardianErrorsBefore) errors.push("At least one guardian is needed");

  if (!errors.length) {
    const key = `${data.firstName}|${data.lastName}|${data.dateOfBirth.toISOString().slice(0, 10)}`.toLowerCase();
    if (ctx.seen.has(key)) errors.push(`Same child as line ${ctx.seen.get(key)} in this file`);
    else if (ctx.existingKids.has(key)) errors.push("Already enrolled: a student with this name and date of birth exists");
    ctx.seen.set(key, rec.line);
  }
  return { errors, warnings, data, label: `${data.firstName} ${data.lastName}`.trim() };
}

async function studentContext(recs) {
  const all = recs.flatMap((r) => ["g1Email", "g2Email", "studentEmail"].map((k) => r.get(k).toLowerCase()).filter(Boolean));
  const users = new Map((await User.find({ email: { $in: all } }).select("email role")).map((u) => [u.email, u]));
  const classes = new Map((await Class.find({ status: "active" }).select("name yearGroup")).map((c) => [c.name.toLowerCase(), c]));
  const names = [...new Set(recs.map((r) => r.get("firstName")).filter(Boolean))];
  const existingKids = new Set();
  if (names.length) {
    const kids = await User.find({ role: ROLES.STUDENT, firstName: { $in: names } }).collation({ locale: "en", strength: 2 }).select("firstName lastName");
    const profiles = await Student.find({ user: { $in: kids.map((k) => k._id) } }).select("user dateOfBirth");
    const byUser = new Map(kids.map((k) => [String(k._id), k]));
    for (const p of profiles) { const k = byUser.get(String(p.user)); existingKids.add(`${k.firstName}|${k.lastName}|${p.dateOfBirth.toISOString().slice(0, 10)}`.toLowerCase()); }
  }
  return { users, classes, existingEmails: new Set(users.keys()), emailsInFile: new Set(), seen: new Map(), existingKids };
}

// ── Staff ─────────────────────────────────────────────────────────────────────
function checkStaff(rec, ctx) {
  const errors = [], warnings = [];
  const g = (k) => rec.get(k);
  const data = { firstName: g("firstName"), lastName: g("lastName"), email: g("email").toLowerCase() };
  if (!data.firstName || !data.lastName) errors.push("First and last name are both needed");
  if (!EMAIL.test(data.email)) errors.push(data.email ? `Email "${data.email}" isn't valid` : "Email is missing");
  else if (ctx.users.has(data.email)) errors.push(`${data.email} already has an account`);
  else if (ctx.emailsInFile.has(data.email)) errors.push(`${data.email} appears twice in this file`);
  else ctx.emailsInFile.add(data.email);
  const role = g("role").toLowerCase().replace(/[\s-]+/g, "_");
  if (!g("role")) errors.push("Role is missing"); else if (!STAFF_IMPORT_ROLES.includes(role)) errors.push(`Role "${g("role")}" isn't one of: ${roleHelp()}${["admin", "super_admin"].includes(role) ? " (administrators are added one by one, not imported)" : ""}`); else data.role = role;
  if (g("phone")) { if (normalizePhone(g("phone"))) data.phone = g("phone"); else warnings.push(`Phone "${g("phone")}" doesn't look like a phone number, so it was left out`); }
  if (g("department")) data.department = g("department");
  if (g("jobTitle")) data.jobTitle = g("jobTitle");
  if (g("employmentType")) { const e = EMPLOYMENT[g("employmentType").toLowerCase()]; if (e) data.employmentType = e; else warnings.push(`Employment type "${g("employmentType")}" should be full_time, part_time or contract, so it was left out`); }
  return { errors, warnings, data, label: `${data.firstName} ${data.lastName}`.trim() };
}

async function staffContext(recs) {
  const emails = recs.map((r) => r.get("email").toLowerCase()).filter(Boolean);
  const users = new Map((await User.find({ email: { $in: emails } }).select("email role")).map((u) => [u.email, u]));
  return { users, emailsInFile: new Set() };
}

// ── Preview and commit ────────────────────────────────────────────────────────
const KINDS = {
  students: { columns: STUDENT_COLUMNS, context: studentContext, check: checkStudent },
  staff: { columns: STAFF_COLUMNS, context: staffContext, check: checkStaff },
};

/** Checks every row without saving anything. */
export async function preview(kind, buffer) {
  const k = KINDS[kind];
  const { records, found } = readTable(buffer, k.columns);
  const ctx = await k.context(records);
  const rows = records.map((rec) => {
    const r = k.check(rec, ctx);
    return { line: rec.line, name: r.label || "(no name)", status: r.errors.length ? "error" : r.warnings.length ? "warning" : "ok", errors: r.errors, warnings: r.warnings, data: r.data };
  });
  return { rows, columnsFound: found, total: rows.length, ready: rows.filter((r) => r.status !== "error").length, withWarnings: rows.filter((r) => r.status === "warning").length, withErrors: rows.filter((r) => r.status === "error").length };
}

export const BATCH = 15;

/**
 * Saves the rows that passed, one batch at a time. Every new account needs a deliberately slow password hash, so a
 * big file is done in small batches (the screen asks for the next one until `nextOffset` is null). That keeps each
 * request short and lets other people use the system in between. Rows with problems are skipped and reported; one
 * bad row never stops the rest, and re-running a batch is safe (people already added are recognised and skipped).
 */
export async function commit(kind, buffer, { offset = 0, limit = BATCH } = {}) {
  const p = await preview(kind, buffer);
  const start = Math.max(0, Math.floor(offset) || 0);
  const size = Math.min(Math.max(1, Math.floor(limit) || BATCH), 50);
  const slice = p.rows.slice(start, start + size);
  const created = [], failed = [], skipped = [];
  const credentials = [];
  const guardiansToInvite = [];
  for (const row of slice) {
    if (row.status === "error") { skipped.push({ line: row.line, name: row.name, reasons: row.errors }); continue; }
    try {
      if (kind === "students") {
        const { classId, ...data } = row.data;
        const { student, credentials: creds, newGuardians } = await enrolStudent(data);
        if (classId) await Student.updateOne({ _id: student._id }, { $set: { class: classId } });
        for (const c of creds) { c.forName = row.name; c.forId = student.studentId; credentials.push(c); } // same objects: inviting later updates them
        guardiansToInvite.push(...newGuardians);
        created.push({ line: row.line, name: row.name, id: student.studentId });
      } else {
        const { staff, tempPassword } = await createStaffMember(row.data);
        const cred = { role: row.data.role, email: row.data.email, tempPassword, isNew: true, forName: row.name, forId: staff.staffId };
        if (await sendAccountInvite(staff.user).catch(() => false)) { cred.invited = true; delete cred.tempPassword; }
        credentials.push(cred);
        created.push({ line: row.line, name: row.name, id: staff.staffId });
      }
    } catch (e) {
      failed.push({ line: row.line, name: row.name, reason: e.message || "Something went wrong" });
    }
  }
  if (guardiansToInvite.length) await inviteNewGuardians(guardiansToInvite);
  const end = start + slice.length;
  return { created, skipped, failed, credentials, total: p.rows.length, nextOffset: end < p.rows.length ? end : null };
}
