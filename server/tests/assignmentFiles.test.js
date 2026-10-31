import { describe, it, expect, beforeEach, afterAll } from "vitest";
import fs from "fs";
import path from "path";
import SchoolSettings from "../models/SchoolSettings.js";
import Subject from "../models/Subject.js";
import Staff from "../models/Staff.js";
import Class from "../models/Class.js";
import Student from "../models/Student.js";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import { ROLES } from "../utils/roles.js";
import { signatureProblem } from "../utils/fileSignature.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86400000;
const PDF = (text = "worksheet") => ({ content: `%PDF-1.4 ${text}`, name: `${text}.pdf`, type: "application/pdf" });
const PNG = { content: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from("fakepng")]), name: "answer.png", type: "image/png" };
let ctx;

const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const read = (res) => res.buffer(true).parse((r, cb) => { const c = []; r.on("data", (d) => c.push(d)); r.on("end", () => cb(null, Buffer.concat(c))); });
const diskPath = (key) => path.resolve("uploads", key.replace(/^local:/, ""));

afterAll(() => {
  for (const d of ["assignments", "submissions"]) fs.rmSync(path.resolve("uploads", d), { recursive: true, force: true });
});

beforeEach(async () => {
  const settings = await SchoolSettings.getSettings();
  const now = Date.now();
  settings.academicYears.push({
    label: "2026/2027", startDate: new Date(now - 60 * DAY), endDate: new Date(now + 200 * DAY), isCurrent: true,
    terms: [{ name: "Term 1", startDate: new Date(now - 30 * DAY), endDate: new Date(now + 60 * DAY) }],
  });
  await settings.save();
  const year = settings.academicYears[0];

  const ade = await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" });
  ade.staff = await Staff.create({ user: ade.user._id, staffId: "STF-1" });
  const bisi = await as(ROLES.TEACHER, { firstName: "Bisi", lastName: "Teacher" });
  bisi.staff = await Staff.create({ user: bisi.user._id, staffId: "STF-2" });
  const maths = await Subject.create({ name: "Mathematics", code: "MTH" });
  const [klass, other] = await Class.create([
    { name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: year._id, academicYearLabel: year.label, subjects: [{ subject: maths._id, teacher: ade.staff._id }] },
    { name: "Year 8 Blue", yearGroup: "Year 8", academicYearId: year._id, academicYearLabel: year.label, subjects: [{ subject: maths._id, teacher: bisi.staff._id }] },
  ]);

  const parent = await as(ROLES.PARENT);
  const stranger = await as(ROLES.PARENT); // her child is in the same class as ours
  const unrelated = await as(ROLES.PARENT); // no child in this class at all
  const mk = async (n, c, guardian) => {
    const u = await createUser(ROLES.STUDENT);
    const doc = await Student.create({ user: u._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "male", class: c._id, yearGroup: c.yearGroup, guardians: [{ parent: guardian._id }] });
    return { user: u, doc, h: bearer((await loginAs(u)).token) };
  };
  const child = await mk(1, klass, parent.user);
  const classmate = await mk(2, klass, stranger.user);
  const outsider = await mk(3, other, unrelated.user);
  const admin = await as(ROLES.ADMIN);

  const made = await api().post("/api/assignments").set(ade.h).send({
    classId: String(klass._id), subjectId: String(maths._id), title: "Fractions worksheet", instructions: "Complete questions 1-10",
    dueDate: new Date(now + 3 * DAY).toISOString(), maxScore: 20,
  });
  const assignment = made.body.data.assignment;
  ctx = { year, ade, bisi, klass, other, maths, parent, stranger, unrelated, child, classmate, outsider, admin, assignment };
});

const attach = (h, files, id = ctx.assignment._id) => {
  let req = api().post(`/api/assignments/${id}/attachments`).set(h);
  for (const f of files) req = req.attach("files", Buffer.from(f.content), { filename: f.name, contentType: f.type });
  return req;
};
const submit = (h, fields = {}, files = [], id = ctx.assignment._id) => {
  let req = api().post(`/api/assignments/${id}/submissions`).set(h);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, typeof v === "string" ? v : JSON.stringify(v));
  for (const f of files) req = req.attach("files", Buffer.from(f.content), { filename: f.name, contentType: f.type });
  return req;
};

describe("file signature checks", () => {
  const f = (mimetype, buf, name = "x") => ({ mimetype, buffer: Buffer.from(buf), originalname: name });
  it("accepts real files and rejects disguised ones", () => {
    expect(signatureProblem(f("application/pdf", "%PDF-1.7"))).toBeNull();
    expect(signatureProblem(f("image/png", [0x89, 0x50, 0x4e, 0x47, 1]))).toBeNull();
    expect(signatureProblem(f("image/jpeg", [0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    expect(signatureProblem(f("application/vnd.openxmlformats-officedocument.wordprocessingml.document", [0x50, 0x4b, 0x03, 0x04]))).toBeNull();
    expect(signatureProblem(f("text/plain", "just some notes"))).toBeNull();
    expect(signatureProblem(f("application/pdf", "MZ\u0090 executable", "evil.pdf"))).toMatch(/evil\.pdf doesn't look like a real pdf/);
    expect(signatureProblem(f("image/png", "GIF89a"))).toMatch(/real png/);
    expect(signatureProblem(f("text/plain", [0x68, 0x00, 0x69]))).toMatch(/real plain/);
    expect(signatureProblem(f("application/zip", "PK\u0003\u0004"))).toMatch(/isn't accepted/);
    expect(signatureProblem(f("application/pdf", ""))).toBeTruthy(); // empty file
  });
});

describe("assignment attachments", () => {
  it("lets the teacher attach worksheets, listing only safe metadata", async () => {
    const res = await attach(ctx.ade.h, [PDF("worksheet"), PNG]);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.attachments).toHaveLength(2);
    expect(res.body.data.attachments[0]).toMatchObject({ fileName: "worksheet.pdf", mimeType: "application/pdf" });
    expect(JSON.stringify(res.body)).not.toMatch(/fileKey|uploads|local:/);

    const seen = await api().get(`/api/assignments/${ctx.assignment._id}`).set(ctx.child.h);
    expect(seen.body.data.assignment.attachments).toHaveLength(2);
    expect(JSON.stringify(seen.body)).not.toMatch(/fileKey/);
    const list = await api().get("/api/assignments").set(ctx.child.h);
    expect(JSON.stringify(list.body)).not.toMatch(/fileKey/);
  });

  it("only lets the assignment's own teacher (or leadership) change attachments", async () => {
    expect((await attach(ctx.bisi.h, [PDF()])).status).toBe(403);
    expect((await attach(ctx.child.h, [PDF()])).status).toBe(403);
    expect((await attach(ctx.parent.h, [PDF()])).status).toBe(403);
    expect((await attach(ctx.admin.h, [PDF("from admin")])).status).toBe(201);
  });

  it("validates files by content and type, and caps the count at five", async () => {
    expect((await attach(ctx.ade.h, [])).status).toBe(400);
    const disguised = await attach(ctx.ade.h, [{ content: "MZ not a pdf", name: "fake.pdf", type: "application/pdf" }]);
    expect(disguised.status).toBe(400);
    expect(disguised.body.message).toMatch(/fake\.pdf doesn't look like a real pdf/);
    const zip = await attach(ctx.ade.h, [{ content: "PK", name: "a.zip", type: "application/zip" }]);
    expect(zip.status).toBe(400);
    expect(zip.body.message).toMatch(/PDF, image, Word, Excel, PowerPoint or text/);

    const five = await attach(ctx.ade.h, [1, 2, 3, 4, 5].map((n) => PDF(`w${n}`)));
    expect(five.status).toBe(201);
    const sixth = await attach(ctx.ade.h, [PDF("w6")]);
    expect(sixth.status).toBe(400);
    expect(sixth.body.message).toMatch(/up to 5 attachments/);
    const tooMany = await attach(ctx.admin.h, [1, 2, 3, 4, 5, 6].map((n) => PDF(`z${n}`)), (await Assignment.create({
      class: ctx.klass._id, subject: ctx.maths._id, teacher: ctx.ade.staff._id, createdBy: ctx.ade.user._id, title: "Other", instructions: "x", dueDate: new Date(Date.now() + DAY),
    }))._id);
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.message).toMatch(/up to 5 files/);
  });

  it("serves a file only to the class, their parents, and the staff who run it", async () => {
    const [file] = (await attach(ctx.ade.h, [PDF("fractions")])).body.data.attachments;
    const url = `/api/assignments/${ctx.assignment._id}/attachments/${file._id}`;
    for (const who of [ctx.child, ctx.classmate, ctx.parent, ctx.ade, ctx.admin]) {
      const res = await read(api().get(url).set(who.h));
      expect(res.status).toBe(200);
      expect(res.body.toString()).toBe("%PDF-1.4 fractions");
      expect(res.headers["content-disposition"]).toMatch(/attachment; filename\*=UTF-8''fractions\.pdf/);
      expect(res.headers["cache-control"]).toMatch(/no-store/);
    }
    for (const who of [ctx.outsider, ctx.unrelated, ctx.bisi]) expect((await api().get(url).set(who.h)).status, "denied").toBe(403);
    // a parent of ANY child in the class may read the class worksheet
    expect((await api().get(url).set(ctx.stranger.h)).status).toBe(200);
    expect((await api().get(url)).status).toBe(401);
    expect((await api().get(`/api/assignments/${ctx.assignment._id}/attachments/000000000000000000000000`).set(ctx.child.h)).status).toBe(404);
  });

  it("removes an attachment from the list and from storage", async () => {
    const [file] = (await attach(ctx.ade.h, [PDF("old")])).body.data.attachments;
    const key = (await Assignment.findById(ctx.assignment._id).select("+attachments.fileKey")).attachments[0].fileKey;
    expect(fs.existsSync(diskPath(key))).toBe(true);
    expect((await api().delete(`/api/assignments/${ctx.assignment._id}/attachments/${file._id}`).set(ctx.bisi.h)).status).toBe(403);
    const res = await api().delete(`/api/assignments/${ctx.assignment._id}/attachments/${file._id}`).set(ctx.ade.h);
    expect(res.body.data.attachments).toEqual([]);
    expect(fs.existsSync(diskPath(key))).toBe(false);
  });
});

describe("submitting work with files", () => {
  it("accepts text plus files, and never exposes storage keys", async () => {
    const res = await submit(ctx.child.h, { content: "My answers are attached" }, [PDF("answers"), PNG]);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.submission.files).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toMatch(/fileKey|local:/);
    const mine = await api().get(`/api/assignments/${ctx.assignment._id}/my-submission`).set(ctx.child.h);
    expect(mine.body.data.submission.files.map((f) => f.fileName)).toEqual(["answers.pdf", "answer.png"]);
  });

  it("accepts a file on its own, and still accepts plain text or links (JSON)", async () => {
    expect((await submit(ctx.child.h, {}, [PNG])).status).toBe(201);
    const json = await api().post(`/api/assignments/${ctx.assignment._id}/submissions`).set(ctx.classmate.h).send({ content: "Just text" });
    expect(json.status).toBe(201);
    const link = await api().post(`/api/assignments/${ctx.assignment._id}/submissions`).set(ctx.outsider.h).send({ resourceUrl: "https://docs.example.com/x" });
    expect(link.status).toBe(403); // different class
  });

  it("rejects an empty submission, disguised files and too many files", async () => {
    const empty = await submit(ctx.child.h, {});
    expect(empty.status).toBe(400);
    expect(empty.body.message).toMatch(/text, a link, or a file/);
    expect((await submit(ctx.child.h, {}, [{ content: "MZ nope", name: "x.pdf", type: "application/pdf" }])).status).toBe(400);
    expect((await submit(ctx.child.h, { content: "hi" }, [1, 2, 3, 4, 5, 6].map((n) => PDF(`f${n}`)))).status).toBe(400);
    expect(await Submission.countDocuments()).toBe(0); // nothing half-saved
  });

  it("keeps earlier files on resubmit unless told otherwise, deleting dropped ones from storage", async () => {
    const first = await submit(ctx.child.h, { content: "v1" }, [PDF("one"), PDF("two")]);
    const [one, two] = first.body.data.submission.files;
    const keys = (await Submission.findOne().select("+files.fileKey")).files.map((f) => f.fileKey);

    // default: everything is kept
    const again = await submit(ctx.child.h, { content: "v2" }, [PDF("three")]);
    expect(again.status).toBe(200);
    expect(again.body.data.submission.files.map((f) => f.fileName)).toEqual(["one.pdf", "two.pdf", "three.pdf"]);

    // explicit keep list: drop "two"
    const trimmed = await submit(ctx.child.h, { content: "v3", keepFileIds: [one._id] });
    expect(trimmed.body.data.submission.files.map((f) => f.fileName)).toEqual(["one.pdf"]);
    expect(fs.existsSync(diskPath(keys[0]))).toBe(true);
    expect(fs.existsSync(diskPath(keys[1]))).toBe(false);
    expect(await Submission.countDocuments()).toBe(1);
    void two;
  });

  it("locks graded work and honours the deadline", async () => {
    await submit(ctx.child.h, { content: "mine" }, [PDF()]);
    await api().patch(`/api/assignments/${ctx.assignment._id}/submissions/${ctx.child.doc._id}`).set(ctx.ade.h).send({ score: 15 });
    expect((await submit(ctx.child.h, { content: "change" }, [PDF("new")])).status).toBe(400);

    await Assignment.updateOne({ _id: ctx.assignment._id }, { dueDate: new Date(Date.now() - DAY), allowLateSubmission: false });
    const late = await submit(ctx.classmate.h, { content: "late" }, [PDF()]);
    expect(late.status).toBe(400);
    expect(late.body.message).toMatch(/deadline has passed/);
  });

  it("serves submitted files only to the student, their parents and the assignment's staff", async () => {
    const sub = (await submit(ctx.child.h, { content: "mine" }, [PDF("homework")])).body.data.submission;
    const url = `/api/assignments/${ctx.assignment._id}/submissions/${ctx.child.doc._id}/files/${sub.files[0]._id}`;
    for (const who of [ctx.child, ctx.parent, ctx.ade, ctx.admin]) {
      const res = await read(api().get(url).set(who.h));
      expect(res.status).toBe(200);
      expect(res.body.toString()).toBe("%PDF-1.4 homework");
    }
    for (const who of [ctx.classmate, ctx.stranger, ctx.bisi, ctx.outsider]) expect((await api().get(url).set(who.h)).status).toBe(403);
    // the teacher's roster lists the files for review
    const roster = await api().get(`/api/assignments/${ctx.assignment._id}/submissions`).set(ctx.ade.h);
    const row = roster.body.data.roster.find((r) => r.studentCode === "STU-1");
    expect(row.submission.files).toHaveLength(1);
    expect(JSON.stringify(roster.body)).not.toMatch(/fileKey/);
  });
});

