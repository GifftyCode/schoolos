import { emit } from "./domainEvents.js";
import mongoose from "mongoose";
import Student from "../models/Student.js";
import User from "../models/User.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { getNextSequence } from "../models/Counter.js";
import { generateTempPassword } from "./userProvisioning.js";
import { generateStudentEmail } from "./generateStudentEmail.js";
import { ROLES } from "./roles.js";

// Called when a parent accepts an offer. The applicant (parent) already has
// a real User account from applying — so unlike admin-created enrollment
// (studentController.createStudent), there's no guardian to find-or-create,
// just one to link. Returns { student, credentials } where credentials is
// only the new student login (the parent already has theirs).
export async function enrollFromApplication(application) {
  const session = await mongoose.startSession();
  let student;
  let credentials;

  try {
    await session.withTransaction(async () => {
      const seq = await getNextSequence("student");
      const studentId = `STU-${String(seq).padStart(4, "0")}`;

      const settings = await SchoolSettings.getSettings();
      const email = generateStudentEmail({
        firstName: application.studentFirstName,
        lastName: application.studentLastName,
        studentId,
        domain: settings.studentEmailDomain,
      });

      const tempPassword = generateTempPassword();
      const [studentUser] = await User.create(
        [{
          firstName: application.studentFirstName,
          lastName: application.studentLastName,
          email, role: ROLES.STUDENT, password: tempPassword,
        }],
        { session }
      );
      credentials = { email, tempPassword };

      [student] = await Student.create(
        [{
          user: studentUser._id, studentId,
          dateOfBirth: application.dateOfBirth,
          gender: application.gender,
          nationality: application.nationality,
          yearGroup: application.yearGroupApplyingFor,
          boardingStatus: application.boardingPreference,
          allergies: application.medicalInfo?.allergies,
          emergencyContactName: application.medicalInfo?.emergencyContactName,
          emergencyContactPhone: application.medicalInfo?.emergencyContactPhone,
          guardians: [{ parent: application.applicant, relationship: "Parent", isPrimary: true }],
          admissionDate: new Date(),
        }],
        { session }
      );

      application.status = "enrolled";
      application.enrolledStudent = student._id;
      application.pushTimeline("enrolled", "Offer accepted — student account created", application.applicant);
      await application.save({ session });
    });
  } finally {
    session.endSession();
  }

  await emit("application.status", { applicationId: application._id, status: "enrolled" });
  return { student, credentials };
}
