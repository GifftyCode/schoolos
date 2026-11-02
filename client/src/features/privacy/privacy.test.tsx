import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PrivacyPage from "@/pages/dashboard/PrivacyPage";
import { privacyApi } from "@/api/privacyApi";
import { violations } from "@/test/axe";
import type { ErasureRequest } from "@/types/privacy";

let role = "parent";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ngozi", lastName: "Eze", email: "n@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const req = (over: Partial<ErasureRequest> = {}): ErasureRequest => ({ id: "r1", subjectId: "k1", subjectName: "Ada Eze", subjectRole: "student", requestedByName: "Ngozi Eze", requestedById: "u1", reason: "Moving abroad", status: "pending", decidedByName: "", decidedAt: null, decisionNote: "", outcome: null, createdAt: "2026-11-03T09:00:00Z", ...over });
const options = { me: { id: "u1", name: "Ngozi Eze" }, children: [{ id: "k1", name: "Ada Eze", studentId: "STU-1" }], admin: false };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><main><PrivacyPage /></main></QueryClientProvider>);
}

beforeEach(() => {
  role = "parent";
  vi.restoreAllMocks();
  vi.spyOn(privacyApi, "options").mockResolvedValue(options);
  vi.spyOn(privacyApi, "requests").mockResolvedValue({ requests: [], admin: false });
});

describe("My data", () => {
  it("lets a parent download their own and their child's data", async () => {
    const user = userEvent.setup();
    const dl = vi.spyOn(privacyApi, "download").mockResolvedValue();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Download my data/ }));
    await waitFor(() => expect(dl).toHaveBeenCalledWith("u1"));
    await user.click(screen.getByRole("button", { name: /Download Ada's data/ }));
    await waitFor(() => expect(dl).toHaveBeenLastCalledWith("k1"));
    expect(await violations()).toEqual([]);
  });

  it("sends an erasure request for the child, with an optional reason", async () => {
    const user = userEvent.setup();
    const ask = vi.spyOn(privacyApi, "ask").mockResolvedValue({ request: req() });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Ask for Ada's data to be erased/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Why/), "Moving abroad");
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(ask).toHaveBeenCalledWith("k1", "Moving abroad"));
  });

  it("shows an open request and lets it be withdrawn", async () => {
    const user = userEvent.setup();
    vi.spyOn(privacyApi, "requests").mockResolvedValue({ requests: [req()], admin: false });
    const cancel = vi.spyOn(privacyApi, "cancel").mockResolvedValue({ request: req({ status: "cancelled" }) });
    renderPage();
    expect(await screen.findByText(/is with the school office/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Withdraw erasure request for Ada/ }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("r1"));
  });
});

describe("Data requests (admin)", () => {
  beforeEach(() => { role = "admin"; });

  it("explains what blocks an erasure and disables it until sorted", async () => {
    vi.spyOn(privacyApi, "requests").mockResolvedValue({ admin: true, requests: [req({ blockers: ["They are an enrolled student. Withdraw them or mark them graduated first."] })] });
    renderPage();
    expect(await screen.findByText(/enrolled student/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Erase Ada Eze" })).toBeDisabled();
    expect(await violations()).toEqual([]);
  });

  it("erases only after a confirmation", async () => {
    const user = userEvent.setup();
    vi.spyOn(privacyApi, "requests").mockResolvedValue({ admin: true, requests: [req({ blockers: [] })] });
    const decide = vi.spyOn(privacyApi, "decide").mockResolvedValue({ request: req({ status: "completed" }) });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Erase Ada Eze" }));
    expect(decide).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", { name: "Erase Ada Eze?" });
    await user.click(within(dialog).getByRole("button", { name: "Erase for good" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("r1", { decision: "approve" }));
  });

  it("declines with a reason", async () => {
    const user = userEvent.setup();
    vi.spyOn(privacyApi, "requests").mockResolvedValue({ admin: true, requests: [req({ blockers: [] })] });
    const decide = vi.spyOn(privacyApi, "decide").mockResolvedValue({ request: req({ status: "declined" }) });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Decline Ada Eze's request" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Reason/), "Legal hold");
    await user.click(within(dialog).getByRole("button", { name: "Decline request" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("r1", { decision: "decline", note: "Legal hold" }));
  });

  it("finds a person and downloads their data", async () => {
    const user = userEvent.setup();
    vi.spyOn(privacyApi, "requests").mockResolvedValue({ admin: true, requests: [] });
    vi.spyOn(privacyApi, "people").mockResolvedValue([{ id: "p1", name: "Tola Teacher", email: "t@x.ng", role: "teacher" }]);
    const dl = vi.spyOn(privacyApi, "download").mockResolvedValue();
    renderPage();
    await user.type(await screen.findByLabelText(/Search by name/), "tola");
    await user.click(await screen.findByRole("button", { name: "Download Tola Teacher's data" }));
    expect(dl).toHaveBeenCalledWith("p1");
  });
});
