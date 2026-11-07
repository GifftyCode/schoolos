import PDFDocument from "pdfkit";
import path from "path";
import { fileURLToPath } from "url";
import { ordinal as ordinalEn } from "../utils/reportCardMath.js";
import { tt, render, localeFor } from "../utils/messages.js";
import { REGION } from "../config/region.js";
import { env } from "../config/env.js";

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

// The language of the document being drawn. Drawing is synchronous, so setting this at the start of each render is safe.
let LANG = "en";
const L = (text, vars) => render(tt(text, vars), LANG);
const ordinal = (n) => (LANG === "fr" ? (n === 1 ? "1er" : `${n}e`) : ordinalEn(n));
const dateOf = (d, opts) => new Date(d).toLocaleDateString(localeFor(LANG), opts);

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
  doc.fillColor(C.gold).font("Strong").fontSize(9).text(L(title).toUpperCase(), M, 70, { characterSpacing: 1.6, lineBreak: false });
  doc.y = 116;
  if (subtitle) {
    doc.fillColor(C.muted).font("Body").fontSize(10).text(subtitle, M, 108, { width: CONTENT_W });
    doc.y = 130;
  }
}

function section(doc, label) {
  ensureSpace(doc, 40);
  doc.moveDown(0.6);
  doc.fillColor(C.gold).font("Strong").fontSize(8.5).text(L(label).toUpperCase(), M, doc.y, { characterSpacing: 1.4 });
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
    doc.fillColor(C.muted).font("Body").fontSize(8).text(L(label), x, rowTop, { width: colW - 10, lineBreak: false });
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
    columns.forEach((c, i) => doc.text(L(c.label), x0(i) + 8, y + 7, { width: widths[i] - 16, align: c.align ?? "left", lineBreak: false }));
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
    doc.fillColor(C.danger).opacity(0.07).font("Strong").fontSize(LANG === "fr" ? 100 : 120).text(L("DRAFT"), 0, 340, { width: PAGE_W, align: "center", lineBreak: false });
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
    doc.text(L("Page {n} of {total}", { n: i + 1, total: range.count }), M + CONTENT_W - 80, 842 - 40, { width: 80, align: "right", lineBreak: false });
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
    doc.fillColor(C.muted).font("Body").fontSize(8).text(L(l), x, y + 4, { width: w - 24, lineBreak: false });
  });
  doc.y = y + 20;
}

/** Signature boxes: a signed one shows the signature, the signer's name and the date; an unsigned one is a plain line to sign by hand. */
function signBoxes(doc, boxes) {
  ensureSpace(doc, 110);
  doc.y += 42; // room above the line for a signature
  const y = doc.y;
  const w = CONTENT_W / boxes.length;
  boxes.forEach((b, i) => {
    const x = M + i * w;
    if (b.image) { try { doc.image(b.image, x, y - 40, { fit: [Math.min(w - 28, 140), 38] }); } catch { /* an unreadable image just leaves the line blank */ } }
    doc.moveTo(x, y).lineTo(x + w - 24, y).lineWidth(0.6).strokeColor(C.muted).stroke();
    doc.fillColor(C.muted).font("Body").fontSize(8).text(b.name ? `${L(b.label)} · ${b.name}` : L(b.label), x, y + 4, { width: w - 24, lineBreak: false, ellipsis: true });
    if (b.at) doc.fillColor(C.muted).font("Body").fontSize(7).text(L("Signed {date}", { date: day(b.at) }), x, y + 15, { width: w - 24, lineBreak: false });
  });
  doc.y = y + 30;
}

/** @returns {Promise<Buffer>} */
export function renderReportCard({ school, student, yearLabel, termLabel, card, comments, conduct, published, bands, signed = [], verifyCode, generatedAt = new Date(), lang = "en" }) {
  LANG = lang;
  const doc = newDoc(`${L("Report card")} — ${student.name} — ${termLabel} ${yearLabel}`);
  letterhead(doc, school, "Student report card", L("{term}  ·  {year} academic year", { term: termLabel, year: yearLabel }));

  facts(doc, [
    ["Student", student.name],
    ["Student ID", student.studentId],
    ["Class", student.className || student.yearGroup],
    ["Overall average", pct(card.overallAverage)],
    ["Overall grade", gradeLabel(card.overallGrade)],
    ["Position in class", card.position ? L("{rank} of {size}", { rank: ordinal(card.position), size: card.rankedStudents }) : "—"],
  ]);

  section(doc, "Academic performance");
  if (card.subjects.length === 0) {
    doc.fillColor(C.muted).font("Body").fontSize(10).text(L("No approved results are available for this term yet."), M, doc.y, { width: CONTENT_W });
  } else {
    table(doc, [
      { label: "Subject", width: 0.24, value: (s) => s.name },
      {
        label: "Assessments", width: 0.36,
        // Non-breaking spaces keep "CA 1 10/20" in one piece when the line wraps.
        value: (s) => s.assessments.filter((a) => a.score !== null).map((a) => `${a.name} ${a.score}/${a.maxScore}`.replace(/ /g, "\u00A0")).join("   ") || "—",
      },
      { label: "Average", width: 0.11, align: "right", value: (s) => pct(s.average), strong: true },
      { label: "Grade", width: 0.15, align: "center", value: (s) => gradeLabel(s.grade), strong: true },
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
      doc.fillColor(C.muted).font("Body").fontSize(8).text(L(label), M, doc.y);
      doc.fillColor(C.text).font("Body").fontSize(10).text(text, M, doc.y + 1, { width: CONTENT_W });
      doc.moveDown(0.5);
    }
  }

  gradingKey(doc, bands);
  const by = (as) => signed.find((s) => s.as === as);
  signBoxes(doc, [
    { label: "Class teacher", name: by("classTeacher")?.name, at: by("classTeacher")?.at, image: by("classTeacher")?.image },
    { label: "Principal", name: by("principal")?.name, at: by("principal")?.at, image: by("principal")?.image },
    { label: "Parent / guardian" },
  ]);
  if (verifyCode) doc.fillColor(C.muted).font("Body").fontSize(7.5).text(L("Verification code {code}. Check this report card is genuine at {url}", { code: verifyCode, url: `${env.CLIENT_URL.replace(/\/$/, "")}/verify/${verifyCode}` }), M, doc.y + 6, { width: CONTENT_W });

  if (!published) draftWatermark(doc);
  footers(doc, school, `${L("Generated {date}", { date: dateOf(generatedAt, { day: "numeric", month: "long", year: "numeric" }) })}${published ? "" : `  ·  ${L("Not yet published")}`}`);
  return toBuffer(doc);
}

/** @returns {Promise<Buffer>} */
export function renderTranscript({ school, student, terms, bands, generatedAt = new Date(), lang = "en" }) {
  LANG = lang;
  const doc = newDoc(`${L("Academic transcript")} — ${student.name}`);
  letterhead(doc, school, "Academic transcript", L("Official record of published term results"));
  facts(doc, [
    ["Student", student.name],
    ["Student ID", student.studentId],
    ["Admission date", student.admissionDate ?? "—"],
  ]);

  if (terms.length === 0) {
    doc.fillColor(C.muted).font("Body").fontSize(10).text(L("No published results are on record yet."), M, doc.y, { width: CONTENT_W });
  }
  for (const t of terms) {
    // Keep a term's table together on one page where it fits.
    ensureSpace(doc, 90 + Math.min(t.card.subjects.length, 25) * 21);
    section(doc, `${t.yearLabel}  ·  ${t.termLabel}`);
    doc.fillColor(C.text).font("Strong").fontSize(10).text(
      `${L("Overall")} ${pct(t.card.overallAverage)}  (${gradeLabel(t.card.overallGrade)})${t.card.position ? `   ·   ${L("Position {rank} of {size}", { rank: ordinal(t.card.position), size: t.card.rankedStudents })}` : ""}`,
      M, doc.y, { width: CONTENT_W }
    );
    doc.y += 6;
    table(doc, [
      { label: "Subject", width: 0.46, value: (s) => s.name },
      { label: "Average", width: 0.17, align: "right", value: (s) => pct(s.average), strong: true },
      { label: "Grade", width: 0.17, align: "center", value: (s) => gradeLabel(s.grade), strong: true },
      { label: "Remark", width: 0.2, value: (s) => s.grade?.remark ?? "" },
    ], t.card.subjects, { rowPad: 5 });
  }

  gradingKey(doc, bands);
  signatures(doc, ["Registrar", "Principal"]);
  footers(doc, school, L("Issued {date}", { date: dateOf(generatedAt, { day: "numeric", month: "long", year: "numeric" }) }));
  return toBuffer(doc);
}

// ── Finance documents ─────────────────────────────────────────────────────────

const money = (n, currency = env.DEFAULT_CURRENCY) =>
  new Intl.NumberFormat(localeFor(LANG), { style: "currency", currency, currencyDisplay: LANG === "fr" ? "narrowSymbol" : "symbol", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n ?? 0).replace(/[\u202f\u00a0]/g, " "); // the fonts have no narrow no-break space (French thousands separator)
const day = (d) => dateOf(d, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const METHODS = { cash: "Cash", bank_transfer: "Bank transfer", card: "Card", cheque: "Cheque", other: "Other", paystack: "Paid online (Paystack)" };
const method = (m) => L(METHODS[m] ?? m);

/** A payment receipt. @returns {Promise<Buffer>} */
export function renderReceipt({ school, student, invoice, payment, balanceAfter, currency = env.DEFAULT_CURRENCY, generatedAt = new Date(), lang = "en" }) {
  LANG = lang;
  const doc = newDoc(`${L("Receipt")} ${payment.receiptNumber}`);
  letterhead(doc, school, "Payment receipt", `${L("Receipt")} ${payment.receiptNumber}`);

  facts(doc, [
    ["Date received", day(payment.paidAt)],
    ["Student", student.name],
    ["Student ID", student.studentId],
    ["Invoice", invoice.invoiceNumber],
    ["Term", `${invoice.termLabel}, ${invoice.academicYearLabel}`],
    ["Payment method", method(payment.method)],
  ]);
  if (payment.reference) facts(doc, [["Reference", payment.reference]], 1);

  // The amount, large, in a tinted panel.
  const y = doc.y + 4;
  doc.rect(M, y, CONTENT_W, 74).fill(C.tint);
  doc.fillColor(C.muted).font("Strong").fontSize(8.5).text(L("AMOUNT RECEIVED"), M + 20, y + 14, { characterSpacing: 1.4, lineBreak: false });
  doc.fillColor(C.navy).font("Display").fontSize(28).text(money(payment.amount, currency), M + 20, y + 30, { lineBreak: false });
  doc.fillColor(C.muted).font("Body").fontSize(9).text(L(balanceAfter > 0.004 ? "Balance remaining on this invoice" : "Invoice status"), M + CONTENT_W - 220, y + 18, { width: 200, align: "right", lineBreak: false });
  doc.fillColor(balanceAfter > 0.004 ? C.text : "#1a7f4b").font("Strong").fontSize(14).text(balanceAfter > 0.004 ? money(balanceAfter, currency) : L("Paid in full"), M + CONTENT_W - 220, y + 36, { width: 200, align: "right", lineBreak: false });
  doc.y = y + 92;

  section(doc, "Invoice summary");
  table(doc, [
    { label: "Item", width: 0.7, value: (i) => i.name },
    { label: "Amount", width: 0.3, align: "right", value: (i) => money(i.amount, currency) },
  ], [
    ...invoice.items,
    ...(invoice.discountAmount > 0 ? [{ name: `${L("Discount")}${invoice.discountReason ? ` (${invoice.discountReason})` : ""}`, amount: -invoice.discountAmount }] : []),
    { name: L("Invoice total"), amount: invoice.totalAmount },
  ]);

  doc.moveDown(1.2);
  if (payment.recordedByName) doc.fillColor(C.muted).font("Body").fontSize(8.5).text(L("Received by {name}", { name: payment.recordedByName }), M, doc.y, { width: CONTENT_W });
  doc.fillColor(C.muted).font("Body").fontSize(8.5).text(L("This receipt confirms the payment above. Please keep it for your records."), M, doc.y + 2, { width: CONTENT_W });
  footers(doc, school, L("Generated {date}", { date: day(generatedAt) }));
  return toBuffer(doc);
}

/** A statement of everything billed and paid for one student. @returns {Promise<Buffer>} */
export function renderStatement({ school, student, invoices, payments, currency = env.DEFAULT_CURRENCY, scope, generatedAt = new Date(), lang = "en" }) {
  LANG = lang;
  const doc = newDoc(`${L("Fee statement")} — ${student.name}`);
  letterhead(doc, school, "Fee statement", scope ? L("{year} academic year", { year: scope }) : L("All terms"));

  const billed = invoices.filter((i) => i.status !== "cancelled").reduce((s, i) => s + i.totalAmount, 0);
  const paid = invoices.reduce((s, i) => s + i.amountPaid, 0);
  const outstanding = invoices.filter((i) => i.status !== "cancelled").reduce((s, i) => s + Math.max(i.totalAmount - i.amountPaid, 0), 0);
  facts(doc, [
    ["Student", student.name],
    ["Student ID", student.studentId],
    ["Class", student.className || student.yearGroup],
    ["Total billed", money(billed, currency)],
    ["Total paid", money(paid, currency)],
    ["Outstanding", money(outstanding, currency)],
  ]);

  section(doc, "Invoices");
  if (invoices.length === 0) doc.fillColor(C.muted).font("Body").fontSize(10).text(L("No invoices."), M, doc.y, { width: CONTENT_W });
  else table(doc, [
    { label: "Invoice", width: 0.15, value: (i) => i.invoiceNumber },
    { label: "Term", width: 0.23, value: (i) => `${i.termLabel}, ${i.academicYearLabel}` },
    { label: "Due", width: 0.14, value: (i) => day(i.dueDate) },
    { label: "Total", width: 0.16, align: "right", value: (i) => money(i.totalAmount, currency) },
    { label: "Paid", width: 0.16, align: "right", value: (i) => money(i.amountPaid, currency) },
    { label: "Balance", width: 0.16, align: "right", strong: true, value: (i) => (i.status === "cancelled" ? L("Cancelled") : money(Math.max(i.totalAmount - i.amountPaid, 0), currency)) },
  ], invoices);

  section(doc, "Payments received");
  if (payments.length === 0) doc.fillColor(C.muted).font("Body").fontSize(10).text(L("No payments yet."), M, doc.y, { width: CONTENT_W });
  else table(doc, [
    { label: "Receipt", width: 0.16, value: (p) => p.receiptNumber },
    { label: "Date", width: 0.17, value: (p) => day(p.paidAt) },
    { label: "Invoice", width: 0.17, value: (p) => p.invoiceNumber },
    { label: "Method", width: 0.3, value: (p) => method(p.method) },
    { label: "Amount", width: 0.2, align: "right", strong: true, value: (p) => money(p.amount, currency) },
  ], payments);

  footers(doc, school, L("Statement as at {date}", { date: day(generatedAt) }));
  return toBuffer(doc);
}

/** A payslip for one person for one month. @returns {Promise<Buffer>} */
export function renderPayslip({ school, line, period, status, paidAt, currency = env.DEFAULT_CURRENCY, generatedAt = new Date() }) {
  const doc = newDoc(`Payslip ${period} — ${line.name}`);
  const [y, m] = period.split("-").map(Number);
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(REGION.locale, { month: "long", year: "numeric", timeZone: "UTC" });
  letterhead(doc, school, "Payslip", `${monthName}`);

  const masked = line.bank?.accountNumber ? `${line.bank.name ? `${line.bank.name}  ` : ""}•••• ${line.bank.accountNumber.slice(-4)}` : "—";
  facts(doc, [
    ["Employee", line.name],
    ["Staff ID", line.staffId],
    ["Job title", line.jobTitle || "—"],
    ["Department", line.department || "—"],
    ["Paid to", masked],
    ["Status", status === "paid" ? `Paid ${paidAt ? day(paidAt) : ""}`.trim() : "Approved, awaiting payment"],
  ]);

  const earnings = [
    { name: "Basic salary", amount: line.basic },
    { name: "Housing allowance", amount: line.housing },
    { name: "Transport allowance", amount: line.transport },
    ...(line.allowances ?? []).map((a) => ({ name: a.name, amount: a.amount })),
    ...(line.adjustments ?? []).filter((a) => a.amount > 0).map((a) => ({ name: a.label, amount: a.amount })),
  ].filter((e) => e.amount > 0);
  const deductions = [
    ...(line.unpaidLeave > 0 ? [{ name: `Unpaid leave (${line.unpaidDays} day${line.unpaidDays === 1 ? "" : "s"})`, amount: line.unpaidLeave }] : []),
    { name: "Pension (employee)", amount: line.pension },
    ...(line.nhfAmount > 0 ? [{ name: "National Housing Fund", amount: line.nhfAmount }] : []),
    { name: "PAYE income tax", amount: line.paye },
    ...(line.adjustments ?? []).filter((a) => a.amount < 0).map((a) => ({ name: a.label, amount: -a.amount })),
  ].filter((d) => d.amount > 0);

  section(doc, "Earnings");
  table(doc, [
    { label: "Item", width: 0.7, value: (r) => r.name },
    { label: "Amount", width: 0.3, align: "right", value: (r) => money(r.amount, currency) },
  ], [...earnings, { name: "Gross pay", amount: line.gross }]);

  section(doc, "Deductions");
  table(doc, [
    { label: "Item", width: 0.7, value: (r) => r.name },
    { label: "Amount", width: 0.3, align: "right", value: (r) => money(r.amount, currency) },
  ], deductions.length ? [...deductions, { name: "Total deductions", amount: line.deductions }] : [{ name: "No deductions", amount: 0 }]);

  ensureSpace(doc, 100);
  const y0 = doc.y + 14;
  doc.rect(M, y0, CONTENT_W, 64).fill(C.tint);
  doc.fillColor(C.muted).font("Strong").fontSize(8.5).text("NET PAY", M + 20, y0 + 12, { characterSpacing: 1.4, lineBreak: false });
  doc.fillColor(C.navy).font("Display").fontSize(26).text(money(line.net, currency), M + 20, y0 + 26, { lineBreak: false });
  doc.y = y0 + 82;

  doc.fillColor(C.muted).font("Body").fontSize(8.5).text(
    `Employer pension contribution this month: ${money(line.employerPension, currency)}.${line.pfa ? `  Pension fund administrator: ${line.pfa}.` : ""}${line.tin ? `  TIN: ${line.tin}.` : ""}`,
    M, doc.y, { width: CONTENT_W }
  );
  footers(doc, school, `Confidential  ·  Generated ${day(generatedAt)}`);
  return toBuffer(doc);
}

/** A route's pick-up list: each stop in order, with the children at it and who to call. @returns {Promise<Buffer>} */
export function renderManifest({ school, route, vehicle, driver, minder, stops, generatedAt = new Date() }) {
  const doc = newDoc(`Pick-up list — ${route.name}`);
  letterhead(doc, school, "Bus pick-up list", route.name);
  facts(doc, [
    ["Vehicle", vehicle ? `${vehicle.name ? `${vehicle.name}, ` : ""}${vehicle.registration}` : "Not assigned"],
    ["Driver", driver ? `${driver.name}${driver.phone ? `  ${driver.phone}` : ""}` : "Not assigned"],
    ["Minder", minder ? `${minder.name}${minder.phone ? `  ${minder.phone}` : ""}` : "Not assigned"],
  ]);
  const total = stops.reduce((n, s) => n + s.students.length, 0);
  doc.fillColor(C.muted).font("Body").fontSize(9).text(`${total} child${total === 1 ? "" : "ren"} on ${stops.length} stop${stops.length === 1 ? "" : "s"}. Printed ${day(generatedAt)}. Keep this list private.`, M, doc.y, { width: CONTENT_W });

  stops.forEach((stop, i) => {
    section(doc, `${i + 1}. ${stop.name}${stop.pickupTime ? `   ·   pick-up ${stop.pickupTime}` : ""}${stop.dropoffTime ? `   ·   drop-off ${stop.dropoffTime}` : ""}`);
    if (stop.students.length === 0) {
      doc.fillColor(C.muted).font("Body").fontSize(9.5).text("Nobody at this stop.", M, doc.y, { width: CONTENT_W });
      return;
    }
    table(doc, [
      { label: "Child", width: 0.3, value: (s) => s.name },
      { label: "Class", width: 0.14, value: (s) => s.className || "" },
      { label: "Trips", width: 0.12, value: (s) => (s.direction === "both" ? "Both" : s.direction === "morning" ? "Morning" : "Afternoon") },
      { label: "Guardian contacts", width: 0.44, value: (s) => (s.contacts.length ? s.contacts.map((c) => `${c.name}${c.phone ? ` ${c.phone}` : ""}`).join("; ") : "None on file") },
    ], stop.students);
  });
  footers(doc, school, `Generated ${day(generatedAt)}  ·  Confidential`);
  return toBuffer(doc);
}
