import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { CalendarEvent, EventInput } from "@/types/calendar";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const calendarApi = {
  events: (from: string, to: string) =>
    unwrap<{ events: CalendarEvent[] }>(api.get("/calendar/events", { params: { from, to } })).then((d) => d.events),
  create: (body: EventInput) => unwrap<{ event: CalendarEvent }>(api.post("/calendar/events", body)),
  update: (id: string, body: Partial<EventInput>) => unwrap<{ event: CalendarEvent }>(api.patch(`/calendar/events/${id}`, body)),
  remove: (id: string) => api.delete(`/calendar/events/${id}`),
  feedLink: () => unwrap<{ url: string }>(api.get("/calendar/feed-link")).then((d) => d.url),
  rotateFeedLink: () => unwrap<{ url: string }>(api.post("/calendar/feed-link/rotate")).then((d) => d.url),
};
