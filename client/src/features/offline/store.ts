import { dbAll, dbClear, dbDelete, dbGet, dbPut } from "@/lib/offlineDb";
import { lessonKey, type CachedRow, type OfflinePack, type QueuedRegister } from "./types";
import type { AttendanceStatus } from "@/features/attendance/api";

/** A pack older than this is not used. It covers a school day and the evening after, not days-old class lists. */
export const PACK_TTL_MS = 36 * 60 * 60 * 1000;
const packKey = (userId: string) => `pack:${userId}`;

export async function savePack(pack: OfflinePack): Promise<void> { await dbPut("kv", { key: packKey(pack.userId), value: pack }); }

export async function loadPack(userId: string, now = Date.now()): Promise<OfflinePack | null> {
  const row = await dbGet<{ key: string; value: OfflinePack }>("kv", packKey(userId)).catch(() => undefined);
  const pack = row?.value;
  if (!pack || pack.userId !== userId || now - pack.builtAt > PACK_TTL_MS) return null;
  return pack;
}

export async function cachedLessonSheet(userId: string, ref: { classId: string; subjectId?: string; slotId?: string; date: string }): Promise<CachedRow[] | null> {
  const pack = await loadPack(userId);
  if (!pack || pack.date !== ref.date) return null;
  return pack.lessons.find((l) => l.lesson.class._id === ref.classId && l.lesson.subject._id === ref.subjectId && l.lesson.slot._id === ref.slotId)?.sheet ?? null;
}

export async function cachedDailySheet(userId: string, classId: string, date: string): Promise<CachedRow[] | null> {
  const pack = await loadPack(userId);
  if (!pack || pack.date !== date) return null;
  return pack.classes.find((c) => c.classId === classId)?.sheet ?? null;
}

/** After a register is saved on the device, the cached copy shows those marks too (so reopening it looks right). */
export async function applyToPack(userId: string, reg: Pick<QueuedRegister, "kind" | "ref" | "entries">): Promise<void> {
  const pack = await loadPack(userId);
  if (!pack) return;
  const patch = (rows: CachedRow[]) => rows.map((r) => { const e = reg.entries.find((x) => x.studentId === r.studentId); return e ? { ...r, status: e.status as AttendanceStatus, remarks: e.remarks ?? r.remarks } : r; });
  if (reg.kind === "lesson") for (const l of pack.lessons) { if (l.sheet && lessonKey({ classId: l.lesson.class._id, subjectId: l.lesson.subject._id, slotId: l.lesson.slot._id, date: pack.date }) === lessonKey(reg.ref)) l.sheet = patch(l.sheet); }
  else for (const c of pack.classes) if (c.classId === reg.ref.classId && pack.date === reg.ref.date) c.sheet = patch(c.sheet);
  await savePack(pack);
}

// ── The queue of registers waiting to be sent ────────────────────────────────
export const queueList = async (userId: string): Promise<QueuedRegister[]> => (await dbAll<QueuedRegister>("queue").catch(() => [])).filter((r) => r.userId === userId).sort((a, b) => a.savedAt - b.savedAt);
export const queuePut = (reg: QueuedRegister) => dbPut("queue", reg);
export const queueRemove = (id: string) => dbDelete("queue", id);

/** Everything kept on this device for offline use: called when someone signs out. */
export async function clearOfflineData(): Promise<void> { await Promise.all([dbClear("kv"), dbClear("queue")]).catch(() => undefined); }
