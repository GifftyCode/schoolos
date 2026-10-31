import mongoose from "mongoose";
import { ALL_ROLES } from "../utils/roles.js";

export const EVENT_TYPES = ["event", "holiday", "exam", "meeting", "trip", "sports", "deadline"];

// A school calendar entry. Term start/end dates are NOT stored here: they are
// derived from Settings so there is one source of truth for the academic year.
//
// Audience: empty `audienceRoles` = every role; empty `classes` = every class.
// Both set = must match both (e.g. role parent AND class Year 7 Gold).
const calendarEventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 2000 },
    type: { type: String, enum: EVENT_TYPES, default: "event" },
    location: { type: String, trim: true, maxlength: 140 },

    startDate: { type: Date, required: true }, // midnight UTC
    endDate: { type: Date, required: true }, // midnight UTC, inclusive, >= startDate
    allDay: { type: Boolean, default: true },
    startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },

    audienceRoles: { type: [{ type: String, enum: ALL_ROLES }], default: [] },
    classes: [{ type: mongoose.Schema.Types.ObjectId, ref: "Class" }],

    // Set when another module owns this entry (e.g. an exam sitting). Such events
    // are kept in sync by that module and can't be edited from the calendar.
    source: {
      kind: { type: String, enum: ["exam"] },
      ref: { type: mongoose.Schema.Types.ObjectId },
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

calendarEventSchema.index({ startDate: 1, endDate: 1 });
calendarEventSchema.index({ "source.kind": 1, "source.ref": 1 }, { sparse: true });

export default mongoose.model("CalendarEvent", calendarEventSchema);
