import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Readable } from "stream";
import { v2 as cloudinary } from "cloudinary";
import { env, isProd } from "../config/env.js";
import { logger } from "../config/logger.js";

// One storage interface for every module that handles files:
//
//   key  = await saveUpload(file, "admissions/<id>")   // store, get an opaque key
//   await deleteStored(key)                            // remove
//   const { stream } = await openStored(key)           // read (after YOUR auth check)
//
// Callers keep the returned `key` in their own model. Files are never served
// from a public URL: the API authorises the user, then streams the file.
//
// Drivers:
//   cloudinary — used when CLOUDINARY_URL is set. Files are uploaded as
//                `authenticated` assets, so their URLs only work when signed.
//   local      — dev fallback (server/uploads). Not for production: ephemeral
//                hosts wipe it on every deploy.

const useCloudinary = (env.STORAGE_DRIVER || (env.CLOUDINARY_URL ? "cloudinary" : "local")) === "cloudinary";

if (useCloudinary) {
  if (!env.CLOUDINARY_URL) {
    logger.fatal("[storage] STORAGE_DRIVER=cloudinary but CLOUDINARY_URL is not set");
    process.exit(1);
  }
  cloudinary.config({ secure: true }); // credentials come from CLOUDINARY_URL
} else if (isProd) {
  logger.warn("[storage] using LOCAL disk storage in production — uploads will be lost on redeploy");
}

const LOCAL_ROOT = path.resolve("uploads");
const CLD_PREFIX = "cld:";
const LOCAL_PREFIX = "local:";

function safeExt(name = "") {
  return path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10);
}

export async function saveUpload(file, folder) {
  const filename = `${crypto.randomUUID()}${safeExt(file.originalname)}`;

  if (useCloudinary) {
    const publicId = `${env.CLOUDINARY_FOLDER}/${folder}/${filename}`;
    await new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          { public_id: publicId, resource_type: "raw", type: "authenticated", overwrite: false },
          (err, result) => (err ? reject(err) : resolve(result))
        )
        .end(file.buffer);
    });
    return `${CLD_PREFIX}${publicId}`;
  }

  const dir = path.join(LOCAL_ROOT, folder);
  await fs.promises.mkdir(dir, { recursive: true });
  const rel = path.join(folder, filename);
  await fs.promises.writeFile(path.join(LOCAL_ROOT, rel), file.buffer);
  return `${LOCAL_PREFIX}${rel}`;
}

// Resolves a stored local key to an absolute path, refusing anything that
// escapes the uploads directory. Legacy keys (written before this service
// existed) are raw disk paths and are handled the same way.
function resolveLocal(key) {
  const rel = key.startsWith(LOCAL_PREFIX) ? key.slice(LOCAL_PREFIX.length) : key;
  const abs = path.resolve(path.isAbsolute(rel) ? rel : path.join(LOCAL_ROOT, rel));
  const legacyRoot = path.resolve("uploads");
  if (!abs.startsWith(legacyRoot + path.sep)) throw new Error("Invalid storage key");
  return abs;
}

export async function deleteStored(key) {
  if (!key) return;
  try {
    if (key.startsWith(CLD_PREFIX)) {
      await cloudinary.uploader.destroy(key.slice(CLD_PREFIX.length), {
        resource_type: "raw",
        type: "authenticated",
        invalidate: true,
      });
    } else {
      await fs.promises.unlink(resolveLocal(key));
    }
  } catch (err) {
    // A missing/already-deleted file must not block replacing a document.
    logger.warn({ err: err.message, key }, "[storage] delete failed");
  }
}

export async function openStored(key) {
  if (key.startsWith(CLD_PREFIX)) {
    const url = cloudinary.url(key.slice(CLD_PREFIX.length), {
      resource_type: "raw",
      type: "authenticated",
      sign_url: true,
      secure: true,
    });
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`Storage fetch failed (${res.status})`);
    return {
      stream: Readable.fromWeb(res.body),
      contentType: res.headers.get("content-type") || "application/octet-stream",
    };
  }
  const abs = resolveLocal(key);
  await fs.promises.access(abs);
  return { stream: fs.createReadStream(abs), contentType: "application/octet-stream" };
}

/** Streams a stored file to the client as a private download (never a public URL). */
export async function sendStoredFile(res, { key, fileName, mimeType }) {
  let file;
  try {
    file = await openStored(key);
  } catch {
    return false;
  }
  res.setHeader("Content-Type", mimeType || file.contentType);
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.setHeader("Cache-Control", "private, no-store");
  file.stream.on("error", () => res.destroy());
  file.stream.pipe(res);
  return true;
}
