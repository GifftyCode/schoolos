import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import hpp from "hpp";
import mongoSanitize from "express-mongo-sanitize";
import rateLimit from "express-rate-limit";
import pinoHttp from "pino-http";
import cookieParser from "cookie-parser";
import path from "node:path";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { rateIdentity } from "./utils/rateIdentity.js";
import { invalidateCachesOnWrite } from "./utils/ttlCache.js";

import authRoutes from "./routes/authRoutes.js";
import settingsRoutes from "./routes/settingsRoutes.js";
import staffRoutes from "./routes/staffRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";
import subjectRoutes from "./routes/subjectRoutes.js";
import classRoutes from "./routes/classRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import assignmentRoutes from "./routes/assignmentRoutes.js";
import admissionsRoutes from "./routes/admissionsRoutes.js";
import assessmentRoutes from "./routes/assessmentRoutes.js";
import reportCardRoutes from "./routes/reportCardRoutes.js";
import financeRoutes from "./routes/financeRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import timetableRoutes from "./routes/timetableRoutes.js";
import calendarRoutes from "./routes/calendarRoutes.js";
import examRoutes from "./routes/examRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import announcementRoutes from "./routes/announcementRoutes.js";
import messageRoutes from "./routes/messageRoutes.js";
import leaveRoutes from "./routes/leaveRoutes.js";
import meetingRoutes from "./routes/meetingRoutes.js";
import quizRoutes from "./routes/quizRoutes.js";
import scholarshipRoutes from "./routes/scholarshipRoutes.js";
import signatureRoutes from "./routes/signatureRoutes.js";
import verifyRoutes from "./routes/verifyRoutes.js";
import visitorRoutes from "./routes/visitorRoutes.js";
import payrollRoutes from "./routes/payrollRoutes.js";
import libraryRoutes from "./routes/libraryRoutes.js";
import transportRoutes from "./routes/transportRoutes.js";
import clinicRoutes from "./routes/clinicRoutes.js";
import inventoryRoutes from "./routes/inventoryRoutes.js";
import boardingRoutes from "./routes/boardingRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import siteRoutes from "./routes/siteRoutes.js";
import siteAdminRoutes from "./routes/siteAdminRoutes.js";
import { notFound as siteNotFound } from "./controllers/siteController.js";
import importRoutes from "./routes/importRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import auditRoutes from "./routes/auditRoutes.js";
import privacyRoutes from "./routes/privacyRoutes.js";
import { auditMiddleware } from "./services/audit.js";
import { paystackWebhook } from "./controllers/onlinePaymentController.js";
import * as whatsappWebhook from "./controllers/whatsappWebhookController.js";
import "./services/notificationSubscribers.js"; // registers who gets told what
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

const app = express();

// Behind Render/Railway/Nginx, set TRUST_PROXY=1 so rate limits and logs
// see the real client IP rather than the proxy's.
app.set("trust proxy", env.TRUST_PROXY);
app.disable("x-powered-by");

app.use(
  pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === "/api/health" },
    customLogLevel: (req, res, err) =>
      err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
  })
);
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true, // required so the httpOnly refresh cookie is sent/received
  })
);
app.use(compression());
// Keep the exact bytes of each body: Paystack signs the raw payload, and re-serialising parsed JSON would break the signature.
app.use(express.json({ limit: "1mb", verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(cookieParser());
// Strip Mongo operators ($, .) from user input — blocks NoSQL injection
// such as { "email": { "$gt": "" } }.
app.use(mongoSanitize({ replaceWith: "_" }));
app.use(hpp()); // collapse duplicate query params (?role=a&role=b)

// Baseline limiter for the whole API: counts each signed-in person separately and everyone else by address
// (see utils/rateIdentity.js); auth routes add a stricter one.
app.use("/api", (req, res, next) => { req.rate = rateIdentity(req); next(); });
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: (req) => (req.rate.signedIn ? env.API_RATE_LIMIT_MAX : env.API_ANON_RATE_LIMIT_MAX),
    keyGenerator: (req) => req.rate.key,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === "/health" || req.path === "/health/ready",
    message: { success: false, message: "Too many requests. Please slow down." },
  })
);

app.use("/api", auditMiddleware);
app.use("/api", invalidateCachesOnWrite);

// Liveness: the process is up. Readiness: it can actually serve (database reachable), which is what a load balancer should check.
app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "API is running", time: new Date().toISOString() });
});
app.get("/api/health/ready", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw new Error("database not connected");
    await mongoose.connection.db.admin().ping();
    res.json({ success: true, message: "Ready", uptimeSeconds: Math.round(process.uptime()) });
  } catch {
    res.status(503).json({ success: false, message: "Not ready" });
  }
});

// --- Feature routes mount here as each module is built ---
app.use("/api/auth", authRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/students", studentRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/classes", classRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/admissions", admissionsRoutes);
app.use("/api/assessments", assessmentRoutes);
app.use("/api/report-cards", reportCardRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/timetable", timetableRoutes);
app.use("/api/calendar", calendarRoutes);
app.use("/api/exams", examRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/leave", leaveRoutes);
app.use("/api/meetings", meetingRoutes);
app.use("/api/quizzes", quizRoutes);
app.use("/api/scholarships", scholarshipRoutes);
app.use("/api/signatures", signatureRoutes);
app.use("/api/verify", verifyRoutes);
app.use("/api/visitors", visitorRoutes);
app.use("/api/payroll", payrollRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api/transport", transportRoutes);
app.use("/api/clinic", clinicRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/boarding", boardingRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/import", importRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/privacy", privacyRoutes);
app.use("/api/site", siteAdminRoutes);
app.post("/api/webhooks/paystack", paystackWebhook);
app.get("/api/webhooks/whatsapp", whatsappWebhook.verify);
app.post("/api/webhooks/whatsapp", whatsappWebhook.receive);

// The public website (server-rendered pages, sitemap, robots). Its stylesheet is long-cached; the page links it with a version.
app.use("/site-assets", express.static(path.resolve("public"), { maxAge: "30d", immutable: true, index: false }));
app.use(siteRoutes);
// next feature mounts here
// ... etc, see PROJECT_STATE.md for the full module list

// Browsers asking for a missing page get the friendly one; API clients keep the JSON 404.
app.use((req, res, next) => (req.method === "GET" && !req.path.startsWith("/api") ? siteNotFound(req, res, next) : next()));
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
