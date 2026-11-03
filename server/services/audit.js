import AuditLog from "../models/AuditLog.js";
import { logger } from "../config/logger.js";

const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
// Reads worth recording: exports and downloads of personal or financial data.
const SENSITIVE_READ = /(export|\.csv|\/pdf|receipt|statement|payslip|manifest|report-card|download)/i;
// Too noisy or not user actions.
const SKIP = /^\/api\/(health|notifications|auth\/refresh|webhooks)(\/|$|\?)/;

const OBJECT_ID = /[0-9a-f]{24}/gi;
const pending = new Set();

/** Wait for in-flight writes (tests and graceful shutdown). */
export const auditIdle = () => Promise.allSettled([...pending]);

function describe(req, res) {
  const url = req.originalUrl.split("?")[0];
  if (SKIP.test(req.originalUrl) || req.method === "OPTIONS") return null;
  const route = url.replace(OBJECT_ID, ":id");
  const parts = route.split("/").filter(Boolean); // ["api", "boarding", ...]
  const category = parts[1] || "api";
  const status = res.statusCode;
  const base = { method: req.method, action: `${req.method} ${route}`.slice(0, 200), category: category.slice(0, 40), status, targetId: url.match(OBJECT_ID)?.[0] };

  if (route === "/api/auth/2fa/verify") {
    return { ...base, kind: "auth", action: status < 400 ? "auth.login" : "auth.login_failed", outcome: status < 400 ? "ok" : "denied", detail: status < 400 ? "With two-factor code" : "Wrong two-factor code" };
  }
  if (/^\/api\/auth\/2fa\/(enable|disable|backup-codes|reset)/.test(route)) {
    const what = route.split("/")[4];
    const names = { enable: "auth.two_factor_enabled", disable: "auth.two_factor_disabled", "backup-codes": "auth.backup_codes_renewed", reset: "auth.two_factor_reset" };
    return { ...base, kind: "auth", action: names[what], outcome: status < 400 ? "ok" : status === 401 || status === 403 ? "denied" : "failed" };
  }
  if (route === "/api/auth/login") {
    if (res.locals.auditAction) return { ...base, kind: "auth", action: res.locals.auditAction, outcome: "ok" };
    return { ...base, kind: "auth", action: status < 400 ? "auth.login" : "auth.login_failed", outcome: status < 400 ? "ok" : "denied", detail: status >= 400 && typeof req.body?.email === "string" ? `Tried ${req.body.email}`.slice(0, 200) : undefined };
  }
  if (route === "/api/auth/logout") return { ...base, kind: "auth", action: "auth.logout", outcome: "ok" };
  if (route === "/api/auth/change-password") return { ...base, kind: "auth", action: "auth.password_changed", outcome: status < 400 ? "ok" : "failed" };
  if (/^\/api\/auth\/(reset-password|forgot-password)/.test(route)) return { ...base, kind: "auth", outcome: status < 400 ? "ok" : "failed" };

  if (WRITES.has(req.method)) {
    if (status < 400) return { ...base, kind: "change", outcome: "ok" };
    if (status === 401 || status === 403) return { ...base, kind: "change", outcome: "denied" };
    if (status < 500) return { ...base, kind: "change", outcome: "failed" };
    return null; // server faults go to the error log, not the trail
  }
  if (req.method === "GET" && SENSITIVE_READ.test(route) && status < 400) return { ...base, kind: "access", outcome: "ok" };
  if (req.method === "GET" && SENSITIVE_READ.test(route) && (status === 401 || status === 403)) return { ...base, kind: "access", outcome: "denied" };
  return null;
}

/** Records every change, sensitive download and sign-in event once the response has gone out. Never slows or breaks a request. */
export function auditMiddleware(req, res, next) {
  res.on("finish", () => {
    let entry;
    try { entry = describe(req, res); } catch { return; }
    if (!entry) return;
    const who = req.auditActor || req.user;
    const p = AuditLog.create({
      ...entry,
      actor: who?._id,
      actorName: who ? `${who.firstName ?? ""} ${who.lastName ?? ""}`.trim() : undefined,
      actorRole: who?.role,
      ip: req.ip,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 200),
    }).catch((e) => logger.error({ err: e }, "audit write failed")).finally(() => pending.delete(p));
    pending.add(p);
  });
  next();
}
