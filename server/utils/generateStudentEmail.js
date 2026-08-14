// Turns "John" + "O'Brien-Smith" + "STU-0012" into something like
// "john.obriensmith.stu0012@students.ivoryhall.edu" — always unique because
// it's built from the (already-unique) studentId, and always a valid email
// shape regardless of what characters appear in the student's real name.
function slug(value) {
  return value
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // strip accents
    .replace(/[^a-z0-9]/g, "");
}

export function generateStudentEmail({ firstName, lastName, studentId, domain }) {
  const localPart = [slug(firstName), slug(lastName), slug(studentId)]
    .filter(Boolean)
    .join(".");
  return `${localPart}@${domain}`;
}
