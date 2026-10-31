// A file's declared type is whatever the browser claims. Before storing an
// upload we also check that its first bytes match that type, so a renamed
// executable or script can't be passed off as a PDF or image.

const startsWith = (buf, bytes) => bytes.every((b, i) => buf[i] === b);

const CHECKS = {
  "application/pdf": (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46]), // %PDF
  "image/png": (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47]),
  "image/jpeg": (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  // Legacy Office formats are OLE2 containers.
  "application/msword": (b) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0]),
  "application/vnd.ms-excel": (b) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0]),
  "application/vnd.ms-powerpoint": (b) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0]),
  // Modern Office formats (docx/xlsx/pptx) are zip archives.
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]),
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]),
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]),
  // Plain text must not contain NUL bytes (a hallmark of binary content).
  "text/plain": (b) => !b.subarray(0, 1024).includes(0),
};

/** @returns {string|null} a problem description, or null if the content matches its declared type. */
export function signatureProblem(file) {
  const check = CHECKS[file.mimetype];
  if (!check) return `${file.originalname}: this file type isn't accepted`;
  return file.buffer?.length && check(file.buffer) ? null : `${file.originalname} doesn't look like a real ${file.mimetype.split("/")[1].split(".").pop()} file`;
}

export function firstSignatureProblem(files = []) {
  for (const f of files) {
    const p = signatureProblem(f);
    if (p) return p;
  }
  return null;
}
