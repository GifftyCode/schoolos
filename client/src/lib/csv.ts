// Small helper for files we hand to the person (login sheets). A cell starting with = + - @ would run as a formula
// in Excel, so it is prefixed; the BOM makes Excel show accents and symbols correctly.
const safe = (v: unknown) => { const s = v == null ? "" : String(v); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
const quote = (v: unknown) => { const s = safe(v); return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export const buildCsv = (rows: unknown[][]): string => `﻿${rows.map((r) => r.map(quote).join(",")).join("\r\n")}\r\n`;

export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
