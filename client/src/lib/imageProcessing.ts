// Gets a photo ready for the website, in the browser, before it is uploaded: a large version and a small preview,
// shrunk and re-saved in a modern format. Phone photos are often 5 to 10 MB; this makes them a few hundred KB,
// keeps pages fast on weak connections, and removes hidden details such as the GPS location they were taken at.

export interface PreparedPhoto { full: Blob; thumb: Blob; width: number; height: number; previewUrl: string }

const FULL = 1600;
const THUMB = 640;
const MAX_INPUT = 25 * 1024 * 1024;

async function draw(bitmap: ImageBitmap, longest: number): Promise<{ canvas: HTMLCanvasElement; w: number; h: number }> {
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare photos. Try another browser.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  return { canvas, w, h };
}

const save = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob>((resolve, reject) => {
  // WebP is smallest; if the browser can't make one it quietly hands back a PNG, so ask for JPEG instead.
  canvas.toBlob((b) => {
    if (b && b.type === "image/webp") return resolve(b);
    canvas.toBlob((j) => (j ? resolve(j) : reject(new Error("Couldn't prepare that photo."))), "image/jpeg", quality);
  }, "image/webp", quality);
});

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!/^image\/(jpeg|png|webp|heic|heif|gif|bmp)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error("Choose a photo (JPEG, PNG or WebP).");
  if (file.size > MAX_INPUT) throw new Error("That photo is very large (over 25 MB). Choose a smaller one.");
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("That file couldn't be read as a photo."); }
  try {
    const big = await draw(bitmap, FULL);
    const small = await draw(bitmap, THUMB);
    const [full, thumb] = await Promise.all([save(big.canvas, 0.82), save(small.canvas, 0.78)]);
    return { full, thumb, width: big.w, height: big.h, previewUrl: URL.createObjectURL(thumb) };
  } finally {
    bitmap.close?.();
  }
}
