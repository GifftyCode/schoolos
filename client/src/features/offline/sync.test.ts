import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { setAccessToken } from "@/api/axios";
import { attendanceApi } from "@/api/attendanceApi";
import { classApi } from "@/api/classApi";
import { lessonAttendanceApi, type MyLesson } from "@/features/attendance/api";
import { resetOfflineDb } from "@/lib/offlineDb";
import { applyToPack, cachedDailySheet, cachedLessonSheet, clearOfflineData, loadPack, PACK_TTL_MS, queueList, savePack } from "./store";
import { attachUser, buildPack, dismiss, enqueue, getSnapshot, isNetworkError, keepTheirs, refreshPack, syncQueue, chooseMine } from "./sync";
import type { OfflinePack } from "./types";

const U = "teacher-1";
const lesson = (over: Partial<MyLesson> = {}): MyLesson => ({ entryId: "e1", dayOfWeek: 2, slot: { _id: "s1", name: "Period 1", kind: "lesson", startTime: "08:00", endTime: "08:40" }, class: { _id: "c1", name: "Year 7 Gold" }, subject: { _id: "m1", name: "Mathematics" }, coveredAway: false, marked: null, ...over } as MyLesson);
const rows = (statuses: (string | null)[] = [null, null]) => statuses.map((status, i) => ({ studentId: `st${i + 1}`, studentCode: `STU-${i + 1}`, name: `Pupil ${i + 1}`, status: status as never, remarks: "" }));
const pack = (over: Partial<OfflinePack> = {}): OfflinePack => ({ userId: U, date: "2026-11-04", builtAt: Date.now(), lessons: [{ lesson: lesson(), sheet: rows() }], classes: [{ classId: "c1", className: "Year 7 Gold", sheet: rows() }], ...over });
const reg = (over = {}) => ({ userId: U, kind: "lesson" as const, label: "Mathematics · Year 7 Gold", sub: "Period 1, 08:00–08:40", ref: { classId: "c1", subjectId: "m1", slotId: "s1", date: "2026-11-04" }, entries: [{ studentId: "st1", name: "Pupil 1", status: "present" as const, baseline: null }, { studentId: "st2", name: "Pupil 2", status: "absent" as const, baseline: null }], ...over });
const ok = (conflicts: unknown[] = []) => ({ data: { data: { conflicts } } }) as never;
const netErr = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });

beforeEach(async () => {
  await resetOfflineDb();
  setAccessToken("token");
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
  await attachUser(U);
});
afterEach(() => { vi.restoreAllMocks(); setAccessToken(null); });

describe("what's kept for offline use", () => {
  it("stores a pack, finds a register in it, and forgets it after a day and a half", async () => {
    await savePack(pack());
    expect(await cachedLessonSheet(U, { classId: "c1", subjectId: "m1", slotId: "s1", date: "2026-11-04" })).toHaveLength(2);
    expect(await cachedDailySheet(U, "c1", "2026-11-04")).toHaveLength(2);
    expect(await cachedLessonSheet(U, { classId: "c1", subjectId: "m1", slotId: "s1", date: "2026-11-05" })).toBeNull(); // another day
    expect(await cachedLessonSheet(U, { classId: "zz", subjectId: "m1", slotId: "s1", date: "2026-11-04" })).toBeNull();
    expect(await loadPack(U, Date.now() + PACK_TTL_MS + 1000)).toBeNull();
    expect(await loadPack("someone-else")).toBeNull(); // each person only ever gets their own
  });

  it("builds a pack from today's lessons and daily registers, skipping lessons someone else is covering", async () => {
    vi.spyOn(lessonAttendanceApi, "lessons").mockResolvedValue({ date: "2026-11-04", canMark: true, lessons: [lesson(), lesson({ entryId: "e2", coveredAway: true, slot: { _id: "s2", name: "Period 2", kind: "lesson", startTime: "08:40", endTime: "09:20" } })] });
    const sheet = vi.spyOn(lessonAttendanceApi, "sheet").mockResolvedValue(rows());
    vi.spyOn(classApi, "list").mockResolvedValue({ data: { items: [{ _id: "c1", name: "Year 7 Gold" }] } } as never);
    vi.spyOn(attendanceApi, "getSheet").mockResolvedValue({ data: { sheet: rows(["present", null]) } } as never);
    const p = await buildPack(U, "2026-11-04");
    expect(p.lessons.map((l) => l.sheet !== null)).toEqual([true, false]);
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(p.classes).toEqual([{ classId: "c1", className: "Year 7 Gold", sheet: rows(["present", null]) }]);
    expect(await refreshPack(U)).toBe(true);
  });

  it("keeps working if one register can't be fetched", async () => {
    vi.spyOn(lessonAttendanceApi, "lessons").mockResolvedValue({ date: "2026-11-04", canMark: true, lessons: [lesson()] });
    vi.spyOn(lessonAttendanceApi, "sheet").mockRejectedValue(new Error("403"));
    vi.spyOn(classApi, "list").mockResolvedValue({ data: { items: [{ _id: "c1", name: "A" }] } } as never);
    vi.spyOn(attendanceApi, "getSheet").mockRejectedValue(new Error("403"));
    const p = await buildPack(U, "2026-11-04");
    expect([p.lessons[0]!.sheet, p.classes]).toEqual([null, []]);
  });

  it("forgets everything when someone signs out", async () => {
    await savePack(pack()); await enqueue(reg());
    await clearOfflineData();
    expect(await loadPack(U)).toBeNull();
    expect(await queueList(U)).toEqual([]);
  });
});

describe("saving a register on the device", () => {
  it("queues it, shows it in the saved copy, and counts it as waiting", async () => {
    await savePack(pack());
    await enqueue(reg());
    expect(getSnapshot()).toMatchObject({ waiting: 1, conflicts: 0, failed: 0 });
    const cached = await cachedLessonSheet(U, { classId: "c1", subjectId: "m1", slotId: "s1", date: "2026-11-04" });
    expect(cached!.map((r) => r.status)).toEqual(["present", "absent"]);
  });

  it("replaces an unsent register for the same lesson, keeping what the server had before the FIRST edit", async () => {
    await enqueue(reg({ entries: reg().entries.map((e) => ({ ...e, baseline: "late" as const })) }));
    await enqueue(reg({ entries: reg().entries.map((e) => ({ ...e, status: "late" as const, baseline: "absent" as const })) })); // second edit, its screen showed the first edit
    const q = await queueList(U);
    expect(q).toHaveLength(1);
    expect(q[0]!.entries.map((e) => [e.status, e.baseline])).toEqual([["late", "late"], ["late", "late"]]);
  });

  it("keeps different lessons and daily registers separate", async () => {
    await enqueue(reg());
    await enqueue(reg({ kind: "daily", ref: { classId: "c1", date: "2026-11-04" } }));
    await enqueue(reg({ ref: { classId: "c1", subjectId: "m1", slotId: "s2", date: "2026-11-04" } }));
    expect(getSnapshot().waiting).toBe(3);
  });

  it("can patch a saved copy for a daily register too", async () => {
    await savePack(pack());
    await applyToPack(U, { kind: "daily", ref: { classId: "c1", date: "2026-11-04" }, entries: reg().entries });
    expect((await cachedDailySheet(U, "c1", "2026-11-04"))!.map((r) => r.status)).toEqual(["present", "absent"]);
  });
});

describe("sending what's waiting", () => {
  it("sends each register with the baseline, then removes it", async () => {
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValue(ok());
    await enqueue(reg());
    expect(await syncQueue()).toBe(1);
    expect(mark).toHaveBeenCalledWith({ classId: "c1", subjectId: "m1", slotId: "s1", date: "2026-11-04" }, [
      { studentId: "st1", status: "present", remarks: undefined, baseline: null }, { studentId: "st2", status: "absent", remarks: undefined, baseline: null }]);
    expect(await queueList(U)).toEqual([]);
    expect(getSnapshot()).toMatchObject({ waiting: 0, syncing: false });
    expect(getSnapshot().lastSyncedAt).toBeTruthy();
  });

  it("sends daily registers through the daily endpoint", async () => {
    const mark = vi.spyOn(attendanceApi, "mark").mockResolvedValue({ data: { conflicts: [] } } as never);
    await enqueue(reg({ kind: "daily", ref: { classId: "c1", date: "2026-11-04" } }));
    await syncQueue();
    expect(mark).toHaveBeenCalledWith({ classId: "c1", date: "2026-11-04", entries: expect.any(Array) });
    expect(await queueList(U)).toEqual([]);
  });

  it("waits quietly with no signal, and sends later", async () => {
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockRejectedValueOnce(netErr()).mockResolvedValue(ok());
    await enqueue(reg());
    expect(await syncQueue()).toBe(0);
    expect(getSnapshot()).toMatchObject({ waiting: 1, failed: 0 });
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    expect(await syncQueue()).toBe(0);
    expect(mark).toHaveBeenCalledTimes(1); // offline: didn't even try
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    expect(await syncQueue()).toBe(1);
  });

  it("doesn't send before the person is signed in, or on server trouble", async () => {
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockRejectedValue({ response: { status: 503 } });
    await enqueue(reg());
    setAccessToken(null);
    expect(await syncQueue()).toBe(0);
    expect(mark).not.toHaveBeenCalled();
    setAccessToken("token");
    await syncQueue();
    expect(getSnapshot().waiting).toBe(1); // 503: still waiting, not failed
  });

  it("keeps a register that the server refuses, with the reason", async () => {
    vi.spyOn(lessonAttendanceApi, "mark").mockRejectedValue({ response: { status: 403, data: { message: "You are not the teacher of this lesson" } } });
    await enqueue(reg());
    await syncQueue();
    const [q] = await queueList(U);
    expect(q).toMatchObject({ state: "failed", error: "You are not the teacher of this lesson" });
    expect(getSnapshot()).toMatchObject({ failed: 1, waiting: 0 });
    await dismiss(q!.id);
    expect(getSnapshot().items).toEqual([]);
  });

  it("only one send runs at a time", async () => {
    let release!: () => void;
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockImplementation(() => new Promise((res) => { release = () => res(ok()); }));
    await enqueue(reg());
    const a = syncQueue(), b = syncQueue();
    expect(a).toBe(b);
    await vi.waitFor(() => expect(mark).toHaveBeenCalled());
    release();
    expect(await a).toBe(1);
    expect(mark).toHaveBeenCalledTimes(1);
  });
});

describe("when someone else changed a mark meanwhile", () => {
  it("keeps the clash for the teacher to decide, and counts the rest as saved", async () => {
    vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValue(ok([{ studentId: "st1", current: "absent", yours: "present" }]));
    await enqueue(reg());
    await syncQueue();
    const [q] = await queueList(U);
    expect(q).toMatchObject({ state: "conflict", conflicts: [{ studentId: "st1", name: "Pupil 1", current: "absent", yours: "present" }] });
    expect(getSnapshot()).toMatchObject({ conflicts: 1, waiting: 0 });
  });

  it("'use mine' resends only the clashing marks, against what's there now", async () => {
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValueOnce(ok([{ studentId: "st1", current: "absent", yours: "present" }])).mockResolvedValue(ok());
    await enqueue(reg());
    await syncQueue();
    const [q] = await queueList(U);
    await chooseMine(q!.id);
    await vi.waitFor(async () => expect(await queueList(U)).toEqual([]));
    expect(mark).toHaveBeenLastCalledWith(expect.anything(), [{ studentId: "st1", status: "present", remarks: undefined, baseline: "absent" }]);
  });

  it("'keep theirs' drops the teacher's mark", async () => {
    vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValue(ok([{ studentId: "st1", current: "absent", yours: "present" }]));
    await enqueue(reg());
    await syncQueue();
    await keepTheirs((await queueList(U))[0]!.id);
    expect(getSnapshot().items).toEqual([]);
  });
});

describe("telling a network problem from the server saying no", () => {
  it("recognises no-signal failures", () => {
    expect(isNetworkError(netErr())).toBe(true);
    expect(isNetworkError({ message: "timeout" })).toBe(true);
    expect(isNetworkError({ response: { status: 500 } })).toBe(false);
    expect(isNetworkError({ response: { status: 403 }, code: "ERR_BAD_REQUEST" })).toBe(false);
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    expect(isNetworkError({ response: { status: 500 } })).toBe(true); // the device itself says it's offline
  });
});
