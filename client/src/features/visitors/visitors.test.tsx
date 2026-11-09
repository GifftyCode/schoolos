import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { violations } from "@/test/axe";
import type { Desk, Visit } from "@/types/visitors";

const api = vi.hoisted(() => ({ desk: vi.fn(), log: vi.fn(), mine: vi.fn(), hosts: vi.fn(), students: vi.fn(), collectors: vi.fn(), expect: vi.fn(), checkIn: vi.fn(), checkOut: vi.fn(), deny: vi.fn(), cancel: vi.fn(), purge: vi.fn() }));
vi.mock("@/api/visitorApi", () => ({ visitorApi: api }));
vi.mock("@/lib/csv", () => ({ buildCsv: (r: unknown[][]) => String(r.length), downloadText: vi.fn() }));

import { GateDesk } from "./GateDesk";
import { MyVisitors } from "./MyVisitors";

const visit = (over: Partial<Visit> = {}): Visit => ({
  _id: "v1", badge: "V-0001", name: "Mr Obi", phone: "", organisation: "Acme", purpose: "meeting", status: "on_site", host: { id: "h1", name: "Ade Tutor" }, student: null, collectorVerified: null, collectorRelationship: "",
  vehiclePlate: "ABC 123", idType: "none", idLast4: "", notes: "", expectedAt: null, checkedInAt: new Date().toISOString(), checkedOutAt: null, deniedReason: "", stale: false, ...over,
});
const desk = (over: Partial<Desk> = {}): Desk => ({ onSite: [], expected: [], leftToday: 0, ...over });
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><main>{ui}</main></QueryClientProvider>);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); api.hosts.mockResolvedValue([]); api.students.mockResolvedValue([]); });

describe("the gate desk", () => {
  it("shows who is here, flags collectors who aren't on the list, and signs someone out", async () => {
    api.desk.mockResolvedValue(desk({ onSite: [visit(), visit({ _id: "v2", badge: "V-0002", name: "Stranger", purpose: "collect_student", student: { id: "s1", name: "Ada Eze" }, collectorVerified: false, host: null })], leftToday: 3 }));
    api.checkOut.mockResolvedValue({ visitor: visit({ status: "left" }) });
    const user = userEvent.setup();
    wrap(<GateDesk />);
    expect(await screen.findByText("Mr Obi")).toBeInTheDocument();
    expect(screen.getByText("Not on the list")).toBeInTheDocument();
    expect(screen.getByText("V-0001")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    await user.click(screen.getAllByRole("button", { name: "Sign visitor out" })[0]!);
    await waitFor(() => expect(api.checkOut).toHaveBeenCalledWith("v1"));
  });

  it("signs in an expected visitor, using their record", async () => {
    api.desk.mockResolvedValue(desk({ expected: [visit({ _id: "e1", status: "expected", name: "Mrs Bello", host: { id: "h1", name: "Ade Tutor" }, checkedInAt: null, expectedAt: new Date().toISOString() })] }));
    api.checkIn.mockResolvedValue({ visitor: visit({ badge: "V-0009" }) });
    const user = userEvent.setup();
    wrap(<GateDesk />);
    await user.click(await screen.findByRole("tab", { name: "Expected today" }));
    await user.click(await screen.findByRole("button", { name: "Sign visitor in" }));
    expect(await screen.findByDisplayValue("Mrs Bello")).toBeInTheDocument(); // prefilled
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Sign visitor in" }));
    await waitFor(() => expect(api.checkIn).toHaveBeenCalledWith(expect.objectContaining({ visitorId: "e1", name: "Mrs Bello", purpose: "meeting", hostId: "h1" })));
  });

  it("turns an expected visitor away with a reason", async () => {
    api.desk.mockResolvedValue(desk({ expected: [visit({ _id: "e1", status: "expected", checkedInAt: null, expectedAt: new Date().toISOString() })] }));
    api.deny.mockResolvedValue(null);
    vi.spyOn(window, "prompt").mockReturnValue("Not on the approved list");
    const user = userEvent.setup();
    wrap(<GateDesk />);
    await user.click(await screen.findByRole("tab", { name: "Expected today" }));
    await user.click(await screen.findByRole("button", { name: "Turn away" }));
    await waitFor(() => expect(api.deny).toHaveBeenCalledWith("e1", "Not on the approved list"));
  });

  it("signs in a walk-in: needs a name, then sends the details", async () => {
    api.desk.mockResolvedValue(desk());
    api.checkIn.mockResolvedValue({ visitor: visit() });
    const user = userEvent.setup();
    wrap(<GateDesk />);
    await user.click(await screen.findByRole("button", { name: "Sign in a visitor" }));
    const dialog = await screen.findByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: "Sign visitor in" });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Visitor's name"), "Mr Obi");
    await user.type(within(dialog).getByLabelText("Vehicle plate (optional)"), "KJA 1");
    await user.click(submit);
    await waitFor(() => expect(api.checkIn).toHaveBeenCalledWith(expect.objectContaining({ name: "Mr Obi", purpose: "meeting", vehiclePlate: "KJA 1" })));
  });
});

describe("collecting a student", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    api.desk.mockResolvedValue(desk());
    api.students.mockResolvedValue([{ id: "s1", name: "Ada Eze", studentId: "STU-1", className: "Year 7" }]);
    api.collectors.mockResolvedValue({ student: { id: "s1", name: "Ada Eze", className: "Year 7" }, people: [{ key: "g:1", name: "Ngozi Eze", relationship: "Mother", phone: "0803", source: "guardian" }, { key: "p:0", name: "Aunty Ife", relationship: "Aunt", phone: "", source: "named" }] });
    wrap(<GateDesk />);
    await user.click(await screen.findByRole("button", { name: "Sign in a visitor" }));
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Why are they here?"), "collect_student");
    await user.type(within(dialog).getByLabelText("Find the student"), "Ada");
    await user.click(await within(dialog).findByRole("button", { name: /Ada Eze/ }));
    return dialog;
  };

  it("picks the child, then an authorised person, and sends the choice", async () => {
    api.checkIn.mockResolvedValue({ visitor: visit({ purpose: "collect_student" }) });
    const user = userEvent.setup();
    const dialog = await open(user);
    await user.click(await within(dialog).findByLabelText(/Aunty Ife/));
    await user.click(within(dialog).getByRole("button", { name: "Sign visitor in" }));
    await waitFor(() => expect(api.checkIn).toHaveBeenCalledWith(expect.objectContaining({ purpose: "collect_student", studentId: "s1", collectorKey: "p:0", override: false })));
  });

  it("someone not on the list gets a warning, is refused first, and signs in only after confirming", async () => {
    api.checkIn.mockRejectedValueOnce({ response: { data: { message: "That person isn't on this student's authorised list. Contact a parent, or confirm to continue anyway." } }, isAxiosError: true });
    api.checkIn.mockResolvedValueOnce({ visitor: visit({ purpose: "collect_student", collectorVerified: false }) });
    const user = userEvent.setup();
    const dialog = await open(user);
    await user.click(await within(dialog).findByLabelText(/Someone else/));
    expect(within(dialog).getByText(/Call a parent to confirm/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Visitor's name"), "Stranger Danger");
    await user.click(within(dialog).getByRole("button", { name: "Sign visitor in" }));
    expect(await within(dialog).findByText(/isn't on this student's authorised list/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sign in anyway" }));
    await waitFor(() => expect(api.checkIn).toHaveBeenCalledTimes(2));
    expect(api.checkIn.mock.calls[0]![0].override).toBe(false);
    expect(api.checkIn.mock.calls[1]![0]).toMatchObject({ name: "Stranger Danger", override: true });
    expect(api.checkIn.mock.calls[1]![0].collectorKey).toBeUndefined();
  });
});

describe("a member of staff", () => {
  it("tells the gate to expect someone, sees arrivals, and can cancel an expected visit", async () => {
    api.mine.mockResolvedValue([visit({ _id: "m1", status: "on_site" }), visit({ _id: "m2", status: "expected", name: "Mrs Bello", checkedInAt: null, expectedAt: new Date(Date.now() + 3_600_000).toISOString() })]);
    api.expect.mockResolvedValue({ id: "n" });
    api.cancel.mockResolvedValue(null);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    wrap(<MyVisitors />);
    expect(await screen.findByText("Here now")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith("m2"));
    await user.click(screen.getByRole("button", { name: "Expect a visitor" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Visitor's name"), "Mr Okoro");
    await user.click(within(dialog).getByRole("button", { name: "Tell the gate" }));
    await waitFor(() => expect(api.expect).toHaveBeenCalled());
  });
});
