import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AuditPage from "@/pages/dashboard/AuditPage";
import { auditApi } from "@/api/auditApi";
import { violations } from "@/test/axe";
import { describeAction } from "./AuditTrail";
import type { AuditEntry } from "@/types/audit";

let role = "admin";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ada", lastName: "Admin", email: "a@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({ id: "a1", at: "2026-11-03T09:00:00Z", actorId: "u2", actorName: "Hope Houseparent", actorRole: "teacher", kind: "change", category: "boarding", action: "POST /api/boarding/exeats/:id/decision", method: "POST", targetId: "x", outcome: "ok", status: 200, ip: "102.89.1.1", userAgent: "", detail: "", ...over });
const page = (items: AuditEntry[]) => ({ items, categories: ["boarding", "finance"], pagination: { page: 1, limit: 30, total: items.length, totalPages: 1 } });

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><main><AuditPage /></main></QueryClientProvider>);
}

beforeEach(() => { role = "admin"; vi.restoreAllMocks(); });

describe("describeAction", () => {
  it("turns routes into plain words", () => {
    expect(describeAction({ action: "auth.login_failed", method: "POST" })).toBe("Sign-in failed");
    expect(describeAction({ action: "POST /api/boarding/exeats/:id/decision", method: "POST" })).toBe("Created or submitted · exeats / :id / decision");
    expect(describeAction({ action: "DELETE /api/library/books/:id", method: "DELETE" })).toBe("Removed · books / :id");
  });
});

describe("AuditTrail", () => {
  it("lists entries with who, what and the result", async () => {
    vi.spyOn(auditApi, "list").mockResolvedValue(page([entry(), entry({ id: "a2", outcome: "denied", actorName: "Tola Teacher" })]));
    renderPage();
    expect(await screen.findByText("Hope Houseparent")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Refused")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("filters as you choose and goes back to page one", async () => {
    const user = userEvent.setup();
    const list = vi.spyOn(auditApi, "list").mockResolvedValue(page([entry()]));
    renderPage();
    await screen.findByText("Hope Houseparent");
    await user.selectOptions(screen.getByLabelText("Result"), "denied");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: "denied" }), 1));
  });

  it("offers the CSV export to admins but not to the principal", async () => {
    vi.spyOn(auditApi, "list").mockResolvedValue(page([entry()]));
    const exp = vi.spyOn(auditApi, "exportCsv").mockResolvedValue();
    const user = userEvent.setup();
    const { unmount } = renderPage();
    await user.click(await screen.findByRole("button", { name: /Export CSV/ }));
    await waitFor(() => expect(exp).toHaveBeenCalled());
    unmount();
    role = "principal";
    renderPage();
    await screen.findByText("Hope Houseparent");
    expect(screen.queryByRole("button", { name: /Export CSV/ })).toBeNull();
  });

  it("says so when nothing matches", async () => {
    vi.spyOn(auditApi, "list").mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText("Nothing matches those filters.")).toBeInTheDocument();
  });
});
