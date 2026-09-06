import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";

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
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true, // required so the httpOnly refresh cookie is sent/received
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}

app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "API is running", time: new Date().toISOString() });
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
// next feature mounts here
// ... etc, see PROJECT_STATE.md for the full module list

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
