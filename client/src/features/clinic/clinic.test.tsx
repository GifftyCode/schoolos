import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ClinicPage from "@/pages/dashboard/ClinicPage";
import HealthPage from "@/pages/dashboard/HealthPage";
import { clinicApi } from "@/api/clinicApi";
import { violations } from "@/test/axe";
import type { StockItem, StudentHit, StudentSummary, Visit } from "@/types/clinic";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Nkechi", lastName: "Nurse", email: "n@x.ng", role: "nurse", isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const ada: StudentHit = { id: "k1", name: "Ada Eze", studentId: "STU-1", className: "Year 7", allergies: "Peanuts (severe)", conditions: "Asthma", medications: "Ventolin inhaler" };
const bola: StudentHit = { id: "k2", name: "Bola Eze", studentId: "STU-2", className: "Year 7", allergies: "", conditions: "", medications: "" };
const visit = (over: Partial<Visit> = {}): Visit => ({
  _id: "v1", visitedAt: "2026-11-03T09:30:00Z", complaint: "Headache", symptoms: "", temperature: 36.8, pulse: null, assessment: "", treatment: "Water and rest", medications: [], outcome: "returned_to_class",
  followUpDate: null, parentNotifiedAt: null, editedAt: null, student: { id: "k1", name: "Ada Eze", studentId: "STU-1", className: "Year 7" }, recordedBy: "Nkechi Nurse", ...over,
});
const para: StockItem = { id: "p1", name: "Paracetamol 500mg", unit: "tablets", quantity: 18, reorderLevel: 5, expiryDate: "2027-06-01", batch: "B1", notes: "", low: false, expired: false };
const summary: StudentSummary = {
  student: { ...ada, dateOfBirth: "2013-01-01", gender: "female", bloodGroup: "O+", genotype: "AS", dietaryNotes: "", doctorName: "Dr Bello", doctorPhone: "0801 111 2222" },
  contacts: [{ name: "Ngozi Eze", relationship: "Mother", phone: "0803 123 4567" }], pickup: [{ name: "Aunty Bisi", relationship: "Aunt" }], visits: [visit()], immunisations: [{ _id: "i1", vaccine: "Measles", dose: "2", dateGiven: "2025-03-14", batch: "B9" }],
};

function renderAt(url = "/dashboard/clinic", Page = ClinicPage) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><Page /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(clinicApi, "visits").mockResolvedValue({ items: [visit(), visit({ _id: "v2", complaint: "Vomiting", outcome: "sent_home", student: { id: "k2", name: "Bola Eze", studentId: "STU-2", className: "Year 7" } })], total: 2, page: 1 });
  vi.spyOn(clinicApi, "findStudents").mockResolvedValue([ada, bola]);
  vi.spyOn(clinicApi, "stock").mockResolvedValue({ items: [para], alerts: [] });
  vi.spyOn(clinicApi, "student").mockResolvedValue(summary);
});
afterEach(() => vi.restoreAllMocks());

describe("visits", () => {
  it("lists today's visits with outcome and passes axe", async () => {
    renderAt();
    const first = await screen.findByRole("button", { name: "Ada Eze, Headache" });
    expect(first).toHaveTextContent("36.8°C");
    expect(screen.getByRole("button", { name: "Bola Eze, Vomiting" })).toHaveTextContent("Sent home");
    expect(screen.getByRole("status")).toHaveTextContent("2 visits");
    expect(await violations()).toEqual([]);
  });

  it("looks up a child by name and opens their file with allergies, contacts, vaccines and visits", async () => {
    const user = userEvent.setup();
    renderAt();
    await user.type(await screen.findByLabelText("Look up a child"), "ada");
    await user.click(await screen.findByRole("button", { name: /Ada Eze\s+STU-1/ }));
    const dialog = await screen.findByRole("dialog", { name: "Ada Eze" });
    expect(within(dialog).getByRole("note")).toHaveTextContent("Allergies: Peanuts (severe)");
    expect(within(dialog).getByRole("link", { name: /0803 123 4567/ })).toHaveAttribute("href", "tel:08031234567");
    expect(within(dialog).getByText(/Authorised to collect: Aunty Bisi \(Aunt\)/)).toBeInTheDocument();
    expect(within(within(dialog).getByRole("list", { name: "Vaccinations" })).getByText(/Measles \(dose 2\)/)).toBeInTheDocument();
    expect(within(dialog).getByRole("list", { name: "Past visits" })).toHaveTextContent("Headache");
    expect(await violations()).toEqual([]);
  });

  it("records a visit, warning about allergies before anything else, and giving medicine from stock", async () => {
    const user = userEvent.setup();
    const record = vi.spyOn(clinicApi, "record").mockResolvedValue({ visit: visit({ parentNotifiedAt: "2026-11-03T09:31:00Z" }) });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Record a visit/ }));
    const dialog = await screen.findByRole("dialog", { name: "Record a sick bay visit" });
    await user.type(within(dialog).getByLabelText("Find the child"), "ada");
    await user.click(await within(dialog).findByRole("button", { name: /Ada Eze/ }));
    expect(within(dialog).getByText("Check before treating")).toBeInTheDocument();
    expect(within(dialog).getByText(/Allergies: Peanuts/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/What's the problem/), "Headache");
    await user.selectOptions(within(dialog).getByLabelText(/What happened next/), "rested");
    await user.type(within(dialog).getByLabelText(/Temperature/), "38.4");
    await user.click(within(dialog).getByRole("button", { name: /Add medicine/ }));
    await user.selectOptions(within(dialog).getByLabelText("Medicine 1 from stock"), "p1");
    expect(within(dialog).getByLabelText("Medicine 1 name")).toHaveValue("Paracetamol 500mg");
    await user.type(within(dialog).getByLabelText("Medicine 1 dose"), "1 tablet");
    await user.type(within(dialog).getByLabelText("Medicine 1 quantity"), "1");
    await user.click(within(dialog).getByRole("button", { name: "Save visit" }));
    await waitFor(() => expect(record).toHaveBeenCalledWith(expect.objectContaining({
      studentId: "k1", complaint: "Headache", outcome: "rested", temperature: 38.4,
      medications: [{ name: "Paracetamol 500mg", dose: "1 tablet", stockItem: "p1", quantity: 1 }],
    })));
  });

  it("insists on a child, a problem and an outcome, and shows the server's refusal (e.g. not enough stock)", async () => {
    const user = userEvent.setup();
    const record = vi.spyOn(clinicApi, "record").mockRejectedValue({ response: { data: { message: "Only 1 tablets of Paracetamol left, not 5." } }, isAxiosError: true });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Record a visit/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Save visit" }));
    expect(await within(dialog).findByText("Choose the child first.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Find the child"), "bola");
    await user.click(await within(dialog).findByRole("button", { name: /Bola Eze/ }));
    expect(within(dialog).queryByText("Check before treating")).not.toBeInTheDocument(); // no flags for this child
    await user.click(within(dialog).getByRole("button", { name: "Save visit" }));
    expect(await within(dialog).findByText("What was the problem?")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/What's the problem/), "Cut knee");
    await user.click(within(dialog).getByRole("button", { name: "Save visit" }));
    expect(await within(dialog).findByText("Say what happened next.")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/What happened next/), "returned_to_class");
    await user.click(within(dialog).getByRole("button", { name: "Save visit" }));
    expect(await within(dialog).findByText(/Only 1 tablets/)).toBeInTheDocument();
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("starts from a child's file with that child already chosen", async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole("button", { name: "Ada Eze, Headache" }));
    await user.click(await within(await screen.findByRole("dialog", { name: "Ada Eze" })).findByRole("button", { name: "Record a visit" }));
    const dialog = await screen.findByRole("dialog", { name: "Record a sick bay visit" });
    expect(within(dialog).getByText("Check before treating")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Find the child")).not.toBeInTheDocument();
  });

  it("records a vaccination from the child's file, and asks before removing one", async () => {
    const user = userEvent.setup();
    const add = vi.spyOn(clinicApi, "addVaccine").mockResolvedValue({ id: "i2" });
    const remove = vi.spyOn(clinicApi, "removeVaccine").mockResolvedValue({} as never);
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderAt();
    await user.click(await screen.findByRole("button", { name: "Ada Eze, Headache" }));
    const dialog = await screen.findByRole("dialog", { name: "Ada Eze" });
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    expect(await within(dialog).findByText("Which vaccine?")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Vaccine"), "Typhoid");
    await user.type(within(dialog).getByLabelText("Date given"), "2026-10-01");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith("k1", { vaccine: "Typhoid", dose: undefined, dateGiven: "2026-10-01" }));
    await user.click(within(dialog).getByRole("button", { name: "Remove Measles vaccination" }));
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Remove Measles vaccination" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("i1"));
  });
});

describe("medicine stock", () => {
  it("shows quantities, flags low and expired stock, and warns at the top", async () => {
    vi.spyOn(clinicApi, "stock").mockResolvedValue({
      items: [para, { ...para, id: "p2", name: "Ibuprofen", quantity: 2, low: true }, { ...para, id: "p3", name: "Old syrup", expired: true, expiryDate: "2026-09-01" }],
      alerts: [{ id: "p2", name: "Ibuprofen", kind: "low", quantity: 2, unit: "tablets", reorderLevel: 5 }, { id: "p3", name: "Old syrup", kind: "expiry", daysLeft: -63 }],
    });
    renderAt("/dashboard/clinic?tab=stock");
    expect(await screen.findByText(/Ibuprofen is low \(2 tablets\); Old syrup has expired/)).toBeInTheDocument();
    expect(screen.getAllByText("Low")).toHaveLength(1);
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("adds a medicine and adjusts a count, requiring a reason", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(clinicApi, "saveStock").mockResolvedValue({ item: para });
    const adjust = vi.spyOn(clinicApi, "adjustStock").mockResolvedValue({ item: para });
    renderAt("/dashboard/clinic?tab=stock");
    await user.click(await screen.findByRole("button", { name: /Add a medicine/ }));
    const add = await screen.findByRole("dialog", { name: /Add a medicine/ });
    await user.type(within(add).getByLabelText(/Name/), "Plasters");
    await user.type(within(add).getByLabelText("Quantity in stock"), "50");
    await user.click(within(add).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Plasters", quantity: 50 })));
    await user.click(await screen.findByRole("button", { name: "Adjust stock of Paracetamol 500mg" }));
    const dialog = await screen.findByRole("dialog", { name: /Adjust Paracetamol/ });
    await user.type(within(dialog).getByLabelText("Change"), "-3");
    await user.click(within(dialog).getByRole("button", { name: "Update stock" }));
    expect(await within(dialog).findByText(/Say why/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Reason"), "Spilled");
    await user.click(within(dialog).getByRole("button", { name: "Update stock" }));
    await waitFor(() => expect(adjust).toHaveBeenCalledWith("p1", -3, "Spilled"));
  });
});

describe("patterns", () => {
  it("shows counts, common problems and children who keep coming back", async () => {
    vi.spyOn(clinicApi, "stats").mockResolvedValue({
      days: 14, today: 4, perDay: [{ date: "2026-11-02", visits: 3 }, { date: "2026-11-03", visits: 4 }], complaints: [{ complaint: "headache", visits: 5 }, { complaint: "stomach ache", visits: 2 }],
      outcomes: { returned_to_class: 5, sent_home: 2 }, frequentVisitors: [{ student: { id: "k1", name: "Ada Eze", studentId: "STU-1", className: "Year 7" }, visits: 3 }],
    });
    renderAt("/dashboard/clinic?tab=patterns");
    expect(await screen.findByText("Most common problems")).toBeInTheDocument();
    expect(screen.getByText("headache")).toBeInTheDocument();
    expect(screen.getByText("3 visits")).toBeInTheDocument();
    expect(screen.getByText(/Back to class 5 · Sent home 2/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
});

describe("a parent's health page", () => {
  it("shows treatment for their children, without private notes, and says so when there's nothing", async () => {
    vi.spyOn(clinicApi, "mine").mockResolvedValue([
      { student: { id: "k1", name: "Ada Eze" }, visits: [visit({ medications: [{ name: "Paracetamol", dose: "1 tablet", quantity: null }], followUpDate: "2026-11-10" })], immunisations: [{ _id: "i1", vaccine: "Measles", dose: "2", dateGiven: "2025-03-14" }] },
      { student: { id: "k2", name: "Bola Eze" }, visits: [], immunisations: [] },
    ]);
    renderAt("/dashboard/health", HealthPage);
    const ada = await screen.findByRole("region", { name: "Ada Eze" });
    expect(within(ada).getByText("Given: Paracetamol 1 tablet")).toBeInTheDocument();
    expect(within(ada).getByText(/Follow-up:/)).toBeInTheDocument();
    expect(within(ada).getByText(/Measles \(dose 2\)/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Bola Eze" })).getByText(/No visits to the sick bay/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
});
