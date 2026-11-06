import { describe, it, expect, beforeEach } from "vitest";
import Student from "../models/Student.js";
import { isXlsx, parseXlsx } from "../utils/xlsx.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";
import { makeXlsx, zip } from "./helpers/xlsx.js";

describe("reading an Excel workbook", () => {
  it("reads text, numbers and inline strings into rows, skipping blank rows", () => {
    const rows = parseXlsx(makeXlsx([["First name", "Last name", "Age"], ["Ada", "Eze", 12], [null, null, null], [{ inline: "Bola" }, "O'Brien & Sons", 9]]));
    expect(rows).toEqual([["First name", "Last name", "Age"], ["Ada", "Eze", "12"], ["Bola", "O'Brien & Sons", "9"]]);
  });

  it("puts cells in the right columns when Excel leaves empty ones out", () => {
    expect(parseXlsx(makeXlsx([["a", null, null, "d"], [null, "b"]]))).toEqual([["a", "", "", "d"], ["", "b"]]);
  });

  it("reads only the first sheet, wherever the file keeps it", () => {
    const rows = parseXlsx(makeXlsx([["x"], ["y"]], { sheetFile: "worksheets/data1.xml" }));
    expect(rows).toEqual([["x"], ["y"]]);
  });

  it("copes with uncompressed (stored) zip entries", () => {
    expect(parseXlsx(makeXlsx([["a", "b"], ["1", "2"]], { store: true }))).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("keeps big numbers whole (phone numbers) and Excel date numbers as they are", () => {
    const rows = parseXlsx(makeXlsx([["Phone", "DOB"], [8035550101, 41411], [2348035550101, 45000]]));
    expect(rows[1]).toEqual(["8035550101", "41411"]);
    expect(rows[2][0]).toBe("2348035550101");
  });

  it("decodes XML entities and rich-text runs", () => {
    const sheet = '<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><r><t>Hel</t></r><r><t>lo &amp; &#233;&#x41;</t></r></is></c><c r="B1" t="str"><v>a &lt; b</v></c><c r="C1" t="b"><v>1</v></c></row></sheetData></worksheet>';
    const buf = zip([["xl/workbook.xml", '<workbook><sheets><sheet name="s" r:id="rId1"/></sheets></workbook>'], ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'], ["xl/worksheets/sheet1.xml", sheet]]);
    expect(parseXlsx(buf)).toEqual([["Hello & éA", "a < b", "TRUE"]]);
  });

  it("recognises a workbook by its first bytes", () => {
    expect(isXlsx(makeXlsx([["a"]]))).toBe(true);
    expect(isXlsx(Buffer.from("First name,Last name\nAda,Eze"))).toBe(false);
    expect(isXlsx(Buffer.alloc(2))).toBe(false);
  });

  it("refuses files that aren't workbooks, with a plain message", () => {
    const expectBad = (buf) => { try { parseXlsx(buf); throw new Error("should have thrown"); } catch (e) { expect(e.statusCode).toBe(400); expect(e.message).toMatch(/isn't a valid Excel workbook/); } };
    expectBad(Buffer.from("PK\x03\x04 not really a zip at all, just text pretending to be one"));
    expectBad(makeXlsx([["a"]]).subarray(0, 60)); // cut short
    expectBad(zip([["hello.txt", "hi"]])); // a zip, but not a workbook
  });

  it("won't be flattened by a zip bomb or an absurd sheet", () => {
    const bomb = zip([["xl/workbook.xml", '<workbook><sheets><sheet r:id="rId1"/></sheets></workbook>'], ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'], ["xl/worksheets/sheet1.xml", "<worksheet>" + "A".repeat(30 * 1024 * 1024) + "</worksheet>"]]);
    expect(bomb.length).toBeLessThan(200_000); // a small file that would unpack to 30 MB
    expect(() => parseXlsx(bomb)).toThrow(/isn't a valid Excel workbook/);
    const manyRows = makeXlsx(Array.from({ length: 5100 }, (_, i) => [`r${i}`]));
    expect(() => parseXlsx(manyRows)).toThrow(/more than 5000 rows/);
  });

  it("never touches anything outside the workbook (no XML parser to trick)", () => {
    const sheet = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&xxe;</t></is></c></row></sheetData></worksheet>';
    const buf = zip([["xl/workbook.xml", '<workbook><sheets><sheet r:id="rId1"/></sheets></workbook>'], ["xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'], ["xl/worksheets/sheet1.xml", sheet]]);
    const rows = parseXlsx(buf);
    expect(rows).toEqual([["&xxe;"]]); // the entity is left as plain text, never expanded into a file
    expect(JSON.stringify(rows)).not.toContain("root:");
  });
});

describe("importing from an Excel file", () => {
  let officer;
  const HEAD = ["First name", "Last name", "Date of birth", "Gender", "Year group", "Guardian 1 first name", "Guardian 1 last name", "Guardian 1 email", "Guardian 1 phone"];
  const send = (step, file, name = "kids.xlsx", type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") => api().post(`/api/import/students/${step}`).set(officer.h).attach("file", file, { filename: name, contentType: type });
  beforeEach(async () => { const user = await createUser(ROLES.ADMISSIONS_OFFICER); officer = { user, h: bearer((await loginAs(user)).token) }; });

  it("takes a workbook straight from Excel: real dates, numeric phone numbers, and all", async () => {
    // Excel keeps dates as numbers (41411 = 17 May 2013) and drops the leading 0 from phone numbers.
    const file = makeXlsx([HEAD, ["Ada", "Eze", 41411, "Female", "Year 7", "Ngozi", "Eze", "ngozi@example.com", 8035550101], ["Bola", "Eze", "03/02/2011", "Male", "Year 9", "Ngozi", "Eze", "ngozi@example.com", null]]);
    const preview = await send("preview", file);
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    expect(preview.body.data).toMatchObject({ total: 2, ready: 2, withErrors: 0 });
    const commit = await send("commit", file);
    expect(commit.body.data.created.map((c) => c.name)).toEqual(["Ada Eze", "Bola Eze"]);
    const ada = await Student.findOne({ studentId: commit.body.data.created[0].id });
    expect(ada.dateOfBirth.toISOString().slice(0, 10)).toBe("2013-05-17");
  });

  it("explains problems in an Excel file the same way as in a CSV", async () => {
    const res = await send("preview", makeXlsx([HEAD, ["Ada", "Eze", 41411, "Robot", "Year 7", "Ngozi", "Eze", "not-an-email", null]]));
    expect(res.body.data.rows[0].errors.join(" ")).toMatch(/should be Male or Female/);
    expect(res.body.data.rows[0].errors.join(" ")).toMatch(/isn't valid/);
  });

  it("says plainly when the workbook is damaged, and still accepts CSV files", async () => {
    const broken = await send("preview", Buffer.from("PK\x03\x04garbage"));
    expect(broken.status).toBe(400);
    expect(broken.body.message).toMatch(/isn't a valid Excel workbook/);
    const csv = await send("preview", Buffer.from([HEAD.join(","), "Ada,Eze,17/05/2013,Female,Year 7,Ngozi,Eze,n@example.com,"].join("\n")), "kids.csv", "text/csv");
    expect(csv.body.data.ready).toBe(1);
    expect((await send("preview", Buffer.from("x"), "evil.exe", "application/x-msdownload")).status).toBe(400);
  });
});
