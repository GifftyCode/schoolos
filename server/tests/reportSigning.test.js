import { describe, it, expect, beforeEach } from "vitest";
import zlib from "node:zlib";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Assessment from "../models/Assessment.js";
import Result from "../models/Result.js";
import ReportCard from "../models/ReportCard.js";
import { ROLES } from "../utils/roles.js";
import { cardFingerprint, newVerifyCode } from "../utils/reportFingerprint.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
let ctx;
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };

/** A real, valid PNG (a dark scribble on transparency) built here so the tests need no files. */
function png(w = 200, h = 80) {
  const crcT = (b) => { const t = Buffer.alloc(4); t.writeUInt32BE(zlib.crc32(b) >>> 0); return t; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); return Buffer.concat([len, td, crcT(td)]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const rows = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; if (Math.abs(y - (h / 2 + 20 * Math.sin(x / 10))) < 3) { rows[o] = 10; rows[o + 1] = 20; rows[o + 2] = 90; rows[o + 3] = 255; } }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
const dataUrl = (b = png()) => `data:image/png;base64,${b.toString("base64")}`;
const putSig = (u, image = dataUrl()) => api().put("/api/signatures/me").set(u.h).send({ image });
const pdf = (u, studentId) => new Promise((resolve) => api().get(`/api/report-cards/${studentId}/pdf?academicYearId=${ctx.year._id}&termId=${ctx.term._id}`).set(u.h).buffer(true).parse((r, done) => { const c = []; r.on("data", (x) => c.push(x)); r.on("end", () => done(null, Buffer.concat(c))); }).then(resolve));
const body = (extra = {}) => ({ academicYearId: String(ctx.year._id), termId: String(ctx.term._id), ...extra });
const sign = (u, as_, studentId = ctx.ada.doc._id) => api().post(`/api/report-cards/${studentId}/sign`).set(u.h).send(body({ as: as_ }));
const card = (u, studentId = ctx.ada.doc._id) => api().get(`/api/report-cards/${studentId}?academicYearId=${ctx.year._id}&termId=${ctx.term._id}`).set(u.h);
const comment = (u, text) => api().patch(`/api/report-cards/${ctx.ada.doc._id}`).set(u.h).send(body({ classTeacherComment: text }));
const publish = (u) => api().patch(`/api/report-cards/${ctx.ada.doc._id}/publish`).set(u.h).send(body({ published: true }));

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  const now = Date.now();
  settings.academicYears.push({ label: "2026/2027", startDate: new Date(now - 60 * DAY), endDate: new Date(now + 200 * DAY), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY) }] });
  await settings.save();
  const year = settings.academicYears[0]; const term = year.terms[0];
  const teacher = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Tutor" });
  const other = await as(ROLES.TEACHER, { firstName: "Chika", lastName: "Other" });
  const staff = await Staff.create({ user: teacher.user._id, staffId: "STF-1" });
  await Staff.create({ user: other.user._id, staffId: "STF-2" });
  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const klass = await Class.create({ name: "Year 7", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, classTeacher: staff._id, subjects: [{ subject: maths._id, teacher: staff._id }] });
  const mum = await as(ROLES.PARENT);
  const kid = async (n, first, last, results = true) => {
    const u = await createUser(ROLES.STUDENT, { firstName: first, lastName: last, email: `k${n}@students.school.local` });
    return { user: u, doc: await Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", class: klass._id, yearGroup: "Year 7", guardians: [{ parent: mum.user._id }] }) };
  };
  const ada = await kid(1, "Ada", "Okafor");
  const tunde = await kid(2, "Tunde", "Bello");
  const principal = await as(ROLES.PRINCIPAL, { firstName: "Head", lastName: "Principal" });
  const admin = await as(ROLES.ADMIN);
  const assessment = await Assessment.create({ class: klass._id, subject: maths._id, teacher: staff._id, createdBy: teacher.user._id, academicYearId: year._id, academicYearLabel: year.label, termId: term._id, termLabel: term.name, name: "Mid-term", type: "exam", maxScore: 100, weight: 100, status: "published" });
  await Result.create({ assessment: assessment._id, student: ada.doc._id, score: 80, gradedBy: teacher.user._id });
  await Result.create({ assessment: assessment._id, student: tunde.doc._id, score: 60, gradedBy: teacher.user._id });
  ctx = { year, term, teacher, other, klass, mum, ada, tunde, principal, admin };
});

describe("keeping a signature on file", () => {
  it("accepts a real PNG and shows it back to its owner only", async () => {
    expect((await putSig(ctx.teacher)).status).toBe(200);
    expect((await api().get("/api/signatures/me").set(ctx.teacher.h)).body.data).toMatchObject({ has: true, width: 200, height: 80 });
    const img = await new Promise((r) => api().get("/api/signatures/me/image").set(ctx.teacher.h).buffer(true).parse((res, done) => { const c = []; res.on("data", (x) => c.push(x)); res.on("end", () => done(null, Buffer.concat(c))); }).then(r));
    expect(img.headers["content-type"]).toBe("image/png");
    expect((await api().get("/api/signatures/me").set(ctx.other.h)).body.data.has).toBe(false); // someone else's is not visible
  });
  it("refuses anything that isn't a PNG of a sensible size", async () => {
    expect((await putSig(ctx.teacher, "data:image/png;base64,notbase64!!")).status).toBe(400);
    expect((await putSig(ctx.teacher, `data:image/jpeg;base64,${png().toString("base64")}`)).status).toBe(400);
    expect((await putSig(ctx.teacher, `data:image/png;base64,${Buffer.from("<svg onload=alert(1)>padding padding padding padding").toString("base64")}`)).status).toBe(400); // claims PNG, isn't
    expect((await putSig(ctx.teacher, dataUrl(png(20, 10)))).status).toBe(400); // too small
    expect((await putSig(ctx.teacher, dataUrl(png(1500, 700)))).status).toBe(400); // too big
  });
  it("only people who sign report cards may keep one", async () => {
    expect((await putSig(ctx.mum)).status).toBe(403);
    expect((await api().get("/api/signatures/me").set(ctx.mum.h)).status).toBe(403);
    expect((await api().get("/api/signatures/me")).status).toBe(401);
  });
  it("can be removed", async () => {
    await putSig(ctx.teacher);
    expect((await api().delete("/api/signatures/me").set(ctx.teacher.h)).status).toBe(200);
    expect((await api().get("/api/signatures/me").set(ctx.teacher.h)).body.data.has).toBe(false);
  });
});

describe("who can sign", () => {
  it("needs a signature on file first", async () => {
    const r = await sign(ctx.teacher, "classTeacher");
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/Add your signature first/);
  });
  it("the class teacher signs as class teacher, the principal as principal, and nobody else", async () => {
    for (const u of [ctx.teacher, ctx.principal, ctx.other, ctx.admin]) if (u !== ctx.admin && u !== ctx.other) await putSig(u);
    await putSig(ctx.other); await putSig(ctx.admin);
    expect((await sign(ctx.teacher, "classTeacher")).status).toBe(200);
    expect((await sign(ctx.principal, "principal")).status).toBe(200);
    expect((await sign(ctx.teacher, "principal")).status).toBe(403); // a teacher can't sign as principal
    expect((await sign(ctx.principal, "classTeacher")).status).toBe(403); // nor the principal as someone's class teacher
    expect((await sign(ctx.other, "classTeacher")).status).toBe(403); // a teacher of another class
    expect((await sign(ctx.admin, "principal")).status).toBe(403);
    expect((await sign(ctx.mum, "classTeacher")).status).toBe(403);
  });
  it("there must be approved results to sign", async () => {
    await putSig(ctx.teacher);
    await Result.deleteMany({});
    const r = await sign(ctx.teacher, "classTeacher");
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/no approved results/);
  });
});

describe("a signature only counts while the card is unchanged", () => {
  beforeEach(async () => { await putSig(ctx.teacher); await putSig(ctx.principal); await comment(ctx.teacher, "A good term."); });

  it("shows who signed, valid until a comment changes, and valid again after re-signing", async () => {
    await sign(ctx.teacher, "classTeacher");
    let c = (await card(ctx.teacher)).body.data;
    expect(c.signatures).toEqual([expect.objectContaining({ as: "classTeacher", name: "Ade Tutor", title: "Class teacher", valid: true, mine: true })]);
    expect(c.signAs).toEqual(["classTeacher"]);
    expect(c.verifyCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{2}$/);
    await comment(ctx.teacher, "A very good term.");
    c = (await card(ctx.teacher)).body.data;
    expect(c.signatures[0].valid).toBe(false);
    await sign(ctx.teacher, "classTeacher");
    expect((await card(ctx.teacher)).body.data.signatures[0].valid).toBe(true);
  });
  it("marks change after signing invalidate the signature too", async () => {
    await sign(ctx.teacher, "classTeacher");
    await Result.updateOne({ student: ctx.ada.doc._id }, { $set: { score: 95 } });
    expect((await card(ctx.teacher)).body.data.signatures[0].valid).toBe(false);
  });
  it("you can take back only your own signature", async () => {
    await sign(ctx.teacher, "classTeacher");
    await sign(ctx.principal, "principal");
    const del = (u, as_) => api().delete(`/api/report-cards/${ctx.ada.doc._id}/sign`).set(u.h).send(body({ as: as_ }));
    expect((await del(ctx.principal, "classTeacher")).status).toBe(403);
    expect((await del(ctx.teacher, "classTeacher")).status).toBe(200);
    expect((await card(ctx.teacher)).body.data.signatures.map((s) => s.as)).toEqual(["principal"]);
  });
  it("families see the signatures on a published card but are told nothing about who may sign", async () => {
    await sign(ctx.teacher, "classTeacher");
    await publish(ctx.teacher);
    const c = (await card(ctx.mum)).body.data;
    expect(c.signatures[0]).toMatchObject({ name: "Ade Tutor", valid: true, mine: false });
    expect(c.signAs).toEqual([]);
    expect(c.verifyCode).toBeUndefined();
  });
});

describe("the printed report card", () => {
  beforeEach(async () => { await putSig(ctx.teacher); await putSig(ctx.principal); await comment(ctx.teacher, "A good term."); await publish(ctx.teacher); });

  it("carries the signatures and a verification code once signed, and is larger because of the images", async () => {
    const plain = await pdf(ctx.teacher, ctx.ada.doc._id);
    await sign(ctx.teacher, "classTeacher"); await sign(ctx.principal, "principal");
    const signed = await pdf(ctx.mum, ctx.ada.doc._id);
    expect(signed.body.slice(0, 5).toString()).toBe("%PDF-");
    expect(signed.body.length).toBeGreaterThan(plain.body.length + 500);
  });
  it("a signature that no longer matches the card is left off the print", async () => {
    await sign(ctx.teacher, "classTeacher");
    const signed = await pdf(ctx.teacher, ctx.ada.doc._id);
    await comment(ctx.teacher, "Changed my mind.");
    const after = await pdf(ctx.teacher, ctx.ada.doc._id);
    expect(after.body.length).toBeLessThan(signed.body.length - 500);
  });
});

describe("checking a card is genuine (public)", () => {
  beforeEach(async () => { await putSig(ctx.teacher); await putSig(ctx.principal); await comment(ctx.teacher, "A good term."); await publish(ctx.teacher); await sign(ctx.teacher, "classTeacher"); await sign(ctx.principal, "principal"); });
  const code = async () => (await ReportCard.findOne({ student: ctx.ada.doc._id })).verifyCode;

  it("needs no sign-in, shows the school, term, initials and signers, and says it's valid", async () => {
    const r = await api().get(`/api/verify/${await code()}`);
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ document: "Report card", term: "Term 1", year: "2026/2027", student: "A. O.", valid: true });
    expect(r.body.data.signatures.map((s) => s.title)).toEqual(["Class teacher", "Principal"]);
    expect(JSON.stringify(r.body)).not.toMatch(/Okafor|STU-1/); // never the full name or the student number
  });
  it("says it has been changed once the card no longer matches", async () => {
    await comment(ctx.teacher, "Different words.");
    const r = await api().get(`/api/verify/${await code()}`);
    expect(r.body.data.valid).toBe(false);
    expect(r.body.data.signatures.some((s) => !s.valid)).toBe(true);
  });
  it("says not valid if the card is unpublished, and 404s on an unknown or malformed code", async () => {
    await api().patch(`/api/report-cards/${ctx.ada.doc._id}/publish`).set(ctx.teacher.h).send(body({ published: false }));
    expect((await api().get(`/api/verify/${await code()}`)).body.data.valid).toBe(false);
    expect((await api().get("/api/verify/ABCD-EFGH-JK")).status).toBe(404);
    expect((await api().get("/api/verify/nonsense")).status).toBe(404);
  });
  it("accepts the code in lower case with spaces trimmed", async () => {
    expect((await api().get(`/api/verify/${(await code()).toLowerCase()}`)).status).toBe(200);
  });
});

describe("signing a whole class", () => {
  it("signs every card that has results and says what it skipped; a teacher of another class is refused", async () => {
    await putSig(ctx.teacher); await putSig(ctx.other);
    const ok = await api().post("/api/report-cards/sign-class").set(ctx.teacher.h).send(body({ classId: String(ctx.klass._id), as: "classTeacher" }));
    expect(ok.status).toBe(200);
    expect(ok.body.data.signed + ok.body.data.skipped.length).toBe(2);
    expect(ok.body.data.signed).toBe(2);
    expect(await ReportCard.countDocuments({ "signatures.classTeacher": { $exists: true } })).toBe(2);
    const no = await api().post("/api/report-cards/sign-class").set(ctx.other.h).send(body({ classId: String(ctx.klass._id), as: "classTeacher" }));
    expect(no.status).toBe(403);
  });
});

describe("fingerprints and codes", () => {
  it("change when anything on the card changes, and codes avoid look-alike characters", () => {
    const base = { studentId: "s", yearId: "y", termId: "t", card: { subjects: [{ name: "Maths", average: 80, assessments: [{ name: "Exam", score: 80, maxScore: 100 }] }], overallAverage: 80, position: 1 }, doc: { classTeacherComment: "Good", principalComment: "", conduct: "" } };
    const h = cardFingerprint(base);
    expect(cardFingerprint(base)).toBe(h);
    expect(cardFingerprint({ ...base, doc: { ...base.doc, conduct: "Excellent" } })).not.toBe(h);
    expect(cardFingerprint({ ...base, card: { ...base.card, position: 2 } })).not.toBe(h);
    for (let i = 0; i < 50; i++) expect(newVerifyCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/);
  });
});
