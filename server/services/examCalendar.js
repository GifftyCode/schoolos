import CalendarEvent from "../models/CalendarEvent.js";
import Room from "../models/Room.js";

/**
 * Keeps one calendar entry per exam sitting in sync, so the school calendar,
 * parents' subscriptions and dashboards show exams without anyone entering
 * them twice. The exam timetable stays the single source of truth.
 */
export async function syncSittingEvent(sitting, assessment) {
  const room = sitting.room ? await Room.findById(sitting.room).select("name") : null;
  const fields = {
    title: `${assessment.subject.name} ${assessment.type}: ${assessment.name}`,
    description: [assessment.class.name, sitting.notes].filter(Boolean).join(" · "),
    type: "exam",
    location: room?.name ?? "",
    startDate: sitting.date,
    endDate: sitting.date,
    allDay: false,
    startTime: sitting.startTime,
    endTime: sitting.endTime,
    audienceRoles: [],
    classes: [sitting.class],
    source: { kind: "exam", ref: sitting._id },
  };
  await CalendarEvent.findOneAndUpdate(
    { "source.kind": "exam", "source.ref": sitting._id },
    { $set: fields },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

export async function removeSittingEvent(sittingId) {
  await CalendarEvent.deleteMany({ "source.kind": "exam", "source.ref": sittingId });
}
