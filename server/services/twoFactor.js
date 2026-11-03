import SchoolSettings from "../models/SchoolSettings.js";

/** The name shown beside the code in the authenticator app. */
export async function getSchoolName() {
  const s = await SchoolSettings.getSettings();
  return s.shortName || s.schoolName;
}
