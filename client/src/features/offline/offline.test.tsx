import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OFFLINE_SESSION_MS } from "@/context/AuthContext";
import { MyLessons } from "@/features/attendance/MyLessons";
import { lessonAttendanceApi, type MyLesson } from "@/features/attendance/api";
import { authApi } from "@/api/authApi";
import { setAccessToken } from "@/api/axios";
import { resetOfflineDb } from "@/lib/offlineDb";
import { violations } from "@/test/axe";
import { savePack, queueList } from "./store";
import { attachUser, enqueue, syncQueue } from "./sync";
import { SyncStatus } from "./SyncStatus";
import type { OfflinePack } from "./types";

const U = "teacher-1";
const slot = { _id: "s1", name: "Period 1", kind: "lesson" as const, startTime: "08:00", endTime: "08:40" };
const lesson: MyLesson = { entryId: "e1", dayOfWeek: 2, slot, class: { _id: "c1", name: "Year 7 Gold" }, subject: { _id: "m1", name: "Mathematics" }, teacher: { _id: "t", name: "Ade" }, room: null, cover: null, coveredAway: false, marked: null } as MyLesson;
const rows = () => [{ studentId: "st1", studentCode: "STU-1", name: "Ada Okafor", status: null, remarks: "" }, { studentId: "st2", studentCode: "STU-2", name: "Tunde Bello", status: null, remarks: "" }];
const today = new Date().toLocaleDateString("en-CA");
const pack = (): OfflinePack => ({ userId: U, date: today, builtAt: Date.now(), lessons: [{ lesson, sheet: rows() }], classes: [] });
const noSignal = () => Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
const setOnline = (v: boolean) => Object.defineProperty(navigator, "onLine", { value: v, configurable: true });

let role = "teacher";
vi.mock("@/context/AuthContext", async (orig) => ({ ...(await orig<typeof import("@/context/AuthContext")>()), useAuth: () => ({ user: { _id: "teacher-1", firstName: "Ade", lastName: "Teacher", role } }) }));

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><main>{ui}</main></QueryClientProvider>);

beforeEach(async () => { await resetOfflineDb(); setAccessToken("t"); setOnline(true); role = "teacher"; await attachUser(U); });
afterEach(() => { vi.restoreAllMocks(); setAccessToken(null); });

describe("taking a register with no signal", () => {
  it("opens today's lessons and the class list from this device, saves the register on the device, and shows it as waiting", async () => {
    const user = userEvent.setup();
    await savePack(pack());
    vi.spyOn(lessonAttendanceApi, "lessons").mockRejectedValue(noSignal());
    vi.spyOn(lessonAttendanceApi, "sheet").mockRejectedValue(noSignal());
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockRejectedValue(noSignal());
    wrap(<MyLessons />);
    expect(await screen.findByText(/saved on this device/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Take register/ }));
    const dialog = await screen.findByRole("dialog", { name: /Mathematics · Year 7 Gold/ });
    expect(await within(dialog).findByText("Ada Okafor")).toBeInTheDocument();
    expect(within(dialog).getByText(/class list saved on this device/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Mark all present/ }));
    await user.click(within(dialog).getAllByRole("radio", { name: "Absent" })[1]!); // Tunde was absent
    await user.click(within(dialog).getByRole("button", { name: "Save register" }));
    expect(await screen.findByText(/Taken · waiting to send/)).toBeInTheDocument();
    expect(mark).toHaveBeenCalled();
    const [queued] = await queueList(U);
    expect(queued).toMatchObject({ kind: "lesson", state: "waiting", label: "Mathematics · Year 7 Gold", ref: { classId: "c1", subjectId: "m1", slotId: "s1", date: today } });
    expect(queued!.entries.map((e) => [e.name, e.status, e.baseline])).toEqual([["Ada Okafor", "present", null], ["Tunde Bello", "absent", null]]);
  });

  it("goes straight to the device when the phone itself says it's offline", async () => {
    const user = userEvent.setup();
    await savePack(pack());
    setOnline(false);
    vi.spyOn(lessonAttendanceApi, "lessons").mockRejectedValue(noSignal());
    vi.spyOn(lessonAttendanceApi, "sheet").mockRejectedValue(noSignal());
    const mark = vi.spyOn(lessonAttendanceApi, "mark");
    wrap(<MyLessons />);
    await user.click(await screen.findByRole("button", { name: /Take register/ }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Ada Okafor");
    await user.click(within(dialog).getByRole("button", { name: /Mark all present/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save register" }));
    await waitFor(async () => expect(await queueList(U)).toHaveLength(1));
    expect(mark).not.toHaveBeenCalled(); // it didn't even try
  });

  it("says plainly when nothing is saved on the device for this lesson", async () => {
    vi.spyOn(lessonAttendanceApi, "lessons").mockRejectedValue(noSignal());
    wrap(<MyLessons />);
    expect(await screen.findByText(/Network Error|can't reach/)).toBeInTheDocument();
  });

  it("still saves straight to the server when there is signal", async () => {
    const user = userEvent.setup();
    vi.spyOn(lessonAttendanceApi, "lessons").mockResolvedValue({ date: today, canMark: true, lessons: [lesson] });
    vi.spyOn(lessonAttendanceApi, "sheet").mockResolvedValue(rows());
    const mark = vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValue({} as never);
    wrap(<MyLessons />);
    await user.click(await screen.findByRole("button", { name: /Take register/ }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Ada Okafor");
    await user.click(within(dialog).getByRole("button", { name: /Mark all present/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save register" }));
    await waitFor(() => expect(mark).toHaveBeenCalled());
    expect(await queueList(U)).toEqual([]);
  });
});

describe("the sync chip and its dialog", () => {
  const reg = (over = {}) => ({ userId: U, kind: "lesson" as const, label: "Mathematics · Year 7 Gold", sub: "Period 1, 08:00–08:40", ref: { classId: "c1", subjectId: "m1", slotId: "s1", date: today }, entries: [{ studentId: "st1", name: "Ada Okafor", status: "present" as const, baseline: null }, { studentId: "st2", name: "Tunde Bello", status: "absent" as const, baseline: null }], ...over });

  it("appears only when something is waiting, and shows what and when", async () => {
    const user = userEvent.setup();
    const { container } = wrap(<SyncStatus />);
    expect(container.querySelector("button")).toBeNull();
    await act(async () => { await enqueue(reg()); });
    await user.click(await screen.findByRole("button", { name: /1 register waiting to send/ }));
    const dialog = await screen.findByRole("dialog", { name: "Registers on this device" });
    expect(within(dialog).getByText("Mathematics · Year 7 Gold")).toBeInTheDocument();
    expect(within(dialog).getByText("Waiting to send")).toBeInTheDocument();
    expect(within(dialog).getByText(/1 present, 1 absent/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("sends from the dialog, and says so", async () => {
    const user = userEvent.setup();
    vi.spyOn(lessonAttendanceApi, "mark").mockResolvedValue({ data: { data: { conflicts: [] } } } as never);
    wrap(<SyncStatus />);
    await act(async () => { await enqueue(reg()); });
    await user.click(await screen.findByRole("button", { name: /waiting to send/ }));
    await user.click(await screen.findByRole("button", { name: "Send now" }));
    await waitFor(async () => expect(await queueList(U)).toEqual([]));
  });

  it("lets the teacher decide when someone else changed a mark", async () => {
    const user = userEvent.setup();
    const mark = vi.spyOn(lessonAttendanceApi, "mark")
      .mockResolvedValueOnce({ data: { data: { conflicts: [{ studentId: "st1", current: "absent", yours: "present" }] } } } as never)
      .mockResolvedValue({ data: { data: { conflicts: [] } } } as never);
    wrap(<SyncStatus />);
    await act(async () => { await enqueue(reg()); await syncQueue(); });
    await user.click(await screen.findByRole("button", { name: /1 register needs attention/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Needs your decision")).toBeInTheDocument();
    expect(within(dialog).getByText("Ada Okafor")).toBeInTheDocument();
    expect(within(dialog).getByText(/Now marked/)).toHaveTextContent("Now marked absent; you marked present");
    await user.click(within(dialog).getByRole("button", { name: "Use my marks" }));
    await waitFor(() => expect(mark).toHaveBeenCalledTimes(2));
    expect(mark.mock.calls[1]![1]).toEqual([{ studentId: "st1", status: "present", remarks: undefined, baseline: "absent" }]);
  });

  it("explains a register the server refused and lets it be dismissed", async () => {
    const user = userEvent.setup();
    vi.spyOn(lessonAttendanceApi, "mark").mockRejectedValue({ response: { status: 403, data: { message: "You are not the teacher of this lesson" } } });
    wrap(<SyncStatus />);
    await act(async () => { await enqueue(reg()); await syncQueue(); });
    await user.click(await screen.findByRole("button", { name: /needs attention/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("You are not the teacher of this lesson")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Dismiss" }));
    await waitFor(async () => expect(await queueList(U)).toEqual([]));
  });
});

// The real AuthProvider, with the network stubbed.
describe("opening the app with no signal", () => {
  const teacher = { _id: "t1", firstName: "Ade", lastName: "Teacher", email: "a@x.ng", role: "teacher", isActive: true, isEmailVerified: true, createdAt: "", phone: "0803", avatarUrl: "x" };
  const real = async () => (await vi.importActual<typeof import("@/context/AuthContext")>("@/context/AuthContext"));
  async function boot() { const { AuthProvider: P, useAuth: u, resetSessionResume } = await real(); resetSessionResume(); function W() { const a = u(); return <p data-testid="who">{a.booting ? "…" : a.user ? `${a.user.firstName}${a.offlineSession ? " (offline)" : ""}` : "signed out"}</p>; } return render(<P><W /></P>); }
  beforeEach(() => localStorage.clear());

  it("remembers only the basics of a teacher, and carries on from them when there is no signal", async () => {
    vi.spyOn(authApi, "refresh").mockResolvedValueOnce({ success: true, data: { user: teacher, accessToken: "tok" } } as never);
    const first = await boot();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("Ade"));
    const saved = JSON.parse(localStorage.getItem("ih-session")!);
    expect(saved.user.phone).toBeUndefined(); // only the basics are kept
    expect(saved.user.avatarUrl).toBeUndefined();
    first.unmount();
    vi.spyOn(authApi, "refresh").mockRejectedValue(noSignal());
    await boot();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("Ade (offline)"));
  });

  it("does not trust that memory for more than a school day", async () => {
    localStorage.setItem("ih-session", JSON.stringify({ at: Date.now() - OFFLINE_SESSION_MS - 1000, user: teacher }));
    vi.spyOn(authApi, "refresh").mockRejectedValue(noSignal());
    await boot();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("signed out"));
  });

  it("never does it for anyone but teachers, and not when the server says the session is over", async () => {
    localStorage.setItem("ih-session", JSON.stringify({ at: Date.now(), user: { ...teacher, role: "accountant" } }));
    vi.spyOn(authApi, "refresh").mockRejectedValue(noSignal());
    const a = await boot();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("signed out"));
    a.unmount();
    localStorage.setItem("ih-session", JSON.stringify({ at: Date.now(), user: teacher }));
    vi.spyOn(authApi, "refresh").mockRejectedValue({ response: { status: 401 } });
    await boot();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("signed out")); // a real "no": the memory isn't used
  });

  it("gets a proper session as soon as the connection returns", async () => {
    localStorage.setItem("ih-session", JSON.stringify({ at: Date.now(), user: teacher }));
    const refresh = vi.spyOn(authApi, "refresh").mockRejectedValueOnce(noSignal()).mockResolvedValue({ success: true, data: { user: teacher, accessToken: "fresh" } } as never);
    await boot();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("Ade (offline)"));
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent(/^Ade$/));
    expect(refresh).toHaveBeenCalled();
  });
});
