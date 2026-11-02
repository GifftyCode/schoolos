import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TransportPage from "@/pages/dashboard/TransportPage";
import { transportApi } from "@/api/transportApi";
import * as download from "@/lib/download";
import { violations } from "@/test/axe";
import type { FamilyChild, RouteItem, Trip } from "@/types/transport";

let role = "transport_manager";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Tola", lastName: "Transport", email: "t@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const bus = { id: "v1", registration: "LAG 123 XY", name: "Bus 1", type: "bus", make: "", capacity: 20, status: "active" as const, insuranceExpiry: "2027-05-01", roadworthinessExpiry: "2027-05-01", lastServiceDate: null, nextServiceDue: null, notes: "" };
const route = (over: Partial<RouteItem> = {}): RouteItem => ({
  id: "r1", name: "Lekki", description: "", fee: 60000, active: true, seats: 2, capacity: 20, vehicle: bus, driver: { id: "d1", name: "Mr Segun", phone: "0803 555 0101" }, minder: { id: "m1", name: "Mrs Kemi", phone: "0803 555 0202" },
  stops: [{ id: "s1", name: "Admiralty Way", pickupTime: "06:30", dropoffTime: "15:50" }, { id: "s2", name: "Ikate", pickupTime: "06:45", dropoffTime: "15:35" }], ...over,
});
const roster = [
  { assignmentId: "a1", stopId: "s1", direction: "both" as const, student: { id: "k1", name: "Bola Eze", studentId: "STU-2", className: "Year 7" } },
  { assignmentId: "a2", stopId: "s2", direction: "morning" as const, student: { id: "k2", name: "Ada Eze", studentId: "STU-1", className: "Year 7" } },
];
const trip = (over: Partial<Trip> = {}): Trip => ({
  id: "t1", route: { id: "r1", name: "Lekki" }, date: "2026-11-03", direction: "morning", status: "in_progress", startedAt: "2026-11-03T05:50:00Z", completedAt: null,
  entries: [{ studentId: "k1", name: "Bola Eze", className: "Year 7", stopName: "Admiralty Way", status: "pending", at: null }, { studentId: "k2", name: "Ada Eze", className: "Year 7", stopName: "Ikate", status: "boarded", at: "2026-11-03T05:55:00Z" }], ...over,
});

function renderAt(url = "/dashboard/transport") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><TransportPage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(transportApi, "overview").mockResolvedValue({
    vehicles: 3, routes: 2, seats: 41, expiring: [{ kind: "vehicle", id: "v1", label: "Bus 1 LAG 123 XY", what: "Insurance", date: "2026-11-20", daysLeft: 17 }],
    needsAttention: [{ id: "r9", name: "Ikoyi", missing: ["driver", "minder"] }], today: [{ id: "t1", route: "Lekki", direction: "morning", status: "in_progress", boarded: 1, total: 2 }],
  });
  vi.spyOn(transportApi, "routes").mockResolvedValue([route()]);
  vi.spyOn(transportApi, "route").mockResolvedValue({ route: route(), roster });
  vi.spyOn(transportApi, "vehicles").mockResolvedValue([bus]);
  vi.spyOn(transportApi, "crew").mockResolvedValue([{ id: "d1", name: "Mr Segun", kind: "driver", phone: "0803 555 0101", licenceNumber: "DL1", licenceExpiry: "2027-01-01", status: "active", notes: "" }, { id: "m1", name: "Mrs Kemi", kind: "minder", phone: "0803 555 0202", licenceNumber: "", licenceExpiry: null, status: "active", notes: "" }]);
  vi.spyOn(transportApi, "trip").mockResolvedValue(trip());
});
afterEach(() => { vi.restoreAllMocks(); role = "transport_manager"; });

describe("today", () => {
  it("shows the numbers, routes that aren't set up, renewals and today's trips, and passes axe", async () => {
    renderAt();
    expect(await screen.findByText("41")).toBeInTheDocument();
    expect(screen.getByText(/Ikoyi \(no driver, no minder\)/)).toBeInTheDocument();
    expect(screen.getByText("Insurance")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Lekki, morning/ })).toHaveTextContent("1 of 2");
    expect(await violations()).toEqual([]);
  });
});

describe("routes", () => {
  it("lists routes, then shows stops with the children at each and the seat count", async () => {
    const user = userEvent.setup();
    renderAt("/dashboard/transport?tab=routes");
    await user.click(await screen.findByRole("button", { name: /Lekki/ }));
    const stops = await screen.findByRole("list", { name: "Stops" });
    const first = within(stops).getByText(/1\. Admiralty Way/).closest("li")!;
    expect(first).toHaveTextContent("Bola Eze");
    expect(within(stops).getByText(/2\. Ikate/).closest("li")).toHaveTextContent("Mornings");
    expect(screen.getByRole("status")).toHaveTextContent("2 children of 20 seats · ₦60,000 per term");
    expect(await violations()).toEqual([]);
  });

  it("starts a morning trip and opens its sheet", async () => {
    const user = userEvent.setup();
    const start = vi.spyOn(transportApi, "startTrip").mockResolvedValue({ trip: trip(), resumed: false });
    renderAt("/dashboard/transport?tab=routes&route=r1");
    await user.click(await screen.findByRole("button", { name: /Morning trip/ }));
    await waitFor(() => expect(start).toHaveBeenCalledWith("r1", "morning"));
    expect(await screen.findByText(/morning pick-up/)).toBeInTheDocument();
  });

  it("gives a child a seat, ends one with confirmation, and downloads the pick-up list", async () => {
    const user = userEvent.setup();
    vi.spyOn(transportApi, "findStudents").mockResolvedValue([{ id: "k9", name: "Chi Eze", studentId: "STU-3", className: "Year 7" }]);
    const assign = vi.spyOn(transportApi, "assign").mockResolvedValue({ assignment: { id: "a9" } });
    const endSeat = vi.spyOn(transportApi, "endSeat").mockResolvedValue({} as never);
    const dl = vi.spyOn(download, "downloadFile").mockResolvedValue();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt("/dashboard/transport?tab=routes&route=r1");
    await user.click(await screen.findByRole("button", { name: /Pick-up list/ }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("/transport/routes/r1/manifest.pdf", undefined, "Pick-up-list.pdf"));
    await user.click(screen.getByRole("button", { name: "End Bola Eze's seat" }));
    await waitFor(() => expect(endSeat).toHaveBeenCalledWith("a1"));
    await user.click(screen.getByRole("button", { name: /Give a child a seat/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Find a child"), "chi");
    await user.click(await within(dialog).findByRole("button", { name: /Chi Eze/ }));
    await user.selectOptions(within(dialog).getByLabelText("Stop"), "s2");
    await user.click(within(dialog).getByRole("button", { name: "Give seat" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith({ studentId: "k9", routeId: "r1", stopId: "s2", direction: "both" }));
  });

  it("asks who the seat is for, and shows the server's refusal", async () => {
    const user = userEvent.setup();
    vi.spyOn(transportApi, "assign").mockRejectedValue({ response: { data: { message: "The Lekki bus is full (20 seats)." } }, isAxiosError: true });
    vi.spyOn(transportApi, "findStudents").mockResolvedValue([{ id: "k9", name: "Chi Eze", studentId: "STU-3", className: "" }]);
    renderAt("/dashboard/transport?tab=routes&route=r1");
    await user.click(await screen.findByRole("button", { name: /Give a child a seat/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Give seat" }));
    expect(await within(dialog).findByText("Choose a child.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Find a child"), "chi");
    await user.click(await within(dialog).findByRole("button", { name: /Chi Eze/ }));
    await user.click(within(dialog).getByRole("button", { name: "Give seat" }));
    expect(await within(dialog).findByText(/bus is full/)).toBeInTheDocument();
  });

  it("sends a delay notice to the route's families", async () => {
    const user = userEvent.setup();
    const notice = vi.spyOn(transportApi, "notice").mockResolvedValue({ notified: 2 });
    renderAt("/dashboard/transport?tab=routes&route=r1");
    await user.click(await screen.findByRole("button", { name: /Tell families/ }));
    const dialog = await screen.findByRole("dialog", { name: /Tell the Lekki families/ });
    await user.type(within(dialog).getByLabelText("Message"), "Running 20 minutes late");
    await user.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(notice).toHaveBeenCalledWith("r1", "Running 20 minutes late"));
  });

  it("creates a route with stops in order", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(transportApi, "saveRoute").mockResolvedValue({ route: route() });
    renderAt("/dashboard/transport?tab=routes");
    await user.click(await screen.findByRole("button", { name: /Add a route/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a route" });
    await user.click(within(dialog).getByRole("button", { name: "Save route" }));
    expect(await within(dialog).findByText("Name the route.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Route name/), "Ikoyi");
    await user.type(within(dialog).getByLabelText("Stop 1 name"), "Bar Beach");
    await user.click(within(dialog).getByRole("button", { name: "Add a stop" }));
    await user.type(within(dialog).getByLabelText("Stop 2 name"), "Falomo");
    await user.click(within(dialog).getByRole("button", { name: "Move stop 2 up" }));
    await user.click(within(dialog).getByRole("button", { name: "Save route" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Ikoyi", stops: [expect.objectContaining({ name: "Falomo" }), expect.objectContaining({ name: "Bar Beach" })] })));
  });
});

describe("the trip sheet", () => {
  it("records boarding with one tap per child", async () => {
    const user = userEvent.setup();
    const mark = vi.spyOn(transportApi, "mark").mockResolvedValue(trip());
    renderAt("/dashboard/transport?trip=t1");
    expect(await screen.findByRole("status")).toHaveTextContent("1 of 2 on the bus");
    await user.click(screen.getByRole("button", { name: "Bola Eze boarded" }));
    await waitFor(() => expect(mark).toHaveBeenCalledWith("t1", "k1", "boarded"));
    await user.click(screen.getByRole("button", { name: "Bola Eze not at the stop" }));
    await waitFor(() => expect(mark).toHaveBeenCalledWith("t1", "k1", "absent"));
    expect(await violations()).toEqual([]);
  });

  it("on the afternoon trip boarded children are dropped off at their stop", async () => {
    const user = userEvent.setup();
    vi.spyOn(transportApi, "trip").mockResolvedValue(trip({ direction: "afternoon" }));
    const mark = vi.spyOn(transportApi, "mark").mockResolvedValue(trip());
    renderAt("/dashboard/transport?trip=t1");
    expect(await screen.findByRole("status")).toHaveTextContent("0 of 2 dropped off, 1 still on board");
    await user.click(screen.getByRole("button", { name: "Ada Eze dropped off" }));
    await waitFor(() => expect(mark).toHaveBeenCalledWith("t1", "k2", "dropped"));
  });

  it("finishing with children still on board asks first, then forces if told to", async () => {
    const user = userEvent.setup();
    vi.spyOn(transportApi, "trip").mockResolvedValue(trip({ direction: "afternoon" }));
    const complete = vi.spyOn(transportApi, "complete")
      .mockRejectedValueOnce({ response: { data: { message: "1 child is still marked as on the bus." } }, isAxiosError: true })
      .mockResolvedValueOnce({ trip: trip({ status: "completed" }), stillOnBoard: 1 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt("/dashboard/transport?trip=t1");
    await user.click(await screen.findByRole("button", { name: "Finish trip" }));
    await waitFor(() => expect(complete).toHaveBeenLastCalledWith("t1", true));
    expect(confirm.mock.calls[0]![0]).toMatch(/still marked as on the bus/);
  });

  it("a finished trip is read-only", async () => {
    vi.spyOn(transportApi, "trip").mockResolvedValue(trip({ status: "completed" }));
    renderAt("/dashboard/transport?trip=t1");
    expect(await screen.findByText("Trip finished")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /boarded/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /finish trip/i })).not.toBeInTheDocument();
  });
});

describe("vehicles, people and renewals", () => {
  it("lists vehicles and adds one, showing the server's complaint about a duplicate plate", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(transportApi, "saveVehicle").mockRejectedValue({ response: { data: { message: "A vehicle with that plate number already exists" } }, isAxiosError: true });
    renderAt("/dashboard/transport?tab=vehicles");
    expect(await screen.findByText("LAG 123 XY")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add a vehicle/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a vehicle" });
    await user.type(within(dialog).getByLabelText(/Plate number/), "LAG 123 XY");
    await user.type(within(dialog).getByLabelText(/Seats for children/), "20");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(/already exists/)).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ registration: "LAG 123 XY", capacity: 20 }));
  });

  it("lists drivers and minders with tappable phone numbers", async () => {
    renderAt("/dashboard/transport?tab=people");
    expect(await screen.findByRole("link", { name: "0803 555 0101" })).toHaveAttribute("href", "tel:08035550101");
    expect(screen.getByText("Mrs Kemi")).toBeInTheDocument();
  });

  it("shows what's expiring and how soon", async () => {
    vi.spyOn(transportApi, "compliance").mockResolvedValue([{ kind: "driver", id: "d1", label: "Mr Segun", what: "Driving licence", date: "2026-10-30", daysLeft: -4 }, { kind: "vehicle", id: "v1", label: "Bus 1", what: "Insurance", date: "2026-11-10", daysLeft: 7 }]);
    renderAt("/dashboard/transport?tab=compliance");
    expect(await screen.findByText("Expired 4 days ago")).toBeInTheDocument();
    expect(screen.getByText("In 7 days")).toBeInTheDocument();
  });
});

describe("families", () => {
  const child = (over: Partial<FamilyChild> = {}): FamilyChild => ({
    student: { id: "k2", name: "Ada Eze" },
    route: { name: "Lekki", direction: "both", stop: { name: "Ikate", pickupTime: "06:45", dropoffTime: "15:35" }, vehicle: { registration: "LAG 123 XY", name: "Bus 1" }, driver: { name: "Mr Segun", phone: "0803 555 0101" }, minder: { name: "Mrs Kemi", phone: "0803 555 0202" } },
    today: [{ date: "2026-11-03", direction: "morning", route: "Lekki", stopName: "Ikate", status: "boarded", at: "2026-11-03T05:55:00Z", tripStatus: "in_progress" }], recent: [{ date: "2026-11-02", direction: "afternoon", route: "Lekki", stopName: "Ikate", status: "dropped", at: "2026-11-02T14:40:00Z", tripStatus: "completed" }], ...over,
  });

  it("a parent sees the route, stop, crew with phone links, and today's journey", async () => {
    role = "parent";
    vi.spyOn(transportApi, "mine").mockResolvedValue([child()]);
    renderAt();
    expect(await screen.findByRole("heading", { name: "Ada Eze" })).toBeInTheDocument();
    expect(screen.getByText("Lekki")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /0803 555 0101/ })).toHaveAttribute("href", "tel:08035550101");
    const today = screen.getByRole("list", { name: "Today's journeys for Ada Eze" });
    expect(within(today).getByText("On the bus")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("says so honestly when a child has no seat or no journey yet", async () => {
    role = "student";
    vi.spyOn(transportApi, "mine").mockResolvedValue([child({ route: null, today: [], recent: [] })]);
    const a = renderAt();
    expect(await screen.findByText(/doesn't have a seat on a school bus/)).toBeInTheDocument();
    a.unmount();
    vi.spyOn(transportApi, "mine").mockResolvedValue([child({ today: [], recent: [] })]);
    renderAt();
    expect(await screen.findByText(/No journey recorded yet today/)).toBeInTheDocument();
  });
});
