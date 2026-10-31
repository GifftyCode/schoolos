import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StudentProfileView } from "./StudentProfileView";
import { studentProfileApi, type ProfileAccess, type StudentProfile } from "./api";
import ChildrenPage from "@/pages/dashboard/ChildrenPage";
import { violations } from "@/test/axe";

const NONE: ProfileAccess = { health: false, behaviour: false, documents: false, fees: false, family: false, canEditHealth: false, canRecordBehaviour: false, canManageDocuments: false, familyView: false };
const profile = (access: Partial<ProfileAccess>, over: Partial<StudentProfile> = {}): StudentProfile => ({
  student: {
    _id: "s1", studentId: "STU-0001", name: "Ọlámidé Eze", firstName: "Ọlámidé", lastName: "Eze", avatarUrl: null, gender: "female",
    dateOfBirth: "2013-03-15", age: 13, nationality: "Nigerian", yearGroup: "Year 7", boardingStatus: "day", status: "active", admissionDate: "2025-09-08",
    class: { _id: "c1", name: "Year 7 Gold", teacher: "Ade Teacher" },
  },
  access: { ...NONE, ...access },
  alerts: access.health ? [{ kind: "allergy", text: "Peanuts" }, { kind: "condition", text: "Sickle cell (genotype SS)" }] : [],
  health: access.health ? {
    bloodGroup: "O+", genotype: "SS", allergies: "Peanuts", conditions: "Asthma", medications: "", dietaryNotes: "", doctorName: "Dr Bello", doctorPhone: "08011112222",
    emergencyContactName: "Ngozi Eze", emergencyContactPhone: "08031234567", authorisedPickup: [{ name: "Uncle Tunde", relationship: "Uncle" }], updatedAt: "2026-10-01T10:00:00Z",
  } : null,
  guardians: access.family ? [{ _id: "p1", name: "Ngozi Eze", relationship: "Mother", isPrimary: true, email: "ngozi@example.com", phone: "08031234567" }] : [],
  siblings: access.family ? [{ _id: "s2", studentId: "STU-0002", name: "Chidi Eze", className: "Year 8 Blue", status: "active" }] : [],
  overview: {
    attendance: { total: 20, present: 18, late: 1, absent: 1, excused: 0, rate: 95 },
    term: { label: "2026/2027, Term 1", overallAverage: 72.5, overallGrade: { grade: "B2", remark: "Very Good" }, position: 3, classSize: 30, rankedStudents: 29, subjects: [{ name: "Mathematics", average: 80, grade: { grade: "A1", remark: null } }] },
    behaviour: access.behaviour ? { merits: 5, concerns: 2, net: 3, recent: [{ _id: "b1", kind: "merit", category: "kindness", points: 3, description: "Helped a new student settle in", date: "2026-10-20", recordedBy: "Ade Teacher" }] } : null,
    fees: access.fees ? { currency: "NGN", outstanding: 300000 } : null,
    documentsCount: access.documents ? 2 : null,
  },
  ...over,
});

function renderView(p: StudentProfile, props: { mine?: boolean } = {}) {
  vi.spyOn(studentProfileApi, "profile").mockResolvedValue(p);
  vi.spyOn(studentProfileApi, "myProfile").mockResolvedValue(p);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter><main><StudentProfileView studentId="s1" {...props} /></main></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => vi.restoreAllMocks());

const TEACHER = { health: true, behaviour: true, family: true, canRecordBehaviour: true };
const PARENT = { health: true, behaviour: true, documents: true, fees: true, family: true, canEditHealth: true, familyView: true };

describe("who sees which tabs", () => {
  it("gives teachers medical alerts, behaviour and family — but no documents or fees", async () => {
    renderView(profile(TEACHER));
    expect(await screen.findByRole("heading", { name: "Ọlámidé Eze" })).toBeInTheDocument();
    const alerts = screen.getByRole("note", { name: "Medical alerts" });
    expect(alerts).toHaveTextContent("Peanuts");
    expect(alerts).toHaveTextContent("Sickle cell (genotype SS)");
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Overview", "Health & contacts", "Behaviour", "Family"]);
    expect(screen.queryByText("Fees outstanding")).not.toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("gives parents documents and fees too", async () => {
    renderView(profile(PARENT));
    await screen.findByRole("heading", { name: "Ọlámidé Eze" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Overview", "Health & contacts", "Behaviour", "Documents", "Family"]);
    expect(screen.getByText("Fees outstanding")).toBeInTheDocument();
    expect(screen.getByText("₦300K")).toBeInTheDocument();
  });

  it("gives students a lean view of themselves", async () => {
    renderView(profile({ health: true, behaviour: true, familyView: true }), { mine: true });
    await screen.findByRole("heading", { name: "Ọlámidé Eze" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Overview", "Health & contacts", "Behaviour"]);
    expect(screen.queryByText("Fees outstanding")).not.toBeInTheDocument();
    expect(studentProfileApi.myProfile).toHaveBeenCalled();
  });

  it("shows term results, class position and attendance on the overview", async () => {
    renderView(profile(TEACHER));
    await screen.findByRole("heading", { name: "Ọlámidé Eze" });
    expect(screen.getByText("95%")).toBeInTheDocument();
    expect(screen.getByText("72.5%")).toBeInTheDocument();
    expect(screen.getByText(/Grade B2 · 3rd of 29/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Subject averages this term" })).toHaveTextContent("Mathematics");
    expect(screen.getByText("Helped a new student settle in")).toBeInTheDocument();
  });

  it("explains an access failure instead of showing a blank page", async () => {
    vi.spyOn(studentProfileApi, "profile").mockRejectedValue({ response: { data: { message: "This student is not in one of your classes" } } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><MemoryRouter><StudentProfileView studentId="s1" /></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByRole("alert")).toHaveTextContent("This student is not in one of your classes");
  });
});

describe("behaviour", () => {
  const records = [
    { _id: "b1", kind: "merit" as const, category: "kindness" as const, points: 3, description: "Helped a new student settle in", date: "2026-10-20", staffOnly: false, recordedBy: "Ade Teacher", canEdit: true },
    { _id: "b2", kind: "concern" as const, category: "punctuality" as const, points: -2, description: "Late three times", date: "2026-10-18", staffOnly: true, recordedBy: "Bisi Teacher", canEdit: false },
  ];

  it("shows totals, flags staff-only entries and only offers edit on your own", async () => {
    vi.spyOn(studentProfileApi, "behaviour").mockResolvedValue({ records, canRecord: true });
    const user = userEvent.setup();
    renderView(profile(TEACHER));
    await user.click(await screen.findByRole("tab", { name: "Behaviour" }));
    expect(await screen.findByText("+3 merit points")).toBeInTheDocument();
    expect(screen.getByText("−2 concern points")).toBeInTheDocument();
    expect(screen.getByText("Staff only")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Edit entry" })).toHaveLength(1);
  });

  it("records an entry with a point value and description", async () => {
    vi.spyOn(studentProfileApi, "behaviour").mockResolvedValue({ records: [], canRecord: true });
    const add = vi.spyOn(studentProfileApi, "addBehaviour").mockResolvedValue({ record: records[0]! });
    const user = userEvent.setup();
    renderView(profile(TEACHER));
    await user.click(await screen.findByRole("tab", { name: "Behaviour" }));
    await user.click(await screen.findByRole("button", { name: /Record/ }));
    const dialog = await screen.findByRole("dialog", { name: "Record behaviour" });
    await user.type(within(dialog).getByLabelText(/What happened/), "Led the team to victory");
    await user.click(within(dialog).getByRole("button", { name: "Record" }));
    await waitFor(() => expect(add).toHaveBeenCalled());
    expect(add.mock.calls[0]![1]).toMatchObject({ kind: "merit", category: "academic", points: 1, description: "Led the team to victory", staffOnly: false });
  });

  it("won't submit without a description", async () => {
    vi.spyOn(studentProfileApi, "behaviour").mockResolvedValue({ records: [], canRecord: true });
    const add = vi.spyOn(studentProfileApi, "addBehaviour");
    const user = userEvent.setup();
    renderView(profile(TEACHER));
    await user.click(await screen.findByRole("tab", { name: "Behaviour" }));
    await user.click(await screen.findByRole("button", { name: /Record/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Record" }));
    expect(await within(dialog).findByText("Describe what happened")).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
  });

  it("hides the record button from families", async () => {
    vi.spyOn(studentProfileApi, "behaviour").mockResolvedValue({ records: [records[0]!], canRecord: false });
    const user = userEvent.setup();
    renderView(profile(PARENT));
    await user.click(await screen.findByRole("tab", { name: "Behaviour" }));
    await screen.findByText("Helped a new student settle in");
    expect(screen.queryByRole("button", { name: /^Record/ })).not.toBeInTheDocument();
  });
});

describe("health details", () => {
  it("lets a parent update and save the record", async () => {
    const update = vi.spyOn(studentProfileApi, "updateHealth").mockResolvedValue({ health: {} as never });
    const user = userEvent.setup();
    renderView(profile(PARENT));
    await user.click(await screen.findByRole("tab", { name: "Health & contacts" }));
    expect(await screen.findByText("Dr Bello")).toBeInTheDocument();
    expect(screen.getByText("Uncle Tunde")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: /Health & emergency details/ });
    const allergies = within(dialog).getByLabelText("Allergies");
    await user.clear(allergies);
    await user.type(allergies, "Peanuts and eggs");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0]![0]).toBe("s1");
    expect(update.mock.calls[0]![1]).toMatchObject({ allergies: "Peanuts and eggs", genotype: "SS", doctorName: "Dr Bello" });
  });

  it("is read-only for teachers", async () => {
    const user = userEvent.setup();
    renderView(profile(TEACHER));
    await user.click(await screen.findByRole("tab", { name: "Health & contacts" }));
    await screen.findByText("Dr Bello");
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });
});

describe("documents", () => {
  const OFFICE = { health: true, documents: true, family: true, canEditHealth: true, canManageDocuments: true };

  it("lists documents and marks which are shared with the family", async () => {
    vi.spyOn(studentProfileApi, "documents").mockResolvedValue({
      canUpload: true,
      documents: [
        { _id: "d1", title: "Birth certificate", category: "birth_certificate", fileName: "bc.pdf", size: 120000, sharedWithFamily: false, uploadedAt: "2026-09-01T00:00:00Z", canDelete: true },
        { _id: "d2", title: "Admission letter", category: "letter", fileName: "letter.pdf", sharedWithFamily: true, uploadedAt: "2026-09-02T00:00:00Z", canDelete: true },
      ],
    });
    const user = userEvent.setup();
    renderView(profile(OFFICE));
    await user.click(await screen.findByRole("tab", { name: "Documents" }));
    expect(await screen.findByText("Birth certificate")).toBeInTheDocument();
    expect(screen.getByText("Shared with family")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Birth certificate" })).toBeInTheDocument();
  });

  it("checks the upload before sending it", async () => {
    vi.spyOn(studentProfileApi, "documents").mockResolvedValue({ canUpload: true, documents: [] });
    const upload = vi.spyOn(studentProfileApi, "uploadDocument").mockResolvedValue({ document: {} as never });
    const user = userEvent.setup();
    renderView(profile(OFFICE));
    await user.click(await screen.findByRole("tab", { name: "Documents" }));
    await user.click(await screen.findByRole("button", { name: /Upload/ }));
    const dialog = await screen.findByRole("dialog", { name: "Upload a document" });

    await user.click(within(dialog).getByRole("button", { name: "Upload" }));
    expect(await within(dialog).findByText("Choose a file to upload.")).toBeInTheDocument();

    const file = new File(["%PDF-1.4"], "bc.pdf", { type: "application/pdf" });
    await user.upload(within(dialog).getByLabelText("File"), file);
    await user.click(within(dialog).getByRole("button", { name: "Upload" }));
    expect(await within(dialog).findByText("Give the document a title.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Title/), "Birth certificate");
    await user.click(within(dialog).getByRole("checkbox", { name: /Share with the family/ }));
    await user.click(within(dialog).getByRole("button", { name: "Upload" }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    const form = upload.mock.calls[0]![1];
    expect(form.get("title")).toBe("Birth certificate");
    expect(form.get("sharedWithFamily")).toBe("true");
    expect((form.get("file") as File).name).toBe("bc.pdf");
  });

  it("rejects an oversized file without sending it", async () => {
    vi.spyOn(studentProfileApi, "documents").mockResolvedValue({ canUpload: true, documents: [] });
    const upload = vi.spyOn(studentProfileApi, "uploadDocument");
    const user = userEvent.setup();
    renderView(profile(OFFICE));
    await user.click(await screen.findByRole("tab", { name: "Documents" }));
    await user.click(await screen.findByRole("button", { name: /Upload/ }));
    const dialog = await screen.findByRole("dialog");
    const big = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(big, "size", { value: 11 * 1024 * 1024 });
    await user.upload(within(dialog).getByLabelText("File"), big);
    await user.click(within(dialog).getByRole("button", { name: "Upload" }));
    expect(await within(dialog).findByText(/over 10 MB/)).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe("family and children", () => {
  it("links to siblings' profiles and makes contacts one tap away", async () => {
    const user = userEvent.setup();
    renderView(profile(PARENT));
    await user.click(await screen.findByRole("tab", { name: "Family" }));
    expect(await screen.findByRole("link", { name: /Chidi Eze/ })).toHaveAttribute("href", "/dashboard/students/s2");
    expect(screen.getByRole("link", { name: "08031234567" })).toHaveAttribute("href", "tel:08031234567");
    expect(screen.getByRole("link", { name: /ngozi@example.com/ })).toHaveAttribute("href", "mailto:ngozi@example.com");
  });

  it("lists a parent's children as links to their profiles", async () => {
    vi.spyOn(studentProfileApi, "myChildren").mockResolvedValue([
      { _id: "s1", studentId: "STU-0001", status: "active", yearGroup: "Year 7", user: { firstName: "Ọlámidé", lastName: "Eze" } },
    ]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><MemoryRouter><main><ChildrenPage /></main></MemoryRouter></QueryClientProvider>);
    expect(await screen.findByRole("link", { name: /Ọlámidé Eze/ })).toHaveAttribute("href", "/dashboard/students/s1");
  });
});
