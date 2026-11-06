import zlib from "node:zlib";

// Builds a minimal but real .xlsx file for tests (a zip of XML), the way Excel lays it out.
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const colName = (i) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

function zip(files, { store = false } = {}) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, "utf8"), comp = store ? data : zlib.deflateRawSync(data), nameBuf = Buffer.from(name);
    const crc = zlib.crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(store ? 0 : 8, 8); lh.writeUInt32LE(crc >>> 0, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(store ? 0 : 8, 10); ch.writeUInt32LE(crc >>> 0, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, comp); central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/**
 * rows: array of arrays. A cell is a string (stored as Excel does, in the shared strings table), a number, or
 * { inline: "text" } for an inline string. null leaves the cell empty (Excel omits it from the file).
 */
export function makeXlsx(rows, { sheetFile = "worksheets/sheet1.xml", secondSheet = true, store = false } = {}) {
  const shared = [];
  const sidx = (s) => { let i = shared.indexOf(s); if (i < 0) { i = shared.length; shared.push(s); } return i; };
  const sheetRows = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => {
    if (c === null || c === undefined || c === "") return "";
    const ref = `${colName(ci)}${ri + 1}`;
    if (typeof c === "number") return `<c r="${ref}"><v>${c}</v></c>`;
    if (typeof c === "object" && c.inline !== undefined) return `<c r="${ref}" t="inlineStr"><is><t>${esc(c.inline)}</t></is></c>`;
    return `<c r="${ref}" t="s"><v>${sidx(c)}</v></c>`;
  }).join("")}</row>`).join("");
  const files = [
    ["[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", `<?xml version="1.0"?><workbook xmlns="x" xmlns:r="r"><sheets><sheet name="Students" sheetId="1" r:id="rId7"/>${secondSheet ? '<sheet name="Other" sheetId="2" r:id="rId8"/>' : ""}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0"?><Relationships><Relationship Id="rId7" Type="worksheet" Target="${sheetFile}"/><Relationship Id="rId8" Type="worksheet" Target="worksheets/sheet2.xml"/></Relationships>`],
    [`xl/${sheetFile}`, `<?xml version="1.0"?><worksheet><sheetData>${sheetRows}</sheetData></worksheet>`],
    ["xl/worksheets/sheet2.xml", '<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1"><v>999</v></c></row></sheetData></worksheet>'],
    ["xl/sharedStrings.xml", `<?xml version="1.0"?><sst>${shared.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join("")}</sst>`],
  ];
  return zip(files, { store });
}
export { zip };
