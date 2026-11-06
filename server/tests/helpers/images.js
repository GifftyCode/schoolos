// Small stand-ins for real pictures: enough bytes to be recognised as the right kind, at a chosen size.
const pad = (n) => Buffer.alloc(n, 7);

export function png(w = 800, h = 600, extra = 0) {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0); ihdr.write("IHDR", 4); ihdr.writeUInt32BE(w, 8); ihdr.writeUInt32BE(h, 12); ihdr[16] = 8; ihdr[17] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, pad(extra)]);
}

export function jpeg(w = 800, h = 600, extra = 0) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const sof = Buffer.alloc(19); sof[0] = 0xff; sof[1] = 0xc0; sof.writeUInt16BE(17, 2); sof[4] = 8; sof.writeUInt16BE(h, 5); sof.writeUInt16BE(w, 7); sof[9] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, pad(extra), Buffer.from([0xff, 0xd9])]);
}

export function webp(w = 800, h = 600, extra = 0) {
  const body = Buffer.alloc(18); body.write("VP8X", 0); body.writeUInt32LE(10, 4); body.writeUIntLE(w - 1, 12, 3); body.writeUIntLE(h - 1, 15, 3);
  const riff = Buffer.alloc(12); riff.write("RIFF", 0); riff.writeUInt32LE(4 + body.length + extra, 4); riff.write("WEBP", 8);
  return Buffer.concat([riff, body, pad(extra)]);
}

export const svg = () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
