import { api } from "@/api/axios";

/**
 * Downloads a file from an authenticated API route (the access token lives in
 * memory, so a plain <a href> can't send it) and hands it to the browser.
 */
export async function downloadFile(path: string, params?: Record<string, string | undefined>, fallbackName = "download"): Promise<void> {
  const res = await api.get(path, { params, responseType: "blob" });
  const disposition = String(res.headers["content-disposition"] ?? "");
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name ? decodeURIComponent(name) : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
