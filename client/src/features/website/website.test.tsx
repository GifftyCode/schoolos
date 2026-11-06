import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import WebsitePage from "@/pages/dashboard/WebsitePage";
import { websiteApi } from "@/api/websiteApi";
import { violations } from "@/test/axe";
import type { Enquiry, Post, SiteContentResponse } from "@/types/website";

let role = "admin";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ada", lastName: "Admin", email: "a@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const effective = { name: "Ivory Hall", short: "Ivory Hall", hero: { eyebrow: "Nursery · Primary", headline: "Where curious children lead", subline: "A caring school." }, stats: [{ value: "Small classes", label: "Every child known" }], about: { story: "Our story.", values: [{ title: "Character", text: "First." }] }, programmes: [{ title: "Primary", text: "Strong foundations." }], admissions: { intro: "Apply online.", steps: [{ title: "Apply", text: "Online." }], requirements: ["Birth certificate"] }, contact: { address: "Lekki", phone: "0803", email: "a@school.ng", hours: "8 to 4" }, social: { facebook: "", instagram: "", x: "", youtube: "" }, seo: { title: "Ivory Hall", description: "A school." } };
const content: SiteContentResponse = { saved: {}, effective };
const post = (o: Partial<Post> = {}): Post => ({ cover: null, id: "p1", title: "Founders' Day", slug: "founders-day", kind: "event", summary: "A day of celebration", body: "Come along to the celebration.", status: "draft", publishedAt: null, eventDate: null, updatedAt: "2026-11-03T09:00:00Z", createdAt: "2026-11-03T09:00:00Z", ...o });
const enquiry = (o: Partial<Enquiry> = {}): Enquiry => ({ id: "e1", name: "Mrs Eze", email: "mum@x.ng", phone: "0803 555 0101", interest: "visit", yearGroup: "Year 7", message: "I'd like to visit next term.", status: "new", note: "", handledAt: null, createdAt: "2026-11-03T09:00:00Z", ...o });
const paged = <T,>(items: T[]) => ({ items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } });

function renderAt(url = "/dashboard/website") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><WebsitePage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  role = "admin";
  vi.restoreAllMocks();
  vi.spyOn(websiteApi, "content").mockResolvedValue(content);
  vi.spyOn(websiteApi, "news").mockResolvedValue(paged([post()]));
  vi.spyOn(websiteApi, "enquiries").mockResolvedValue({ ...paged([enquiry()]), newCount: 1 });
});

describe("Pages", () => {
  it("shows the current words and saves edits, passing accessibility checks", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(websiteApi, "saveContent").mockResolvedValue(content);
    renderAt();
    const headline = await screen.findByLabelText("Headline");
    expect(headline).toHaveValue("Where curious children lead");
    expect(await violations()).toEqual([]);
    await user.clear(headline);
    await user.type(headline, "Excellence with heart");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![0].hero).toMatchObject({ headline: "Excellence with heart" });
  });

  it("adds and removes programmes", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(websiteApi, "saveContent").mockResolvedValue(content);
    renderAt();
    await user.click(await screen.findByRole("button", { name: "Add programme" }));
    await user.type(screen.getByLabelText("Programme 2: Name"), "Sixth form");
    await user.click(screen.getByRole("button", { name: "Remove programme 1" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![0].programmes).toEqual([{ title: "Sixth form", text: "" }]);
  });
});

describe("News & events", () => {
  it("publishes a draft", async () => {
    const user = userEvent.setup();
    const saveP = vi.spyOn(websiteApi, "savePost").mockResolvedValue({ post: post({ status: "published" }) });
    renderAt("/dashboard/website?tab=news");
    await user.click(await screen.findByRole("button", { name: "Edit Founders' Day" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit post" });
    await user.click(within(dialog).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(saveP).toHaveBeenCalledWith("p1", expect.objectContaining({ publish: true, title: "Founders' Day" })));
  });

  it("writes a new post as a draft", async () => {
    const user = userEvent.setup();
    const saveP = vi.spyOn(websiteApi, "savePost").mockResolvedValue({ post: post() });
    renderAt("/dashboard/website?tab=news");
    await user.click(await screen.findByRole("button", { name: /New post/ }));
    const dialog = await screen.findByRole("dialog", { name: "New post" });
    await user.type(within(dialog).getByLabelText(/Title/), "Open day");
    await user.type(within(dialog).getByLabelText(/Summary/), "Come and see the school");
    await user.type(within(dialog).getByLabelText(/Full story/), "Everyone is welcome to join us on the day.");
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saveP).toHaveBeenCalledWith(null, expect.objectContaining({ title: "Open day", publish: false })));
  });

  it("only offers 'view on website' for published posts, and shows server errors", async () => {
    const user = userEvent.setup();
    vi.spyOn(websiteApi, "news").mockResolvedValue(paged([post({ status: "published", publishedAt: "2026-11-03T09:00:00Z" }), post({ id: "p2", title: "Draft one" })]));
    vi.spyOn(websiteApi, "savePost").mockRejectedValue({ isAxiosError: true, response: { data: { message: "Give the post a title" } } });
    renderAt("/dashboard/website?tab=news");
    expect(await screen.findByRole("link", { name: "View Founders' Day on the website" })).toHaveAttribute("href", expect.stringContaining("/news/founders-day"));
    expect(screen.queryByRole("link", { name: /View Draft one/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Edit Draft one" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Give the post a title")).toBeInTheDocument();
  });
});

describe("Enquiries", () => {
  it("shows new messages with a count and marks them replied", async () => {
    const user = userEvent.setup();
    const upd = vi.spyOn(websiteApi, "updateEnquiry").mockResolvedValue({ enquiry: enquiry({ status: "replied" }) });
    renderAt("/dashboard/website?tab=enquiries");
    expect(await screen.findByRole("tab", { name: "Enquiries (1)" })).toBeInTheDocument();
    expect(await screen.findByText("I'd like to visit next term.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /mum@x.ng/ })).toHaveAttribute("href", expect.stringContaining("mailto:mum@x.ng"));
    await user.click(screen.getByRole("button", { name: "Mark Mrs Eze's enquiry as replied" }));
    await waitFor(() => expect(upd).toHaveBeenCalledWith("e1", { status: "replied" }));
    expect(await violations()).toEqual([]);
  });

  it("gives the admissions officer enquiries only", async () => {
    role = "admissions_officer";
    renderAt();
    expect(await screen.findByText("Mrs Eze")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Pages" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "News & events" })).toBeNull();
  });

  it("says when you're all caught up", async () => {
    vi.spyOn(websiteApi, "enquiries").mockResolvedValue({ ...paged<Enquiry>([]), newCount: 0 });
    renderAt("/dashboard/website?tab=enquiries");
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
  });
});
