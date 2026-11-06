import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import WebsitePage from "@/pages/dashboard/WebsitePage";
import { websiteApi } from "@/api/websiteApi";
import * as processing from "@/lib/imageProcessing";
import { violations } from "@/test/axe";
import type { Photo, Post } from "@/types/website";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ada", lastName: "Admin", email: "a@x.ng", role: "admin", isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const photo = (o: Partial<Photo> = {}): Photo => ({ id: "i1", alt: "Pupils in the science lab", caption: "", width: 1600, height: 1000, gallery: true, order: 0, isHero: false, createdAt: "2026-11-03T09:00:00Z", ...o });
const prepared = { full: new Blob(["f".repeat(300_000)], { type: "image/webp" }), thumb: new Blob(["t".repeat(40_000)], { type: "image/webp" }), width: 1600, height: 1000, previewUrl: "blob:preview" };
const file = new File(["x"], "lab.jpg", { type: "image/jpeg" });

function renderPhotos() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={["/dashboard/website?tab=photos"]}><main><WebsitePage /></main></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(websiteApi, "content").mockResolvedValue({ saved: {}, effective: {} } as never);
  vi.spyOn(websiteApi, "enquiries").mockResolvedValue({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 }, newCount: 0 });
  vi.spyOn(websiteApi, "images").mockResolvedValue({ images: [photo(), photo({ id: "i2", alt: "Assembly", gallery: false, isHero: true })], limit: 150 });
  URL.createObjectURL = vi.fn(() => "blob:preview"); URL.revokeObjectURL = vi.fn();
});

describe("Photos", () => {
  it("shows the photos with where each is used, and passes accessibility checks", async () => {
    renderPhotos();
    expect(await screen.findByText("2 of 150 photos. Choose one for the front page, and mark others for the gallery.")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Photos" });
    expect(within(list).getByText("Front page")).toBeInTheDocument();
    expect(within(list).getByText("Gallery")).toBeInTheDocument();
    expect(within(list).getAllByRole("img").map((i) => i.getAttribute("alt"))).toEqual(["Pupils in the science lab", "Assembly"]);
    expect(await violations()).toEqual([]);
  });

  it("prepares a chosen photo, needs a description, then uploads both sizes", async () => {
    const user = userEvent.setup();
    const prep = vi.spyOn(processing, "preparePhoto").mockResolvedValue(prepared);
    const up = vi.spyOn(websiteApi, "uploadImage").mockResolvedValue({ image: photo() });
    renderPhotos();
    await user.upload(await screen.findByLabelText("Choose a photo to add"), file);
    const dialog = await screen.findByRole("dialog", { name: "Add a photo" });
    expect(prep).toHaveBeenCalledWith(file);
    expect(await within(dialog).findByText(/1600 pixels wide, 293 KB/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add photo" }));
    expect(await within(dialog).findByText(/Describe the photo in a few words/)).toBeInTheDocument();
    expect(up).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/What does the photo show/), "Pupils in the science lab");
    await user.type(within(dialog).getByLabelText(/Caption/), "Science week");
    await user.click(within(dialog).getByRole("button", { name: "Add photo" }));
    await waitFor(() => expect(up).toHaveBeenCalledWith({ full: prepared.full, thumb: prepared.thumb, alt: "Pupils in the science lab", caption: "Science week", gallery: true }));
  });

  it("explains a photo that can't be used", async () => {
    const user = userEvent.setup();
    vi.spyOn(processing, "preparePhoto").mockRejectedValue(new Error("That photo is very large (over 25 MB). Choose a smaller one."));
    renderPhotos();
    await user.upload(await screen.findByLabelText("Choose a photo to add"), file);
    expect(await screen.findByText(/very large \(over 25 MB\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add photo" })).toBeDisabled();
  });

  it("puts a photo on the front page and takes it off again", async () => {
    const user = userEvent.setup();
    const hero = vi.spyOn(websiteApi, "setHero").mockResolvedValue({} as never);
    renderPhotos();
    await user.click(await screen.findByRole("button", { name: "Use Pupils in the science lab on the front page" }));
    await waitFor(() => expect(hero).toHaveBeenCalledWith("i1"));
    await user.click(screen.getByRole("button", { name: "Remove Assembly from the front page" }));
    await waitFor(() => expect(hero).toHaveBeenLastCalledWith(null));
  });

  it("edits the description and the gallery choice, and deletes after confirming", async () => {
    const user = userEvent.setup();
    const upd = vi.spyOn(websiteApi, "updateImage").mockResolvedValue({ image: photo() });
    const del = vi.spyOn(websiteApi, "deleteImage").mockResolvedValue({} as never);
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPhotos();
    await user.click(await screen.findByRole("button", { name: "Edit Assembly" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit photo" });
    const alt = within(dialog).getByLabelText(/What does the photo show/);
    await user.clear(alt); await user.type(alt, "Monday assembly");
    await user.click(within(dialog).getByRole("checkbox", { name: "Show in the gallery" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(upd).toHaveBeenCalledWith("i2", { alt: "Monday assembly", caption: "", gallery: true }));
    await user.click(await screen.findByRole("button", { name: "Delete Assembly" }));
    expect(del).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete Assembly" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("i2"));
  });

  it("invites the first photo when there are none", async () => {
    vi.spyOn(websiteApi, "images").mockResolvedValue({ images: [], limit: 150 });
    renderPhotos();
    expect(await screen.findByText("No photos yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add the first photo" })).toBeInTheDocument();
  });
});

describe("a picture on a news post", () => {
  it("is chosen from the photos, and can be left out", async () => {
    const user = userEvent.setup();
    vi.spyOn(websiteApi, "news").mockResolvedValue({ items: [{ cover: null, id: "p1", title: "Founders' Day", slug: "founders-day", kind: "event", summary: "A day of celebration", body: "Come along to the celebration.", status: "draft", publishedAt: null, eventDate: null, updatedAt: "2026-11-03T09:00:00Z", createdAt: "2026-11-03T09:00:00Z" } as Post], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } });
    const save = vi.spyOn(websiteApi, "savePost").mockResolvedValue({ post: {} as Post });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={["/dashboard/website?tab=news"]}><main><WebsitePage /></main></MemoryRouter></QueryClientProvider>);
    await user.click(await screen.findByRole("button", { name: "Edit Founders' Day" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit post" });
    await user.selectOptions(await within(dialog).findByLabelText(/Picture/), "i1");
    await user.click(within(dialog).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("p1", expect.objectContaining({ coverId: "i1", publish: true })));
  });
});
