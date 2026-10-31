import PDFDocument from "pdfkit";
import path from "path";
import { fileURLToPath } from "url";
import { ordinal } from "../utils/reportCardMath.js";

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "fonts");
const C = { navy: "#0f1a2b", gold: "#b8965a", text: "#23262b", muted: "#647289", tint: "#f6f1e6", line: "#e4dfd3", danger: "#b42318" };

const M = 48; // page margin
const PAGE_W = 595.28;
const CONTENT_W = PAGE_W - M * 2;
const BOTTOM = 842 - 64; // leave room for the footer

function newDoc(title) {
  const doc = new PDFDocument({ size: "A4", margins: { top: M, left: M, right: M, bottom: 0 }, bufferPages: true, info: { Title: title, Producer: "School Platform" } });
  doc.registerFont("Body", path.join(FONT_DIR, "Inter_400Regular.ttf"));
  doc.registerFont("Strong", path.join(FONT_DIR, "Inter_600SemiBold.ttf"));
  doc.registerFont("Display", path.join(FONT_DIR, "Fraunces_600SemiBold.ttf"));
  return doc;
}

const toBuffer = (doc) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });

const pct = (n) => (n === null || n === undefined ? "—" : `${n}%`);
const gradeLabel = (g) => (g ? g.grade : "—");

function letterhead(doc, school, title, subtitle) {
  doc.rect(0, 0, PAGE_W, 92).fill(C.navy);
  doc.rect(0, 92, PAGE_W, 3).fill(C.gold);
  doc.fillColor("#fdfcfa").font("Display").fontSize(20).text(school.name, M, 26, { width: CONTENT_W, lineBreak: false, ellipsis: true });
  const contact = [school.address, school.phone, school.email].filter(Boolean).join("  ·  ");
  if (contact) doc.fillColor("#b9c3d6").font("Body").fontSize(8.5).text(contact, M, 54, { width: CONTENT_W, lineBreak: false, ellipsis: true });
  doc.fillColor(C.gold).font("Strong").fontSize(9).text(title.toUpperCase(), M, 70, { characterSpacing: 1.6, lineBreak: false });
  doc.y = 116;
  if (subtitle) {
    doc.fillColor(C.muted).font("Body").fontSize(10).text(subtitle, M, 108, { width: CONTENT_W });
    doc.y = 130;
  }
}

function section(doc, label) {
  ensureSpace(doc, 40);
  doc.moveDown(0.6);
  doc.fillColor(C.gold).font("Strong").fontSize(8.5).text(label.toUpperCase(), M, doc.y, { characterSpacing: 1.4 });
  doc.moveTo(M, doc.y + 3).lineTo(M + CONTENT_W, doc.y + 3).lineWidth(0.6).strokeColor(C.line).stroke();
  doc.y += 10;
}

function ensureSpace(doc, needed) {
  if (doc.y + needed > BOTTOM) doc.addPage();
}

/** A label/value grid, `perRow` pairs wide. */
function facts(doc, pairs, perRow = 3) {
  const colW = CONTENT_W / perRow;
  const top = doc.y;
  let rowTop = top;
  pairs.forEach(([label, value], i) => {
    const col = i % perRow;
    if (col === 0 && i > 0) rowTop += 34;
    const x = M + col * colW;
    doc.fillColor(C.muted).font("Body").fontSize(8).text(label, x, rowTop, { width: colW - 10, lineBreak: false });
    doc.fillColor(C.text).font("Strong").fontSize(11).text(String(value ?? "—"), x, rowTop + 11, { width: colW - 10, lineBreak: false, ellipsis: true });
  });
  doc.y = rowTop + 36;
}

/**
 * Draws a table that flows across pages, repeating its header row.
 * columns: [{ label, width (fraction of content), align, value(row) }]
 */
function table(doc, columns, rows, { rowPad = 7 } = {}) {
  const widths = columns.map((c) => c.width * CONTENT_W);
  const x0 = (i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0);

  const header = () => {
    const y = doc.y;
    doc.rect(M, y, CONTENT_W, 22).fill(C.navy);
    doc.fillColor("#fdfcfa").font("Strong").fontSize(8.5);
    columns.forEach((c, i) => doc.text(c.label, x0(i) + 8, y + 7, { width: widths[i] - 16, align: c.align ?? "left", lineBreak: false }));
    doc.y = y + 22;
  };

  header();
  rows.forEach((row, r) => {
    doc.font("Body").fontSize(9.5);
    const cells = columns.map((c) => String(c.value(row) ?? ""));
    const heights = cells.map((t, i) => doc.heightOfString(t, { width: widths[i] - 16, align: columns[i].align ?? "left" }));
    const h = Math.max(...heights, 12) + rowPad * 2;
    if (doc.y + h > BOTTOM) {
      doc.addPage();
      doc.y = M;
      header();
    }
    const y = doc.y;
    if (r % 2 === 1) doc.rect(M, y, CONTENT_W, h).fill(C.tint);
    cells.forEach((t, i) => {
      doc.fillColor(C.text).font(i === 0 || columns[i].strong ? "Strong" : "Body").fontSize(i === 0 ? 10 : 9.5);
      doc.text(t, x0(i) + 8, y + rowPad, { width: widths[i] - 16, align: columns[i].align ?? "left" });
    });
    doc.moveTo(M, y + h).lineTo(M + CONTENT_W, y + h).lineWidth(0.4).strokeColor(C.line).stroke();
    doc.y = y + h;
  });
}

function draftWatermark(doc) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc.save();
    doc.rotate(-35, { origin: [PAGE_W / 2, 421] });
    doc.fillColor(C.danger).opacity(0.07).font("Strong").fontSize(120).text("DRAFT", 0, 340, { width: PAGE_W, align: "center", lineBreak: false });
    doc.restore();
    doc.opacity(1);
  }
}

function footers(doc, school, note) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc.moveTo(M, 842 - 48).lineTo(M + CONTENT_W, 842 - 48).lineWidth(0.5).strokeColor(C.line).stroke();
    doc.fillColor(C.muted).font("Body").fontSize(7.5);
    doc.text(`${school.name}  ·  ${note}`, M, 842 - 40, { width: CONTENT_W - 80, lineBreak: false, ellipsis: true });
    doc.text(`Page ${i + 1} of ${range.count}`, M + CONTENT_W - 80, 842 - 40, { width: 80, align: "right", lineBreak: false });
  }
}

function gradingKey(doc, bands) {
  if (!bands?.length) return;
  // Keep the heading with its content: start a new page rather than strand the heading.
  ensureSpace(doc, 40 + Math.ceil(bands.length / 5) * 26);
  section(doc, "Grading key");
  const sorted = [...bands].sort((a, b) => b.minScore - a.minScore);
  const y = doc.y;
  const colW = CONTENT_W / Math.min(sorted.length, 5);
  sorted.forEach((b, i) => {
    const x = M + (i % 5) * colW;
    const yy = y + Math.floor(i / 5) * 26;
    doc.fillColor(C.text).font("Strong").fontSize(9).text(b.grade, x, yy, { width: colW - 8, lineBreak: false });
    doc.fillColor(C.muted).font("Body").fontSize(7.5).text(`${b.minScore}–${b.maxScore}%  ${b.remark ?? ""}`, x, yy + 11, { width: colW - 8, lineBreak: false, ellipsis: true });
  });
  doc.y = y + Math.ceil(sorted.length / 5) * 26 + 4;
}

function signatures(doc, labels) {
  ensureSpace(doc, 70);
  doc.y += 28;
  const y = doc.y;
  const w = CONTENT_W / labels.length;
  labels.forEach((l, i) => {
    const x = M + i * w;
    doc.moveTo(x, y).lineTo(x + w - 24, y).lineWidth(0.6).strokeColor(C.muted).stroke();
    doc.fillColor(C.muted).font("Body").fontSize(8).text(l, x, y + 4, { width: w - 24, lineBreak: false });
  });
  doc.y = y + 20;
}

/** @returns {Promise<Buffer>} */
export function renderReportCard({ school, student, yearLabel, termLabel, card, comments, conduct, published, bands, generatedAt = new Date() }) {
  const doc = newDoc(`Report card — ${student.name} — ${termLabel} ${yearLabel}`);
  letterhead(doc, school, "Student report card", `${termLabel}  ·  ${yearLabel} academic year`);

  facts(doc, [
    ["Student", student.name],
    ["Student ID", student.studentId],
    ["Class", student.className || student.yearGroup],
    ["Overall average", pct(card.overallAverage)],
    ["Overall grade", gradeLabel(card.overallGrade)],
    ["Position in class", card.position ? `${ordinal(card.position)} of ${card.rankedStudents}` : "—"],
  ]);

  section(doc, "Academic performance");
  if (card.subjects.length === 0) {
    doc.fillColor(C.muted).font("Body").fontSize(10).text("No approved results are available for this term yet.", M, doc.y, { width: CONTENT_W });
  } else {
    table(doc, [
      { label: "Subject", width: 0.24, value: (s) => s.name },
      {
        label: "Assessments", width: 0.41,
        // Non-breaking spaces keep "CA 1 10/20" in one piece when the line wraps.
        value: (s) => s.assessments.filter((a) => a.score !== null).map((a) => `${a.name} ${a.score}/${a.maxScore}`.replace(/ /g, "\u00A0")).join("   ") || "—",
      },
      { label: "Average", width: 0.11, align: "right", value: (s) => pct(s.average), strong: true },
      { label: "Grade", width: 0.1, align: "center", value: (s) => gradeLabel(s.grade), strong: true },
      { label: "Remark", width: 0.14, value: (s) => s.grade?.remark ?? "" },
    ], card.subjects, { rowPad: card.subjects.length > 8 ? 5 : 7 });
  }

  section(doc, "Attendance");
  const a = card.attendance;
  facts(doc, [
    ["Days recorded", a.total],
    ["Present", a.present],
    ["Late", a.late],
    ["Absent", a.absent],
    ["Excused", a.excused],
    ["Attendance rate", pct(a.rate)],
  ], 6);

  const hasNotes = conduct || comments.classTeacher || comments.principal;
  if (hasNotes) {
    section(doc, "Comments");
    for (const [label, text] of [["Conduct", conduct], ["Class teacher", comments.classTeacher], ["Principal", comments.principal]]) {
      if (!text) continue;
      ensureSpace(doc, 40);
      doc.fillColor(C.muted).font("Body").fontSize(8).text(label, M, doc.y);
      doc.fillColor(C.text).font("Body").fontSize(10).text(text, M, doc.y + 1, { width: CONTENT_W });
      doc.moveDown(0.5);
    }
  }

  gradingKey(doc, bands);
  signatures(doc, ["Class teacher", "Principal", "Parent / guardian"]);

  if (!published) draftWatermark(doc);
  footers(doc, school, `Generated ${generatedAt.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}${published ? "" : "  ·  Not yet published"}`);
  return toBuffer(doc);
}

/** @returns {Promise<Buffer>} */
export function renderTranscript({ school, student, terms, bands, generatedAt = new Date() }) {
  const doc = newDoc(`Academic transcript — ${student.name}`);
  letterhead(doc, school, "Academic transcript", "Official record of published term results");
  facts(doc, [
    ["Student", student.name],
    ["Student ID", student.studentId],
    ["Admission date", student.admissionDate ?? "—"],
  ]);

  if (terms.length === 0) {
    doc.fillColor(C.muted).font("Body").fontSize(10).text("No published results are on record yet.", M, doc.y, { width: CONTENT_W });
  }
  for (const t of terms) {
    // Keep a term's table together on one page where it fits.
    ensureSpace(doc, 90 + Math.min(t.card.subjects.length, 25) * 21);
    section(doc, `${t.yearLabel}  ·  ${t.termLabel}`);
    doc.fillColor(C.text).font("Strong").fontSize(10).text(
      `Overall ${pct(t.card.overallAverage)}  (${gradeLabel(t.card.overallGrade)})${t.card.position ? `   ·   Position ${ordinal(t.card.position)} of ${t.card.rankedStudents}` : ""}`,
      M, doc.y, { width: CONTENT_W }
    );
    doc.y += 6;
    table(doc, [
      { label: "Subject", width: 0.5, value: (s) => s.name },
      { label: "Average", width: 0.17, align: "right", value: (s) => pct(s.average), strong: true },
      { label: "Grade", width: 0.13, align: "center", value: (s) => gradeLabel(s.grade), strong: true },
      { label: "Remark", width: 0.2, value: (s) => s.grade?.remark ?? "" },
    ], t.card.subjects, { rowPad: 5 });
  }

  gradingKey(doc, bands);
  signatures(doc, ["Registrar", "Principal"]);
  footers(doc, school, `Issued ${generatedAt.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}`);
  return toBuffer(doc);
}
