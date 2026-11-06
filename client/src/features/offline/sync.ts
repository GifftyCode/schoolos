import { attendanceApi } from "@/api/attendanceApi";
import { classApi } from "@/api/classApi";
import { getAccessToken } from "@/api/axios";
import { lessonAttendanceApi, type AttendanceStatus } from "@/features/attendance/api";
import { applyToPack, loadPack, queueList, queuePut, queueRemove, savePack } from "./store";
import type { CachedRow, OfflinePack, PackClass, PackLesson, QueuedConflict, QueuedRegister } from "./types";

/** True when the request never got an answer: no signal, or the server can't be reached (as opposed to the server saying no). */
export function isNetworkError(e: unknown): boolean {
  const err = e as { response?: unknown; code?: string; message?: string } | null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return Boolean(err) && !err!.response && (err!.code === "ERR_NETWORK" || err!.code === "ECONNABORTED" || err!.message === "Network Error" || err!.message === "timeout");
}

export const todayLocal = () => new Date().toLocaleDateString("en-CA");

// ── What to keep for offline use ─────────────────────────────────────────────
/** Collects today's lessons and the daily registers this teacher takes, with their class lists and current marks. */
export async function buildPack(userId: string, date = todayLocal()): Promise<OfflinePack> {
  const [lessonsRes, classesRes] = await Promise.all([
    lessonAttendanceApi.lessons(date),
    classApi.list({ mine: "classTeacher" }) as Promise<{ data: { items: { _id: string; name: string }[] } }>,
  ]);
  const lessons: PackLesson[] = await Promise.all(lessonsRes.lessons.map(async (lesson) => {
    if (lesson.coveredAway) return { lesson, sheet: null }; // someone else is taking it today
    try {
      const sheet = await lessonAttendanceApi.sheet({ classId: lesson.class._id, subjectId: lesson.subject._id, slotId: lesson.slot._id, date });
      return { lesson, sheet };
    } catch { return { lesson, sheet: null }; }
  }));
  const classes: PackClass[] = (await Promise.all(classesRes.data.items.map(async (c) => {
    try {
      const { data } = await attendanceApi.getSheet(c._id, date) as { data: { sheet: CachedRow[] } };
      return { classId: c._id, className: c.name, sheet: data.sheet };
    } catch { return null; }
  }))).filter((c): c is PackClass => c !== null);
  return { userId, date, builtAt: Date.now(), lessons, classes };
}

export async function refreshPack(userId: string): Promise<boolean> {
  try { await savePack(await buildPack(userId)); return true; } catch { return false; }
}

// ── State the screens read ───────────────────────────────────────────────────
export interface SyncSnapshot { items: QueuedRegister[]; syncing: boolean; waiting: number; conflicts: number; failed: number; lastSyncedAt: number | null }
const EMPTY: SyncSnapshot = { items: [], syncing: false, waiting: 0, conflicts: 0, failed: 0, lastSyncedAt: null };
let snapshot: SyncSnapshot = EMPTY;
const listeners = new Set<() => void>();
let currentUser: string | null = null;

const build = (items: QueuedRegister[], syncing: boolean, lastSyncedAt: number | null): SyncSnapshot => ({
  items, syncing, lastSyncedAt,
  waiting: items.filter((i) => i.state === "waiting").length,
  conflicts: items.filter((i) => i.state === "conflict").length,
  failed: items.filter((i) => i.state === "failed").length,
});
function publish(next: SyncSnapshot) { snapshot = next; listeners.forEach((l) => l()); }

export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getSnapshot = (): SyncSnapshot => snapshot;

/** Start tracking one person's queue (called when they're signed in). */
export async function attachUser(userId: string | null): Promise<void> {
  currentUser = userId;
  publish(userId ? build(await queueList(userId), false, snapshot.lastSyncedAt) : EMPTY);
}
const reload = async () => { if (currentUser) publish(build(await queueList(currentUser), snapshot.syncing, snapshot.lastSyncedAt)); };

// ── Saving on the device ─────────────────────────────────────────────────────
export async function enqueue(reg: Omit<QueuedRegister, "id" | "savedAt" | "state" | "attempts">): Promise<QueuedRegister> {
  const full: QueuedRegister = { ...reg, id: crypto.randomUUID(), savedAt: Date.now(), state: "waiting", attempts: 0 };
  // A newer register for the same lesson replaces an older unsent one, as it would have online (the last save wins).
  const same = (await queueList(reg.userId)).filter((q) => q.kind === reg.kind && q.state === "waiting" && JSON.stringify(q.ref) === JSON.stringify(reg.ref));
  const first = same[0];
  if (first) full.entries = full.entries.map((e) => ({ ...e, baseline: first.entries.find((x) => x.studentId === e.studentId)?.baseline ?? e.baseline })); // keep what the server had before ANY of our edits
  for (const q of same) await queueRemove(q.id);
  await queuePut(full);
  await applyToPack(reg.userId, full);
  await reload();
  return full;
}

export async function dismiss(id: string): Promise<void> { await queueRemove(id); await reload(); }

/** The teacher keeps the mark someone else made: their own is dropped. */
export const keepTheirs = dismiss;

/** The teacher chooses their own mark over the clashing one: it's sent again against what's there now. */
export async function chooseMine(id: string): Promise<void> {
  if (!currentUser) return;
  const item = (await queueList(currentUser)).find((q) => q.id === id);
  if (!item?.conflicts) return;
  const byStudent = new Map(item.conflicts.map((c) => [c.studentId, c]));
  await queuePut({ ...item, state: "waiting", error: undefined, conflicts: undefined, entries: item.entries.filter((e) => byStudent.has(e.studentId)).map((e) => ({ ...e, baseline: byStudent.get(e.studentId)!.current })) });
  await reload();
  void syncQueue();
}

// ── Sending ──────────────────────────────────────────────────────────────────
let running: Promise<number> | null = null;

async function send(reg: QueuedRegister) {
  const entries = reg.entries.map((e) => ({ studentId: e.studentId, status: e.status, remarks: e.remarks, baseline: e.baseline }));
  if (reg.kind === "lesson") {
    const res = await lessonAttendanceApi.mark({ classId: reg.ref.classId, subjectId: reg.ref.subjectId!, slotId: reg.ref.slotId!, date: reg.ref.date }, entries as never);
    return (res as { data: { data: { conflicts?: { studentId: string; current: AttendanceStatus | null; yours: AttendanceStatus }[] } } }).data.data;
  }
  const res = await attendanceApi.mark({ classId: reg.ref.classId, date: reg.ref.date, entries }) as { data: { conflicts?: { studentId: string; current: AttendanceStatus | null; yours: AttendanceStatus }[] } };
  return res.data;
}

/**
 * Sends the registers waiting on this device, oldest first. Safe to call whenever: only one run happens at a time. It
 * stops quietly if there's no signal or the person isn't signed in yet, and tries again later. Returns how many were sent.
 */
export function syncQueue(): Promise<number> {
  if (running) return running;
  if (!currentUser || typeof navigator !== "undefined" && navigator.onLine === false || !getAccessToken()) return Promise.resolve(0);
  const user = currentUser;
  running = (async () => {
    let sent = 0;
    publish({ ...snapshot, syncing: true });
    try {
      for (const reg of (await queueList(user)).filter((q) => q.state === "waiting")) {
        try {
          const result = await send(reg);
          const clashes = result.conflicts ?? [];
          if (clashes.length === 0) { await queueRemove(reg.id); sent += 1; continue; }
          const names = new Map(reg.entries.map((e) => [e.studentId, e.name]));
          const conflicts: QueuedConflict[] = clashes.map((c) => ({ ...c, name: names.get(c.studentId) ?? "Student" }));
          await queuePut({ ...reg, state: "conflict", conflicts, attempts: reg.attempts + 1, entries: reg.entries });
          sent += 1; // the rest of it was saved
        } catch (e) {
          if (isNetworkError(e)) break; // try again when there's signal
          const status = (e as { response?: { status?: number; data?: { message?: string } } }).response?.status;
          if (status === 401 || status === 429 || (status ?? 0) >= 500) break; // not signed in yet, or the server is busy: leave it waiting
          const message = (e as { response?: { data?: { message?: string } } }).response?.data?.message ?? "The server refused this register.";
          await queuePut({ ...reg, state: "failed", error: message, attempts: reg.attempts + 1 });
        }
      }
    } finally {
      running = null;
      publish(build(await queueList(user), false, sent > 0 ? Date.now() : snapshot.lastSyncedAt));
    }
    return sent;
  })();
  return running;
}

export { loadPack };
