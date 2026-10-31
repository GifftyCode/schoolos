export const MAX_FILES = 5;
export const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt";

const ALLOWED = new Set([
  "application/pdf", "image/jpeg", "image/png", "application/msword", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

export interface FileMeta {
  _id: string;
  fileName: string;
  mimeType?: string;
  size?: number;
}

export function formatSize(bytes?: number): string {
  if (!bytes) return "";
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

/**
 * Checks a chosen set of files before upload so people get an instant, specific message
 * instead of a failed request. `already` counts files that are staying attached.
 * (The server re-checks everything, including the real file contents.)
 */
export function validateFiles(chosen: File[], already = 0): string | null {
  if (already + chosen.length > MAX_FILES) return `You can attach up to ${MAX_FILES} files.`;
  for (const f of chosen) {
    if (f.size === 0) return `${f.name} is empty.`;
    if (f.size > MAX_BYTES) return `${f.name} is over 10 MB. Compress it or take the photo at a lower resolution.`;
    // Some browsers report no type for .txt; trust the extension only for that case.
    const okType = ALLOWED.has(f.type) || (f.type === "" && /\.txt$/i.test(f.name));
    if (!okType) return `${f.name} isn't a type we accept. Use PDF, image, Word, Excel, PowerPoint or text.`;
  }
  return null;
}
