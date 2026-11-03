import mongoose from "mongoose";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import User from "../models/User.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { getNextSequence } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { generateTempPassword } from "../utils/userProvisioning.js";
import { generateStudentEmail } from "../utils/generateStudentEmail.js";
import { sendAccountInvite } from "../utils/invites.js";

/**
 * Creates a student's own login, links or creates each guardian's login, and creates the student profile, all in one
 * transaction. Used by the enrolment form and by bulk import, so both follow exactly the same rules.
 * Returns { student, credentials, newGuardians }; call inviteNewGuardians() afterwards (outside the transaction).
 */
export async function enrolStudent(data) {
  const { firstName, lastName, email, dateOfBirth, gender, nationality, yearGroup, boardingStatus, allergies, emergencyContactName, emergencyContactPhone, guardians } = data;

  if (email) {
    const existingStudentEmail = await User.findOne({ email });
    if (existingStudentEmail) throw ApiError.conflict("An account with this email already exists");
  }

  const session = await mongoose.startSession();
  let student;
  const credentials = []; // { email, tempPassword, isNew } for the admin to relay
  const newGuardians = []; // { user, cred }: invited by email after the commit

  try {
    await session.withTransaction(async () => {
      // withTransaction may retry this callback; start from a clean slate.
      credentials.length = 0;
      newGuardians.length = 0;
      // studentId first, because the auto-generated email (when none is given) is built from it.
      const seq = await getNextSequence("student");
      const studentId = `STU-${String(seq).padStart(4, "0")}`;

      let finalEmail = email;
      if (!finalEmail) {
        const settings = await SchoolSettings.getSettings();
        finalEmail = generateStudentEmail({ firstName, lastName, studentId, domain: settings.studentEmailDomain });
      }

      const studentTempPassword = generateTempPassword();
      const [studentUser] = await User.create([{ firstName, lastName, email: finalEmail, role: ROLES.STUDENT, password: studentTempPassword }], { session });
      credentials.push({ role: "student", email: finalEmail, tempPassword: studentTempPassword, isNew: true });

      const guardianLinks = [];
      for (const g of guardians) {
        let parentUser = await User.findOne({ email: g.email }).session(session);
        if (parentUser && parentUser.role !== ROLES.PARENT) {
          throw ApiError.conflict(`${g.email} already exists as a ${parentUser.role.replace("_", " ")}, cannot also be a parent`);
        }
        if (!parentUser) {
          const tempPassword = generateTempPassword();
          [parentUser] = await User.create([{ firstName: g.firstName, lastName: g.lastName, email: g.email, phone: g.phone, role: ROLES.PARENT, password: tempPassword }], { session });
          const cred = { role: "parent", email: g.email, tempPassword, isNew: true };
          credentials.push(cred);
          newGuardians.push({ user: parentUser, cred });
        }
        guardianLinks.push({ parent: parentUser._id, relationship: g.relationship, isPrimary: g.isPrimary });
      }

      [student] = await Student.create([{ user: studentUser._id, studentId, dateOfBirth, gender, nationality, yearGroup, boardingStatus, allergies, emergencyContactName, emergencyContactPhone, guardians: guardianLinks, admissionDate: new Date() }], { session });

      student = await student.populate([
        { path: "user", select: "-password -refreshTokens" },
        { path: "guardians.parent", select: "-password -refreshTokens" },
      ]);
    });
  } finally {
    session.endSession();
  }
  return { student, credentials, newGuardians };
}

/** New guardians get an emailed invite and never see a password on screen; if the email can't go, the credential keeps the temporary password. */
export async function inviteNewGuardians(newGuardians, { concurrency = 8 } = {}) {
  for (let i = 0; i < newGuardians.length; i += concurrency) {
    await Promise.all(newGuardians.slice(i, i + concurrency).map(async ({ user, cred }) => {
      try {
        if (await sendAccountInvite(user)) { cred.invited = true; delete cred.tempPassword; }
      } catch { /* the temporary password stays on the credential so nobody is locked out */ }
    }));
  }
}

/** Creates a staff login and profile in one transaction. Returns { staff, tempPassword }. */
export async function createStaffMember(data) {
  const { firstName, lastName, email, phone, role, department, jobTitle, employmentType } = data;
  const existing = await User.findOne({ email });
  if (existing) throw ApiError.conflict("An account with this email already exists");

  const session = await mongoose.startSession();
  let staff;
  const tempPassword = generateTempPassword();
  try {
    await session.withTransaction(async () => {
      const [user] = await User.create([{ firstName, lastName, email, phone, role, password: tempPassword }], { session });
      const seq = await getNextSequence("staff");
      const staffId = `STF-${String(seq).padStart(4, "0")}`;
      [staff] = await Staff.create([{ user: user._id, staffId, department, jobTitle, employmentType }], { session });
      staff = await staff.populate("user", "-password -refreshTokens");
    });
  } finally {
    session.endSession();
  }
  return { staff, tempPassword };
}
