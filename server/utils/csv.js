// Reading and writing the spreadsheet files schools actually have. Excel's "Save as CSV" adds a hidden marker at the
// start, quotes cells that contain commas or line breaks, and in some regions separates with semicolons.

/** Turns CSV text into rows of cells. Handles quotes, escaped quotes, line breaks inside cells, CRLF, the BOM and ; or tab separators. */
export function parseCsv(input) {
  let text = String(input ?? "");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const sep = [",", ";", "\t"].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}

// A cell starting with = + - @ would run as a formula when opened in Excel; prefix it so it stays text.
const safe = (v) => { const s = v == null ? "" : String(v); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
const quote = (v) => { const s = safe(v); return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Rows of cells to CSV text, with the BOM Excel needs to show accents and ₦ correctly. */
export const toCsv = (rows) => `${String.fromCharCode(0xfeff)}${rows.map((r) => r.map(quote).join(",")).join("\r\n")}\r\n`;
