import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AnnouncementsPage from "@/pages/dashboard/AnnouncementsPage";
import { announcementApi } from "@/api/announcementApi";
import { violations } from "@/test/axe";
import type { Announcement } from "@/types/announcements";
import type { User } from "@/types/auth";

let role: User["role"] = "admin";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "1", firstName: "Ada", lastName: "Obi", email: "a@b.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));
vi.mock("@/features/timetable/hooks", () => ({ useClasses: () => ({ data: [{ _id: "c1", name: "Year 7 Gold" }] }) }));

const base: Announcement = {
  _id: "a1", title: "Sports Day moved", body: "It is now on Friday.\n\nBring water.", priority: "normal", status: "published",
  audienceRoles: ["parent"], classes: ["c1"], expiresAt: null, publishedAt: "2026-10-30T09:00:00Z", sortAt: "2026-10-30T09:00:00Z", createdAt: "2026-10-30T08:00:00Z",
  delivery: { audience: 312, inApp: 312, emails: 280, sms: 0 }, readCount: 120,
};
const draft: Announcement = { ...base, _id: "a2", title: "Term dates", status: "draft", publishedAt: null, delivery: undefined };
const urgent: Announcement = { ...base, _id: "a3", title: "School closed tomorrow", priority: "urgent", audienceRoles: [], classes: [] };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><MemoryRouter><main><AnnouncementsPage /></main></MemoryRouter></QueryClientProvider>
  );
}
const list = (items: Announcement[]) => vi.spyOn(announcementApi, "list").mockResolvedValue({ items, hasMore: false });

beforeEach(() => {
  vi.spyOn(announcementApi, "preview").mockResolvedValue({ total: 14, byRole: { parent: 12, teacher: 2 } });
});
afterEach(() => { vi.restoreAllMocks(); role = "admin"; });

describe("announcements feed for families", () => {
  beforeEach(() => { role = "parent"; });

  it("shows the notices, with urgent ones flagged, and nothing a reader shouldn't see", async () => {
    list([{ ...urgent, delivery: undefined, readCount: undefined }, { ...base, delivery: undefined, readCount: undefined }]);
    renderPage();
    expect(await screen.findByRole("heading", { name: "School closed tomorrow" })).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();
    expect(screen.getAllByText(/Bring water/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /new announcement/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit|send|withdraw|delete/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Reached/)).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("has a friendly empty state", async () => {
    list([]);
    renderPage();
    expect(await screen.findByText("No announcements yet")).toBeInTheDocument();
    expect(screen.getByText(/will appear here/)).toBeInTheDocument();
  });
});

describe("announcements for leaders", () => {
  it("shows audience, delivery figures and status tabs, and passes axe", async () => {
    list([base, draft]);
    renderPage();
    expect(await screen.findByText(/Reached 312 · 120 read · 280 emailed/)).toBeInTheDocument();
    expect(screen.getAllByText("For:")[0]!.closest("p")).toHaveTextContent("For: Parents, Year 7 Gold");
    expect(screen.getByRole("tab", { name: "Drafts" })).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("asks before sending a draft, and doesn't send if they back out", async () => {
    const user = userEvent.setup();
    list([draft]);
    const publish = vi.spyOn(announcementApi, "publish").mockResolvedValue({ announcement: { ...draft, status: "published" } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^Send$/ }));
    expect(publish).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /^Send$/ }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith("a2"));
    expect(confirm.mock.calls[0]![0]).toMatch(/can't be unsent/);
  });

  it("withdraws and deletes with confirmation", async () => {
    const user = userEvent.setup();
    list([base, draft]);
    const archive = vi.spyOn(announcementApi, "archive").mockResolvedValue({ announcement: { ...base, status: "archived" } });
    const remove = vi.spyOn(announcementApi, "remove").mockResolvedValue({} as never);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Withdraw/ }));
    await waitFor(() => expect(archive).toHaveBeenCalledWith("a1"));
    await user.click(screen.getByRole("button", { name: /Delete/ }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("a2"));
  });

  it("filters by status through the server", async () => {
    const user = userEvent.setup();
    const spy = list([draft]);
    renderPage();
    await user.click(await screen.findByRole("tab", { name: "Drafts" }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ status: "draft", limit: 20 }));
  });

  it("explains an empty drafts tab differently from an empty feed", async () => {
    const user = userEvent.setup();
    list([]);
    renderPage();
    expect(await screen.findByText("No announcements yet")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Drafts" }));
    expect(await screen.findByText("Nothing here")).toBeInTheDocument();
  });
});

describe("composing", () => {
  async function open() {
    const user = userEvent.setup();
    list([]);
    renderPage();
    await user.click((await screen.findAllByRole("button", { name: /new announcement/i }))[0]!);
    return { user, dialog: await screen.findByRole("dialog", { name: "New announcement" }) };
  }

  it("shows who it will reach as the audience changes", async () => {
    const { user, dialog } = await open();
    expect(await within(dialog).findByText("This will reach 14 people")).toBeInTheDocument();
    expect(within(dialog).getByText(/12 parents, 2 teachers/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: "Parent" }));
    await waitFor(() => expect(announcementApi.preview).toHaveBeenLastCalledWith({ audienceRoles: ["parent"], classes: [] }));
    expect(await violations()).toEqual([]);
  });

  it("validates before saving", async () => {
    const { user, dialog } = await open();
    const create = vi.spyOn(announcementApi, "create");
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    expect(await within(dialog).findByText("Title is required")).toBeInTheDocument();
    expect(within(dialog).getByText("Write the announcement")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it("saves a draft without confirming, and sends only after confirming", async () => {
    const { user, dialog } = await open();
    const create = vi.spyOn(announcementApi, "create").mockResolvedValue({ announcement: base });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await user.type(within(dialog).getByLabelText(/Title/), "Sports Day moved");
    await user.type(within(dialog).getByLabelText(/Message/), "Friday now.");
    await within(dialog).findByText("This will reach 14 people");

    await user.click(within(dialog).getByRole("button", { name: "Send now" }));
    expect(confirm.mock.calls[0]![0]).toMatch(/14 people/);
    expect(create).not.toHaveBeenCalled(); // backed out

    await user.click(within(dialog).getByRole("button", { name: "Send now" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: "Sports Day moved", body: "Friday now.", publish: true, audienceRoles: [], classes: [] })));
  });

  it("a sent announcement locks the audience", async () => {
    const user = userEvent.setup();
    list([base]);
    const update = vi.spyOn(announcementApi, "update").mockResolvedValue({ announcement: base });
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Edit/ }));
    const dialog = await screen.findByRole("dialog", { name: "Edit announcement" });
    expect(within(dialog).queryByRole("checkbox", { name: "Parent" })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/audience is locked/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(Object.keys(update.mock.calls[0]![1]).sort()).toEqual(["body", "expiresAt", "priority", "title"]);
  });
});
