import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BoardingPage from "@/pages/dashboard/BoardingPage";
import { boardingApi } from "@/api/boardingApi";
import { violations } from "@/test/axe";
import type { Exeat, FamilyChild, House, Roll, RoomView } from "@/types/boarding";

let role = "teacher";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Hope", lastName: "Houseparent", email: "h@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const ada = { id: "k1", name: "Ada Eze", studentId: "STU-1", className: "Year 9", gender: "female" };
const queens: House = { id: "h1", name: "Queen's House", gender: "girls", phone: "0803 555 0199", notes: "", active: true, rooms: 2, beds: 6, occupied: 2, free: 4, away: 1, houseParents: [{ id: "u1", name: "Hope Houseparent" }], rollsToday: [{ session: "lights_out", status: "in_progress" }] };
const exeat = (over: Partial<Exeat> = {}): Exeat => ({
  id: "e1", student: ada, house: { id: "h1", name: "Queen's House" }, type: "weekend", reason: "Family wedding", destination: "Home, Lekki", leaveAt: "2026-11-06T14:00:00Z", returnBy: "2026-11-08T17:00:00Z", status: "pending", overdue: false,
  requestedBy: "Ngozi Eze", decidedBy: null, decisionNote: "", collectedBy: null, outAt: null, returnedAt: null, createdAt: "2026-11-03T09:00:00Z", ...over,
});
const rooms: RoomView[] = [{ id: "r1", name: "Room 1", beds: 2, status: "active", occupants: [{ allocationId: "a1", bed: 1, student: ada, away: false }] }, { id: "r2", name: "Room 2", beds: 4, status: "active", occupants: [] }];
const roll = (over: Partial<Roll> = {}): Roll => ({ id: "ro1", house: "h1", date: "2026-11-03", session: "lights_out", status: "in_progress", completedAt: null, entries: [{ studentId: "k1", name: "Ada Eze", bed: "Room 1, bed 1", status: "pending", at: null }, { studentId: "k2", name: "Bola Eze", bed: "Room 2, bed 1", status: "exeat", at: null }], ...over });

function renderAt(url = "/dashboard/boarding") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><BoardingPage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(boardingApi, "overview").mockResolvedValue({ houses: [queens], pendingExeats: 2, away: 1, overdue: 1, manager: false });
  vi.spyOn(boardingApi, "houses").mockResolvedValue({ houses: [queens], manager: false });
  vi.spyOn(boardingApi, "house").mockResolvedValue({ house: queens, rooms });
  vi.spyOn(boardingApi, "exeats").mockResolvedValue([exeat()]);
});
afterEach(() => { vi.restoreAllMocks(); role = "teacher"; });

describe("overview", () => {
  it("shows beds, who's away, waiting requests and today's roll calls, and passes axe", async () => {
    renderAt();
    expect(await screen.findByRole("button", { name: /Exeat requests waiting\s*2/ })).toBeInTheDocument();
    const house = screen.getByRole("list", { name: "Houses" });
    expect(within(house).getByText("2 of 6 beds in use · 4 free")).toBeInTheDocument();
    expect(within(house).getByText("1 away")).toBeInTheDocument();
    expect(within(house).getByText(/Lights out started/)).toBeInTheDocument();
    expect(screen.getByText("Children overdue back from an exeat")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("says so honestly when you're not a house parent", async () => {
    vi.spyOn(boardingApi, "overview").mockResolvedValue({ houses: [], pendingExeats: 0, away: 0, overdue: 0, manager: false });
    vi.spyOn(boardingApi, "houses").mockResolvedValue({ houses: [], manager: false });
    renderAt();
    expect(await screen.findByText("You aren't a house parent")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("tab")).not.toBeInTheDocument());
  });
});

describe("exeats (house parent)", () => {
  it("approves in one click and declines only with a reason", async () => {
    const user = userEvent.setup();
    const decide = vi.spyOn(boardingApi, "decide").mockResolvedValue({ exeat: exeat({ status: "approved" }) });
    vi.spyOn(window, "prompt").mockReturnValue("Exams next week");
    renderAt("/dashboard/boarding?tab=exeats");
    expect(await screen.findByText(/Weekend to Home, Lekki/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve Ada Eze's exeat" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("e1", { decision: "approve", note: undefined }));
    await user.click(screen.getByRole("button", { name: "Decline Ada Eze's exeat" }));
    await waitFor(() => expect(decide).toHaveBeenLastCalledWith("e1", { decision: "reject", note: "Exams next week" }));
    expect(await violations()).toEqual([]);
  });

  it("signs a child out to someone on the list, and makes you confirm anyone who isn't", async () => {
    const user = userEvent.setup();
    vi.spyOn(boardingApi, "exeats").mockResolvedValue([exeat({ status: "approved" })]);
    const out = vi.spyOn(boardingApi, "signOut")
      .mockRejectedValueOnce({ response: { data: { message: "Mr Unknown isn't one of this child's guardians or on their authorised pick-up list. Check who they are." } }, isAxiosError: true })
      .mockResolvedValueOnce({ exeat: exeat({ status: "out" }) });
    renderAt("/dashboard/boarding?tab=exeats");
    await user.click(await screen.findByRole("button", { name: "Sign out Ada Eze" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign out Ada Eze" });
    await user.click(within(dialog).getByRole("button", { name: "Sign out" }));
    expect(await within(dialog).findByText("Who is collecting them?")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Collected by/), "Mr Unknown");
    await user.click(within(dialog).getByRole("button", { name: "Sign out" }));
    expect(await within(dialog).findByText("Not on the list")).toBeInTheDocument();
    expect(out).toHaveBeenLastCalledWith("e1", { name: "Mr Unknown", relationship: undefined, phone: undefined, confirmUnlisted: undefined });
    await user.click(within(dialog).getByRole("button", { name: /I've checked: sign out anyway/ }));
    await waitFor(() => expect(out).toHaveBeenLastCalledWith("e1", expect.objectContaining({ name: "Mr Unknown", confirmUnlisted: true })));
  });

  it("signs a returning child back in, and flags those overdue", async () => {
    const user = userEvent.setup();
    vi.spyOn(boardingApi, "exeats").mockResolvedValue([exeat({ status: "out", overdue: true })]);
    const back = vi.spyOn(boardingApi, "signIn").mockResolvedValue({ exeat: exeat({ status: "returned" }) });
    renderAt("/dashboard/boarding?tab=exeats");
    const list = await screen.findByRole("list", { name: "Exeats" });
    expect(within(list).getByText("Overdue back")).toBeInTheDocument();
    await user.click(within(list).getByRole("button", { name: "Sign in Ada Eze" }));
    await waitFor(() => expect(back).toHaveBeenCalledWith("e1"));
  });

  it("filters by status through the server", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(boardingApi, "exeats");
    renderAt("/dashboard/boarding?tab=exeats");
    await screen.findByText(/Weekend to Home/);
    await user.selectOptions(screen.getByLabelText("Show"), "overdue");
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ status: "overdue", house: undefined }));
  });
});

describe("roll call", () => {
  it("starts a roll, marks each child, and tells you before finishing with some unchecked", async () => {
    const user = userEvent.setup();
    const start = vi.spyOn(boardingApi, "startRoll").mockResolvedValue({ roll: roll(), resumed: false });
    vi.spyOn(boardingApi, "roll").mockResolvedValue(roll());
    const mark = vi.spyOn(boardingApi, "markRoll").mockResolvedValue(roll());
    const finish = vi.spyOn(boardingApi, "finishRoll")
      .mockRejectedValueOnce({ response: { data: { message: "1 student hasn't been checked yet. Check them, or finish anyway if you must." } }, isAxiosError: true })
      .mockResolvedValueOnce({ roll: roll({ status: "completed" }), unchecked: 1 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt("/dashboard/boarding?tab=roll");
    await user.click(await screen.findByRole("button", { name: /Start or resume/ }));
    await waitFor(() => expect(start).toHaveBeenCalledWith("h1", "lights_out"));
    expect(await screen.findByRole("status")).toHaveTextContent("1 of 2 checked"); // Bola is on exeat, already accounted for
    expect(screen.getByText("On exeat")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ada Eze present" }));
    await waitFor(() => expect(mark).toHaveBeenCalledWith("ro1", "k1", "present"));
    await user.click(screen.getByRole("button", { name: "Ada Eze not found" }));
    await waitFor(() => expect(mark).toHaveBeenLastCalledWith("ro1", "k1", "absent"));
    await user.click(screen.getByRole("button", { name: "Finish roll call" }));
    await waitFor(() => expect(finish).toHaveBeenLastCalledWith("ro1", true));
    expect(confirm.mock.calls[0]![0]).toMatch(/hasn't been checked yet/);
    expect(await violations()).toEqual([]);
  });
});

describe("visitors", () => {
  it("signs a visitor in, and asks you to confirm someone who isn't on the list", async () => {
    const user = userEvent.setup();
    vi.spyOn(boardingApi, "visitors").mockResolvedValue([{ id: "v1", student: ada, visitorName: "Ngozi Eze", relationship: "Mother", phone: "", onList: true, notes: "", arrivedAt: "2026-11-03T10:00:00Z", leftAt: null }]);
    const add = vi.spyOn(boardingApi, "addVisitor")
      .mockRejectedValueOnce({ response: { data: { message: "Mr Unknown isn't one of this child's guardians or on their authorised list." } }, isAxiosError: true })
      .mockResolvedValueOnce({ visitor: {} as never });
    renderAt("/dashboard/boarding?tab=visitors");
    expect(await screen.findByRole("button", { name: "Sign out Ngozi Eze" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Sign in a visitor/ }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in a visitor" });
    await user.selectOptions(await within(dialog).findByLabelText("Visiting"), "k1");
    await user.type(within(dialog).getByLabelText(/Visitor's name/), "Mr Unknown");
    await user.click(within(dialog).getByRole("button", { name: "Sign in" }));
    expect(await within(dialog).findByText(/The family will be told/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /I've checked: let them in/ }));
    await waitFor(() => expect(add).toHaveBeenLastCalledWith("h1", expect.objectContaining({ visitorName: "Mr Unknown", confirmUnlisted: true })));
  });
});

describe("houses and beds (managers)", () => {
  beforeEach(() => { role = "admin"; vi.spyOn(boardingApi, "houses").mockResolvedValue({ houses: [queens], manager: true }); });

  it("shows rooms with who sleeps in each, and gives a student a bed", async () => {
    const user = userEvent.setup();
    vi.spyOn(boardingApi, "findStudents").mockResolvedValue([{ ...ada, id: "k9", name: "Bola Eze", boardingStatus: "day" }]);
    const alloc = vi.spyOn(boardingApi, "allocate").mockResolvedValue({ allocation: { id: "a9", bed: 1 } });
    renderAt("/dashboard/boarding?tab=houses&house=h1");
    const list = await screen.findByRole("list", { name: "Rooms" });
    expect(within(list).getByText("Ada Eze")).toBeInTheDocument();
    await user.click(within(list).getByRole("button", { name: "Give a bed in Room 2" }));
    const dialog = await screen.findByRole("dialog", { name: /Give a bed in Room 2/ });
    await user.click(within(dialog).getByRole("button", { name: "Give bed" }));
    expect(await within(dialog).findByText("Choose a student.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Find a student"), "bola");
    await user.click(await within(dialog).findByRole("button", { name: /Bola Eze/ }));
    await user.click(within(dialog).getByRole("button", { name: "Give bed" }));
    await waitFor(() => expect(alloc).toHaveBeenCalledWith({ studentId: "k9", roomId: "r2" }));
    expect(await violations()).toEqual([]);
  });

  it("moves a student, and gives up a bed after confirming", async () => {
    const user = userEvent.setup();
    const move = vi.spyOn(boardingApi, "moveBed").mockResolvedValue({ allocation: { id: "a2", bed: 2 } });
    const end = vi.spyOn(boardingApi, "endBed").mockResolvedValue({} as never);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt("/dashboard/boarding?tab=houses&house=h1");
    await user.click(await screen.findByRole("button", { name: "Move Ada Eze" }));
    const dialog = await screen.findByRole("dialog", { name: "Move Ada Eze" });
    await user.selectOptions(within(dialog).getByLabelText("New room"), "r2");
    await user.click(within(dialog).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(move).toHaveBeenCalledWith("a1", { roomId: "r2" }));
    await user.click(screen.getByRole("button", { name: "Give up Ada Eze's bed" }));
    await waitFor(() => expect(end).toHaveBeenCalledWith("a1"));
  });

  it("adds a house, and a run of rooms named with a prefix", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(boardingApi, "saveHouse").mockResolvedValue({ house: queens });
    const add = vi.spyOn(boardingApi, "addRooms").mockResolvedValue({ house: queens });
    renderAt("/dashboard/boarding?tab=houses");
    await user.click(await screen.findByRole("button", { name: /Add a house/ }));
    const h = await screen.findByRole("dialog", { name: "Add a boarding house" });
    await user.type(within(h).getByLabelText(/Name/), "King's House");
    await user.selectOptions(within(h).getByLabelText("Who lives here"), "boys");
    await user.click(within(h).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "King's House", gender: "boys" })));
    await user.click(await screen.findByRole("button", { name: /Queen's House/ }));
    await user.click(await screen.findByRole("button", { name: /Add rooms/ }));
    const r = await screen.findByRole("dialog", { name: "Add rooms" });
    await user.type(within(r).getByLabelText(/How many rooms/), "3");
    await user.click(within(r).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith("h1", [{ name: "Room 1", beds: 4 }, { name: "Room 2", beds: 4 }, { name: "Room 3", beds: 4 }]));
  });
});

describe("a parent's view", () => {
  const child = (over: Partial<FamilyChild> = {}): FamilyChild => ({
    student: { id: "k1", name: "Ada Eze" }, boarder: true, house: { name: "Queen's House", phone: "0803 555 0199" }, room: "Room 1", bed: 1,
    houseParents: [{ name: "Hope Houseparent", phone: "0803 555 0101" }], exeats: [exeat({ status: "approved" })], lastRoll: { date: "2026-11-02", session: "lights_out", status: "present" }, ...over,
  });
  beforeEach(() => { role = "parent"; });

  it("shows where the child sleeps, who to call and the last roll call", async () => {
    vi.spyOn(boardingApi, "mine").mockResolvedValue([child()]);
    renderAt();
    const section = await screen.findByRole("region", { name: "Ada Eze" });
    expect(within(section).getByText("Room 1, bed 1")).toBeInTheDocument();
    expect(within(section).getByRole("link", { name: /0803 555 0101/ })).toHaveAttribute("href", "tel:08035550101");
    expect(within(section).getByText("Present")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("requests an exeat, checking the times first, and can cancel a waiting one", async () => {
    const user = userEvent.setup();
    vi.spyOn(boardingApi, "mine").mockResolvedValue([child()]);
    const req = vi.spyOn(boardingApi, "requestExeat").mockResolvedValue({ exeat: exeat() });
    const cancel = vi.spyOn(boardingApi, "cancelExeat").mockResolvedValue({ exeat: exeat({ status: "cancelled" }) });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt();
    await user.click(await screen.findByRole("button", { name: "Request an exeat" }));
    const dialog = await screen.findByRole("dialog", { name: "Exeat for Ada Eze" });
    fireInput(within(dialog).getByLabelText("Back by"), "2020-01-01T10:00");
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    expect(await within(dialog).findByText("They need to be back after they leave.")).toBeInTheDocument();
    expect(req).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText("Where will they be?"), "Home");
    fireInput(within(dialog).getByLabelText("Back by"), "2099-01-01T10:00");
    fireInput(within(dialog).getByLabelText("Leaving"), "2098-12-30T10:00");
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(req).toHaveBeenCalledWith(expect.objectContaining({ studentId: "k1", type: "weekend", destination: "Home" })));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("e1"));
  });

  it("is honest about a child who isn't a boarder", async () => {
    vi.spyOn(boardingApi, "mine").mockResolvedValue([{ student: { id: "k3", name: "Chi Eze" }, boarder: false }]);
    renderAt();
    expect(await screen.findByText(/isn't a boarder/)).toBeInTheDocument();
  });
});

function fireInput(el: HTMLElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
