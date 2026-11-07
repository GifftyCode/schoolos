import crypto from "crypto";

/**
 * A fingerprint of everything a report card says: marks, position, comments and conduct. A signature stores the
 * fingerprint it was made over, so any later change to the card makes the signature stop counting.
 */
export function cardFingerprint({ studentId, yearId, termId, card, doc }) {
  const body = {
    s: String(studentId), y: String(yearId), t: String(termId),
    subjects: card.subjects.map((s) => ({ n: s.name, a: s.average, as: s.assessments.map((a) => [a.name, a.score, a.maxScore]) })),
    overall: card.overallAverage, pos: card.position ?? null,
    ct: doc?.classTeacherComment ?? "", pr: doc?.principalComment ?? "", cd: doc?.conduct ?? "",
  };
  return crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes (0/O, 1/I)
/** A short code to print on the card, like K7QM-4XH2-9T. */
export function newVerifyCode() {
  const bytes = crypto.randomBytes(10);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}
