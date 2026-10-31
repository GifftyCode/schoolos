import Assessment from "../models/Assessment.js";
import SubjectAttendance from "../models/SubjectAttendance.js";
import { logger } from "./logger.js";

/**
 * One-time, idempotent data upgrades that run at startup, so deploying a new
 * version never needs a manual step.
 */
export async function runMigrations() {
  // Assessments created before moderation existed already show results to families.
  // Keep that behaviour: mark them published instead of silently hiding old results.
  const legacy = await Assessment.collection.updateMany(
    { status: { $exists: false } },
    { $set: { status: "published", publishedAt: new Date() } }
  );
  if (legacy.modifiedCount) logger.info(`[migrate] marked ${legacy.modifiedCount} existing assessment(s) as published`);

  // Subject attendance became period-level, so its unique key changed.
  await SubjectAttendance.syncIndexes();
}
