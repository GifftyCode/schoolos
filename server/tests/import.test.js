import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import User from "../models/User.js";
import Class from "../models/Class.js";
import { parseCsv, toCsv } from "../utils/csv.js";
import { parseDate, TEMPLATES } from "../services/importer.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let admin, officer, hr, teacher;
const as = async (role) => { const user = await createUser(role); return { user, h: bearer((await loginAs(user)).token) }; };
const HEAD = "First name,Last name,Date of birth,Gender,Year group,Class,Day or boarding,Guardian 1 first name,Guardian 1 last name,Guardian 1 email,Guardian 1 phone,Guardian 2 first name,Guardian 2 last name,Guardian 2 email";
const csv = (...lines) => Buffer.from([HEAD, ...lines].join("\n"));
const send = (u, kind, step, file, fields = {}) => {
  let r = api().post(`/api/import/${kind}/${step}`).set(u.h);
  for (const [k, v] of Object.entries(fields)) r = r.field(k, String(v));
  return r.attach("file", file, { filename: "import.csv", contentType: "text/csv" });
};

beforeEach(async () => {
  admin = await as(ROLES.ADMIN); officer = await as(ROLES.ADMISSIONS_OFFICER); hr = await as(ROLES.HR_MANAGER); teacher = await as(ROLES.TEACHER);
});

describe("reading spreadsheet files", () => {
  it("handles quotes, commas and line breaks inside cells, CRLF and the Excel BOM", () => {
    const text = `${String.fromCharCode(0xfeff)}a,b,c\r\n"Smith, John","He said ""hi""","line1\nline2"\r\n\r\n x , y ,z\r\n`;
    expect(parseCsv(text)).toEqual([["a", "b", "c"], ["Smith, John", 'He said "hi"', "line1\nline2"], ["x", "y", "z"]]);
  });
  it("copes with semicolon and tab separated files", () => {
    expect(parseCsv("a;b;c\n1;2;3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("writes files that can't run as formulas and round-trip", () => {
    const out = toCsv([["name", "note"], ["=HYPERLINK(1)", 'a "b", c']]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out).toContain("'=HYPERLINK(1)");
    expect(parseCsv(out)[1]).toEqual(["'=HYPERLINK(1)", 'a "b", c']);
  });
  it("reads dates day first, in the ways schools write them", () => {
    const iso = (d) => d?.toISOString().slice(0, 10);
    expect(iso(parseDate("17/05/2013"))).toBe("2013-05-17");
    expect(iso(parseDate("5-1-2012"))).toBe("2012-01-05");
    expect(iso(parseDate("17.05.2013"))).toBe("2013-05-17");
    expect(iso(parseDate("2013-05-17"))).toBe("2013-05-17");
    expect(iso(parseDate("17 May 2013"))).toBe("2013-05-17");
    expect(iso(parseDate("41411"))).toBe("2013-05-17"); // Excel's own date number
    for (const bad of ["31/02/2013", "13/13/2013", "yesterday", "", "2013"]) expect(parseDate(bad)).toBeNull();
  });
});

describe("the templates", () => {
  it("download as spreadsheets that the importer itself accepts", async () => {
    for (const [kind, user] of [["students", officer], ["staff", hr]]) {
      const res = await api().get(`/api/import/${kind}/template.csv`).set(user.h);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.text).toContain(TEMPLATES[kind].header[0]);
      const check = await send(user, kind, "preview", Buffer.from(res.text));
      expect(check.status, JSON.stringify(check.body)).toBe(200);
      expect(check.body.data.withErrors).toBe(0);
    }
  });
});

describe("who may import", () => {
  it("lets the people who can add one at a time add many, and no one else", async () => {
    const f = csv("Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,n@example.com,,,,");
    expect((await send(officer, "students", "preview", f)).status).toBe(200);
    expect((await send(admin, "students", "preview", f)).status).toBe(200);
    for (const u of [hr, teacher]) expect((await send(u, "students", "preview", f)).status).toBe(403);
    expect((await send(officer, "staff", "preview", f)).status).toBe(403);
    expect((await send(hr, "staff", "preview", Buffer.from("x"))).status).toBe(400); // allowed in, but not a real file
    expect((await send(admin, "pets", "preview", f)).status).toBe(404);
    expect((await api().post("/api/import/students/preview")).status).toBe(401);
  });
  it("accepts only spreadsheet files", async () => {
    const bad = await api().post("/api/import/students/preview").set(admin.h).attach("file", Buffer.from("MZ"), { filename: "virus.exe", contentType: "application/x-msdownload" });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/\.csv/);
    expect((await api().post("/api/import/students/preview").set(admin.h)).status).toBe(400);
  });
});

describe("checking a student file before anything is saved", () => {
  it("explains every problem in plain words, row by row", async () => {
    await createUser(ROLES.TEACHER, { email: "staff@example.com" });
    const res = await send(officer, "students", "preview", csv(
      "Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,ngozi@example.com,0803 555 0101,,,",       // fine
      ",Bello,17/05/2013,Female,Year 7,,Day,Tunde,Bello,tunde@example.com,,,,",                       // no first name
      "Bola,Bello,31/02/2013,Female,Year 7,,Day,Tunde,Bello,tunde@example.com,,,,",                   // impossible date
      "Chi,Obi,17/05/2013,Robot,Year 7,,Day,Ike,Obi,ike@example.com,,,,",                            // gender
      "Dayo,Obi,17/05/2013,Male,Year 7,,Day,Ike,Obi,not-an-email,,,,",                                // guardian email
      "Emeka,Obi,17/05/2013,Male,Year 7,,Day,Staff,Member,staff@example.com,,,,",                     // email belongs to staff
      "Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,ngozi@example.com,,,,",                        // duplicate in file
      "Fola,Obi,17/05/1950,Male,Year 7,,Day,Ike,Obi,ike@example.com,,,,",                             // age
      "Gina,Obi,17/05/2013,Female,Year 7,Ghost class,Weekender,Ike,Obi,ike@example.com,12,,,"))        // warnings only
    ;
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect([d.total, d.ready, d.withErrors, d.withWarnings]).toEqual([9, 2, 7, 1]);
    const by = (n) => d.rows.find((r) => r.line === n);
    expect(by(2).status).toBe("ok");
    expect(by(3).errors[0]).toMatch(/First name is missing/);
    expect(by(4).errors[0]).toMatch(/isn't a real date/);
    expect(by(5).errors[0]).toMatch(/should be Male or Female/);
    expect(by(6).errors[0]).toMatch(/isn't valid/);
    expect(by(7).errors).toEqual([expect.stringMatching(/already belongs to a teacher/)]);
    expect(by(8).errors[0]).toMatch(/Same child as line 2/);
    expect(by(9).errors[0]).toMatch(/gives an age of/);
    expect(by(10).status).toBe("warning");
    expect(by(10).warnings.join(" ")).toMatch(/no class called "Ghost class"/);
    expect(by(10).warnings.join(" ")).toMatch(/isn't Day or Boarding/);
    expect(by(10).warnings.join(" ")).toMatch(/phone "12"/);
    expect(await Student.countDocuments()).toBe(0); // nothing saved
    expect(d.rows.every((r) => r.data === undefined)).toBe(true); // parsed values stay on the server
  });

  it("tells you when the file doesn't look right", async () => {
    const noCols = await send(officer, "students", "preview", Buffer.from("Name,Age\nAda,12"));
    expect(noCols.status).toBe(400);
    expect(noCols.body.message).toMatch(/missing these columns: .*First name.*Date of birth/);
    expect((await send(officer, "students", "preview", Buffer.from(HEAD))).body.message).toMatch(/no data rows/);
    const many = Buffer.from([HEAD, ...Array(501).fill("A,B,17/05/2013,Male,,,,G,H,g@example.com,,,,")].join("\n"));
    expect((await send(officer, "students", "preview", many)).body.message).toMatch(/at most 500/);
  });

  it("understands a school's own column names", async () => {
    const f = Buffer.from("Surname,Forename,DOB,Sex,Class,Parent First Name,Parent Last Name,Parent Email\nEze,Ada,17/05/2013,F,Year 7 Gold,Ngozi,Eze,n@example.com");
    await Class.create({ name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: new (await import("mongoose")).default.Types.ObjectId(), academicYearLabel: "2026/2027" });
    const res = await send(officer, "students", "preview", f);
    expect(res.body.data.rows[0]).toMatchObject({ name: "Ada Eze", status: "ok" });
  });

  it("spots children who are already enrolled", async () => {
    await send(admin, "students", "commit", csv("Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,n@example.com,,,,"));
    const again = await send(admin, "students", "preview", csv("ADA,eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,n@example.com,,,,"));
    expect(again.body.data.rows[0].errors[0]).toMatch(/Already enrolled/);
  });
});

describe("importing students", () => {
  it("enrols the good rows, skips the bad ones, and reports both", async () => {
    const klass = await Class.create({ name: "Year 7 Gold", yearGroup: "Year 7", academicYearId: new (await import("mongoose")).default.Types.ObjectId(), academicYearLabel: "2026/2027" });
    const res = await send(officer, "students", "commit", csv(
      "Ada,Eze,17/05/2013,Female,,Year 7 Gold,Boarding,Ngozi,Eze,ngozi@example.com,0803 555 0101,Chidi,Eze,chidi@example.com",
      "Bola,Eze,03/02/2011,Male,Year 9,,Day,Ngozi,Eze,ngozi@example.com,,,,", // same mum: linked, not duplicated
      ",Nameless,17/05/2013,Male,Year 7,,Day,X,Y,x@example.com,,,,"));
    expect(res.status).toBe(201);
    expect(res.headers["cache-control"]).toBe("no-store");
    const d = res.body.data;
    expect(d.created.map((c) => c.name)).toEqual(["Ada Eze", "Bola Eze"]);
    expect(d.skipped).toEqual([{ line: 4, name: "Nameless", reasons: [expect.stringMatching(/First name is missing/)] }]);
    expect(d.failed).toEqual([]);

    expect(await Student.countDocuments()).toBe(2);
    expect(await User.countDocuments({ role: ROLES.PARENT })).toBe(2); // Ngozi once, Chidi once
    const ada = await Student.findOne({ studentId: d.created[0].id }).populate("user");
    expect(ada).toMatchObject({ yearGroup: "Year 7", boardingStatus: "boarding", gender: "female" });
    expect(String(ada.class)).toBe(String(klass._id)); // class gives the year group when it's left blank
    expect(ada.guardians).toHaveLength(2);
    expect(ada.guardians.find((g) => g.isPrimary)).toBeTruthy();
    expect(ada.dateOfBirth.toISOString().slice(0, 10)).toBe("2013-05-17");
    const mum = await User.findOne({ email: "ngozi@example.com" });
    expect((await Student.find({ "guardians.parent": mum._id })).length).toBe(2);

    // Logins to hand out: each child, and each NEW guardian (Ngozi appears once)
    expect(d.credentials.filter((c) => c.role === "student")).toHaveLength(2);
    expect(d.credentials.filter((c) => c.role === "parent").map((c) => c.email).sort()).toEqual(["chidi@example.com", "ngozi@example.com"]);
    expect(d.credentials.every((c) => c.email && (c.tempPassword || c.invited))).toBe(true);
  });

  it("imports the same file twice without making duplicates", async () => {
    const f = csv("Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,ngozi@example.com,,,,");
    expect((await send(officer, "students", "commit", f)).body.data.created).toHaveLength(1);
    const second = await send(officer, "students", "commit", f);
    expect(second.status).toBe(200);
    expect(second.body.data.created).toHaveLength(0);
    expect(second.body.data.skipped[0].reasons[0]).toMatch(/Already enrolled/);
    expect(await Student.countDocuments()).toBe(1);
  });

  it("gives every student a real, unique id and email", async () => {
    await send(officer, "students", "commit", csv(...Array.from({ length: 12 }, (_, i) => `Kid${i},Test,17/05/2013,Male,Year 7,,Day,Pat,Test,p${i}@example.com,,,,`)));
    const ids = (await Student.find()).map((s) => s.studentId);
    expect(new Set(ids).size).toBe(12);
    expect(ids.every((id) => /^STU-\d{4}$/.test(id))).toBe(true);
  });

  it("is recorded in the audit trail", async () => {
    await send(officer, "students", "commit", csv("Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,ngozi@example.com,,,,"));
    const { auditIdle } = await import("../services/audit.js");
    await auditIdle();
    const AuditLog = (await import("../models/AuditLog.js")).default;
    expect(await AuditLog.countDocuments({ action: "POST /api/import/students/commit", outcome: "ok" })).toBe(1);
  });
});

describe("big files are imported in batches", () => {
  it("does a few rows at a time, tells you where to carry on, and never double-adds", async () => {
    const rows = Array.from({ length: 5 }, (_, i) => `Kid${i},Test,17/05/2013,Male,Year 7,,Day,Pat,Test,p${i}@example.com,,,,`);
    rows.splice(2, 0, ",Nameless,17/05/2013,Male,Year 7,,Day,X,Y,x@example.com,,,,"); // a bad row in the middle
    const file = csv(...rows);
    const seen = [];
    let offset = 0, guard = 0, last;
    while (offset !== null && guard++ < 10) {
      const res = await send(officer, "students", "commit", file, { offset, limit: 2 });
      expect(res.status).toBeLessThan(300);
      last = res.body.data;
      seen.push(...last.created.map((c) => c.name), ...last.skipped.map((s) => `skipped:${s.name}`));
      expect(last.total).toBe(6);
      offset = last.nextOffset;
    }
    expect(guard).toBe(3); // 6 rows, 2 at a time
    expect([...seen].sort()).toEqual(["Kid0 Test", "Kid1 Test", "Kid2 Test", "Kid3 Test", "Kid4 Test", "skipped:Nameless"]);
    expect(await Student.countDocuments()).toBe(5);
    expect(await User.countDocuments({ role: ROLES.PARENT })).toBe(5);
    expect(last.nextOffset).toBeNull();
  });
  it("refuses silly batch sizes by clamping them", async () => {
    const res = await send(officer, "students", "commit", csv("Ada,Eze,17/05/2013,Female,Year 7,,Day,Ngozi,Eze,n@example.com,,,,"), { offset: -5, limit: 100000 });
    expect(res.body.data.created).toHaveLength(1);
    expect(res.body.data.nextOffset).toBeNull();
  });
});

describe("importing staff", () => {
  const STAFF = "First name,Last name,Email,Phone,Role,Department,Job title,Employment type";
  const file = (...lines) => Buffer.from([STAFF, ...lines].join("\n"));

  it("checks roles, emails and duplicates", async () => {
    await createUser(ROLES.TEACHER, { email: "taken@example.com" });
    const res = await send(hr, "staff", "preview", file(
      "Tola,Adeyemi,tola@example.com,0803 555 0110,Teacher,Sciences,Chemistry,Full time",
      "Bisi,Ade,taken@example.com,,teacher,,,",
      "Kunle,Ade,kunle@example.com,,principal-ish,,,",
      "Ola,Boss,ola@example.com,,admin,,,",
      "Tola,Again,tola@example.com,,accountant,,,",
      "Zed,Zed,zed@example.com,,librarian,,,sometimes"));
    const d = res.body.data;
    expect([d.ready, d.withErrors, d.withWarnings]).toEqual([2, 4, 1]);
    const by = (n) => d.rows.find((r) => r.line === n);
    expect(by(2).status).toBe("ok");
    expect(by(3).errors[0]).toMatch(/already has an account/);
    expect(by(4).errors[0]).toMatch(/isn't one of/);
    expect(by(5).errors[0]).toMatch(/administrators are added one by one/);
    expect(by(6).errors[0]).toMatch(/appears twice/);
    expect(by(7).status).toBe("warning");
  });

  it("creates staff accounts and profiles", async () => {
    const res = await send(hr, "staff", "commit", file("Tola,Adeyemi,tola@example.com,0803 555 0110,teacher,Sciences,Chemistry teacher,part time", "Kemi,Ola,kemi@example.com,,hr manager,,,"));
    expect(res.body.data.created).toHaveLength(2);
    const tola = await User.findOne({ email: "tola@example.com" });
    expect(tola.role).toBe(ROLES.TEACHER);
    expect(await Staff.findOne({ user: tola._id })).toMatchObject({ department: "Sciences", jobTitle: "Chemistry teacher", employmentType: "part_time" });
    expect((await User.findOne({ email: "kemi@example.com" })).role).toBe(ROLES.HR_MANAGER);
    expect(res.body.data.credentials.every((c) => c.tempPassword || c.invited)).toBe(true);
    expect((await Staff.find()).map((s) => s.staffId).every((id) => /^STF-\d{4}$/.test(id))).toBe(true);
  });
});
