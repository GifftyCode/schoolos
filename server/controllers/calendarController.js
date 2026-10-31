import crypto from "crypto";
import CalendarEvent from "../models/CalendarEvent.js";
import Class from "../models/Class.js";
import User from "../models/User.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildCalendar } from "../utils/ical.js";
import { dayKey } from "../utils/timetable.js";
import { eventRuleIssues } from "../validators/calendarValidators.js";
import { toItem, visibleEvents } from "../services/calendarService.js";

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 400;

function monthRangeDefault() {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { from, to: new Date(from.getTime() + 62 * DAY_MS) };
}

// GET /api/calendar/events?from=&to=
export const listEvents = asyncHandler(async (req, res) => {
  const def = monthRangeDefault();
  const from = req.query.from ? dayKey(req.query.from) : def.from;
  const to = req.query.to ? dayKey(req.query.to) : def.to;
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw ApiError.badRequest("Invalid date range");
  if (to < from) throw ApiError.badRequest("'to' can't be before 'from'");
  if ((to - from) / DAY_MS > MAX_RANGE_DAYS) throw ApiError.badRequest(`Choose a range of ${MAX_RANGE_DAYS} days or less`);
  res.json({ success: true, data: { events: await visibleEvents(req.user, from, to) } });
});

function assertNotManaged(event) {
  if (event.source?.kind) {
    throw ApiError.conflict("This event is managed by the exam timetable. Change it there and the calendar updates automatically.");
  }
}

async function assertClassesExist(ids) {
  if (!ids?.length) return;
  const found = await Class.countDocuments({ _id: { $in: ids } });
  if (found !== new Set(ids).size) throw ApiError.badRequest("One of the selected classes doesn't exist");
}

function toDoc(body) {
  const end = body.endDate ?? body.startDate;
  return {
    ...body,
    startDate: dayKey(body.startDate),
    endDate: dayKey(end),
    ...(body.allDay ? { startTime: undefined, endTime: undefined } : {}),
  };
}

export const createEvent = asyncHandler(async (req, res) => {
  await assertClassesExist(req.body.classes);
  const event = await CalendarEvent.create({ ...toDoc(req.body), createdBy: req.user._id });
  res.status(201).json({ success: true, message: "Event added", data: { event: toItem(event) } });
});

export const updateEvent = asyncHandler(async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id);
  if (!event) throw ApiError.notFound("Event not found");
  assertNotManaged(event);

  const current = toItem(event);
  const merged = { ...current, ...req.body };
  merged.endDate = req.body.endDate ?? (req.body.startDate && req.body.startDate > current.endDate ? req.body.startDate : current.endDate);
  const issues = eventRuleIssues(merged);
  if (issues.length) {
    throw ApiError.badRequest("Validation failed", issues.map((i) => ({ field: i.path, message: i.message })));
  }
  await assertClassesExist(req.body.classes);

  const doc = toDoc(merged);
  event.set({
    title: doc.title, description: doc.description, type: doc.type, location: doc.location,
    startDate: doc.startDate, endDate: doc.endDate, allDay: doc.allDay,
    startTime: doc.allDay ? undefined : doc.startTime, endTime: doc.allDay ? undefined : doc.endTime,
    audienceRoles: doc.audienceRoles, classes: doc.classes,
  });
  await event.save();
  res.json({ success: true, message: "Event updated", data: { event: toItem(event) } });
});

export const deleteEvent = asyncHandler(async (req, res) => {
  const existing = await CalendarEvent.findById(req.params.id);
  if (!existing) throw ApiError.notFound("Event not found");
  assertNotManaged(existing);
  await existing.deleteOne();
  res.json({ success: true, message: "Event removed" });
});

// ───────────────────────── Calendar subscription ─────────────────────────

const feedUrl = (req, token) => {
  const base = env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}/api`;
  return `${base}/calendar/feed/${token}.ics`;
};

async function ensureToken(userId, { rotate = false } = {}) {
  const user = await User.findById(userId).select("+calendarFeedToken");
  if (rotate || !user.calendarFeedToken) {
    user.calendarFeedToken = crypto.randomBytes(24).toString("hex");
    await user.save({ validateModifiedOnly: true });
  }
  return user.calendarFeedToken;
}

// GET /api/calendar/feed-link  |  POST /api/calendar/feed-link/rotate
export const getFeedLink = asyncHandler(async (req, res) => {
  const token = await ensureToken(req.user._id);
  res.json({ success: true, data: { url: feedUrl(req, token) } });
});
export const rotateFeedLink = asyncHandler(async (req, res) => {
  const token = await ensureToken(req.user._id, { rotate: true });
  res.json({ success: true, message: "A new link was generated. The old one no longer works.", data: { url: feedUrl(req, token) } });
});

// GET /api/calendar/feed/:token.ics — public, authenticated by the secret in the URL.
export const serveFeed = asyncHandler(async (req, res) => {
  const user = await User.findOne({ calendarFeedToken: req.params.token }).select("+calendarFeedToken");
  if (!user || !user.isActive) throw ApiError.notFound("Calendar not found");

  const today = dayKey(new Date());
  const events = await visibleEvents(user, new Date(today.getTime() - 60 * DAY_MS), new Date(today.getTime() + MAX_RANGE_DAYS * DAY_MS));
  const body = buildCalendar({
    name: `${env.SCHOOL_NAME} calendar`,
    timeZone: env.DEFAULT_TIMEZONE,
    events: events.map((e) => ({
      uid: `${e._id}@school-platform`,
      title: e.title,
      description: e.description,
      location: e.location,
      category: e.type,
      startDate: new Date(e.startDate),
      endDate: new Date(e.endDate),
      allDay: e.allDay,
      startTime: e.startTime,
      endTime: e.endTime,
    })),
  });
  res.set({
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": 'inline; filename="school-calendar.ics"',
    "Cache-Control": "private, max-age=900",
    "X-Robots-Tag": "noindex",
  });
  res.send(body);
});
