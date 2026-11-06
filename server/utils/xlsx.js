import zlib from "node:zlib";
import { ApiError } from "./ApiError.js";

// Reads the first sheet of an Excel (.xlsx) workbook into rows of text, like parseCsv does for CSV files.
// An .xlsx file is a zip of XML files; this opens only the handful it needs, with hard limits so a booby-trapped file
// (a "zip bomb", thousands of entries, enormous sheets) can't exhaust memory. No XML library is used, so there is
// nothing that could be tricked into fetching files or addresses.

const MAX_UNZIPPED = 25 * 1024 * 1024; // per entry
const MAX_ENTRIES = 2000;
const MAX_ROWS = 5000;
const MAX_COLS = 60;
const bad = () => ApiError.badRequest("That file isn't a valid Excel workbook. Open it in Excel and save it again as .xlsx, or save as CSV.");

export const isXlsx = (buf) => buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 3 || buf[2] === 5);

/** Reads a zip's central directory and returns a function that extracts one entry by name. */
function openZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw bad();
  const count = buf.readUInt16LE(eocd + 10);
  if (count > MAX_ENTRIES) throw bad();
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw bad();
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    entries.set(buf.toString("utf8", p + 46, p + 46 + nameLen), { method, csize, usize, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return (name) => {
    const e = entries.get(name);
    if (!e) return null;
    if (e.usize > MAX_UNZIPPED) throw bad();
    if (buf.readUInt32LE(e.local) !== 0x04034b50) throw bad();
    const start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
    const raw = buf.subarray(start, start + e.csize);
    try {
      if (e.method === 0) return raw.toString("utf8");
      if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MAX_UNZIPPED }).toString("utf8");
    } catch { throw bad(); }
    throw bad();
  };
}

const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
  if (e[0] === "#") { const c = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) && c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; }
  return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()];
});
/** All the text inside the <t> elements of a fragment (a cell can be split into rich-text runs). */
const text = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g)].map((m) => decode(m[1] ?? "")).join("");
const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

function columnIndex(ref) {
  let n = 0;
  for (const ch of /^[A-Z]+/i.exec(ref)?.[0] ?? "") n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64);
  return n - 1;
}

function numberText(v) {
  if (/e/i.test(v)) { const n = Number(v); if (Number.isFinite(n) && Math.abs(n) < 1e21) return n.toFixed(Number.isInteger(n) ? 0 : 10).replace(/\.?0+$/, ""); }
  return v;
}

/** The first worksheet as an array of rows (arrays of trimmed strings). */
export function parseXlsx(buf) {
  const read = openZip(buf);
  const wb = read("xl/workbook.xml");
  if (wb === null) throw bad();
  // The first sheet listed, found through the workbook's relationships (it isn't always sheet1.xml).
  let sheetPath = "xl/worksheets/sheet1.xml";
  const first = /<sheet\s[^>]*>/.exec(wb)?.[0];
  const rid = first && (attr(first, "r:id") ?? attr(first, "id"));
  const rels = read("xl/_rels/workbook.xml.rels");
  if (rid && rels) {
    const rel = [...rels.matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, "Id") === rid);
    const target = rel && attr(rel, "Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = read(sheetPath);
  if (sheet === null) throw bad();
  const sharedXml = read("xl/sharedStrings.xml");
  const shared = sharedXml ? [...sharedXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => text(m[1])) : [];

  const rows = [];
  for (const rm of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    if (rows.length >= MAX_ROWS) throw ApiError.badRequest(`That sheet has more than ${MAX_ROWS} rows. Import smaller files.`);
    const row = [];
    for (const cm of rm[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const open = cm[1] ?? "", body = cm[2] ?? "";
      const col = columnIndex(attr(open, "r") ?? "");
      if (col < 0 || col >= MAX_COLS) continue;
      const t = attr(open, "t");
      let value;
      if (t === "s") value = shared[Number(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1])] ?? "";
      else if (t === "inlineStr") value = text(body);
      else if (t === "b") value = /<v>1<\/v>/.test(body) ? "TRUE" : "FALSE";
      else { const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]; value = v === undefined ? "" : t === "str" || t === "e" ? decode(v) : numberText(v.trim()); }
      row[col] = value.trim();
    }
    for (let i = 0; i < row.length; i++) row[i] ??= "";
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}
