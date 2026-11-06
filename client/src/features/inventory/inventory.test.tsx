import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InventoryPage from "@/pages/dashboard/InventoryPage";
import SuppliesPage from "@/pages/dashboard/SuppliesPage";
import { inventoryApi } from "@/api/inventoryApi";
import { violations } from "@/test/axe";
import type { AssetItem, RequisitionItem, StockItem } from "@/types/inventory";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Segun", lastName: "Store", email: "s@x.ng", role: "storekeeper", isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const books: StockItem = { id: "i1", sku: "INV-0001", name: "Exercise books", category: "Stationery", unit: "books", location: "Main store", quantity: 100, reorderLevel: 20, unitCost: 150, value: 15000, low: false, supplier: null, notes: "", active: true };
const markers: StockItem = { ...books, id: "i2", sku: "INV-0002", name: "Markers", quantity: 4, reorderLevel: 10, low: true, value: 600 };
const laptop: AssetItem = { id: "a1", tag: "AST-0001", name: "Dell Latitude", category: "IT", serialNumber: "SN-1", status: "in_store", condition: "good", location: "Staff room", assignedTo: null, purchaseDate: "2025-01-10", purchasePrice: 450000, supplier: null, warrantyExpiry: "2027-01-10", notes: "", history: [{ kind: "created", note: "Added to the register", cost: null, at: "2026-11-01T09:00:00Z" }] };
const req = (over: Partial<RequisitionItem> = {}): RequisitionItem => ({ id: "r1", requester: "Ade Teacher", purpose: "Term start", status: "pending", note: "", createdAt: "2026-11-02T09:00:00Z", decidedAt: null, decidedBy: null, items: [{ itemId: "i1", name: "Exercise books", unit: "books", quantity: 30, issued: 0 }, { itemId: "i2", name: "Markers", unit: "pieces", quantity: 5, issued: 0 }], ...over });
const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, totalPages: 1, categories: ["Stationery"] });

function renderPage(url: string, P: () => React.ReactElement = () => <InventoryPage />) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><P /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(inventoryApi, "overview").mockResolvedValue({ items: 2, stockValue: 15600, lowStock: [{ id: "i2", name: "Markers", quantity: 4, unit: "pieces", reorderLevel: 10 }], assets: { total: 1, byStatus: { in_store: 1 }, value: 450000 }, warrantyExpiring: [{ id: "a1", tag: "AST-0001", name: "Dell Latitude", date: "2026-11-20", daysLeft: 17 }], pendingRequests: 2, recent: [{ id: "m1", item: "Exercise books", unit: "books", type: "issued", delta: -10, balanceAfter: 90, by: "Segun Store", at: "2026-11-03T09:00:00Z", to: "Year 7", reason: "" }] });
  vi.spyOn(inventoryApi, "items").mockResolvedValue(page([books, markers]));
  vi.spyOn(inventoryApi, "item").mockResolvedValue({ item: books, movements: [{ id: "m1", type: "issued", delta: -10, balanceAfter: 90, reason: "", reference: "", to: "Year 7", unitCost: null, supplier: "", by: "Segun Store", at: "2026-11-03T09:00:00Z" }] });
  vi.spyOn(inventoryApi, "assets").mockResolvedValue(page([laptop]));
  vi.spyOn(inventoryApi, "asset").mockResolvedValue({ asset: laptop });
  vi.spyOn(inventoryApi, "suppliers").mockResolvedValue([{ id: "s1", name: "Lagos Stationers", contactName: "Mr Eze", phone: "0803 555 0101", email: "o@ls.ng", address: "", notes: "", active: true }]);
  vi.spyOn(inventoryApi, "requisitions").mockResolvedValue({ items: [req()], total: 1, page: 1 });
});
afterEach(() => vi.restoreAllMocks());

describe("overview", () => {
  it("shows value, low stock, warranties, waiting requests and recent movements, and passes axe", async () => {
    renderPage("/dashboard/inventory");
    expect(await screen.findByText("₦15,600")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Requests waiting\s*2/ })).toBeInTheDocument();
    expect(screen.getByText(/Markers/)).toBeInTheDocument();
    expect(screen.getByText("17 days")).toBeInTheDocument();
    expect(screen.getByText(/to Year 7/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
});

describe("stock", () => {
  it("lists items, flags low ones, and searches and filters through the server", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(inventoryApi, "items");
    renderPage("/dashboard/inventory?tab=stock");
    expect(await screen.findByRole("button", { name: "Open Markers" })).toBeInTheDocument();
    expect(screen.getAllByText("Low")).toHaveLength(1);
    await user.type(screen.getByLabelText("Search the stores"), "marker");
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ q: "marker" })));
    await user.click(screen.getByRole("checkbox", { name: "Running low" }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ low: true })));
    expect(await violations()).toEqual([]);
  });

  it("adds an item with its opening stock", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(inventoryApi, "saveItem").mockResolvedValue({ item: books });
    renderPage("/dashboard/inventory?tab=stock");
    await user.click(await screen.findByRole("button", { name: /Add an item/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a stock item" });
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Name is required")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Name/), "Chalk");
    await user.type(within(dialog).getByLabelText("Quantity in stock now"), "40");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Chalk", quantity: 40, unit: "pieces" })));
  });

  it("opens an item to receive stock, give it out, and correct the count, each with its own rules", async () => {
    const user = userEvent.setup();
    const move = vi.spyOn(inventoryApi, "move").mockResolvedValue({ item: books, balanceAfter: 150 });
    renderPage("/dashboard/inventory?tab=stock");
    await user.click(await screen.findByRole("button", { name: "Open Exercise books" }));
    const detail = await screen.findByRole("dialog", { name: "Exercise books" });
    expect(within(detail).getByRole("list", { name: "Stock movements" })).toHaveTextContent("to Year 7");

    await user.click(within(detail).getByRole("button", { name: "Receive" }));
    const recv = await screen.findByRole("dialog", { name: "Receive Exercise books" });
    await user.type(within(recv).getByLabelText(/How many books arrived/), "50");
    await user.type(within(recv).getByLabelText("Delivery note or invoice no."), "DN-9");
    await user.click(within(recv).getByRole("button", { name: "Receive" }));
    await waitFor(() => expect(move).toHaveBeenCalledWith("i1", "receive", expect.objectContaining({ quantity: 50, reference: "DN-9" })));

    await user.click(within(await screen.findByRole("dialog", { name: "Exercise books" })).getByRole("button", { name: "Give out" }));
    const give = await screen.findByRole("dialog", { name: "Give out Exercise books" });
    await user.type(within(give).getByLabelText(/How many books/), "10");
    await user.click(within(give).getByRole("button", { name: "Give out" }));
    expect(await within(give).findByText("Who or where is it going? is required")).toBeInTheDocument();
    await user.type(within(give).getByLabelText(/Who or where/), "Year 8");
    await user.click(within(give).getByRole("button", { name: "Give out" }));
    await waitFor(() => expect(move).toHaveBeenCalledWith("i1", "issue", { quantity: 10, to: "Year 8", reason: undefined }));

    await user.click(within(await screen.findByRole("dialog", { name: "Exercise books" })).getByRole("button", { name: "Correct count" }));
    const adj = await screen.findByRole("dialog", { name: /Correct the count/ });
    await user.type(within(adj).getByLabelText(/Change/), "-3");
    await user.type(within(adj).getByLabelText(/Reason/), "Water damage");
    await user.click(within(adj).getByRole("button", { name: "Update count" }));
    await waitFor(() => expect(move).toHaveBeenCalledWith("i1", "adjust", { delta: -3, reason: "Water damage" }));
  });

  it("shows the server's refusal when there isn't enough, and keeps the form open", async () => {
    const user = userEvent.setup();
    vi.spyOn(inventoryApi, "move").mockRejectedValue({ response: { data: { message: "Only 100 books of Exercise books in stock, not 500." } }, isAxiosError: true });
    renderPage("/dashboard/inventory?tab=stock");
    await user.click(await screen.findByRole("button", { name: "Open Exercise books" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Exercise books" })).getByRole("button", { name: "Give out" }));
    const give = await screen.findByRole("dialog", { name: "Give out Exercise books" });
    await user.type(within(give).getByLabelText(/How many books/), "500");
    await user.type(within(give).getByLabelText(/Who or where/), "Everyone");
    await user.click(within(give).getByRole("button", { name: "Give out" }));
    expect(await within(give).findByText(/Only 100 books/)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Give out Exercise books" })).toBeInTheDocument();
  });
});

describe("assets", () => {
  it("lists assets with status and where they are, and opens one with its history", async () => {
    const user = userEvent.setup();
    renderPage("/dashboard/inventory?tab=assets");
    await user.click(await screen.findByRole("button", { name: "Open Dell Latitude" }));
    const dialog = await screen.findByRole("dialog", { name: "Dell Latitude" });
    expect(within(dialog).getByRole("status")).toHaveTextContent("In store");
    expect(within(dialog).getByRole("list", { name: "Asset history" })).toHaveTextContent("Added to the register");
    expect(await violations()).toEqual([]);
  });

  it("gives an asset to a staff member found by name, and records maintenance", async () => {
    const user = userEvent.setup();
    vi.spyOn(inventoryApi, "people").mockResolvedValue([{ id: "u9", name: "Ade Teacher", role: "teacher" }]);
    const assign = vi.spyOn(inventoryApi, "assignAsset").mockResolvedValue({ asset: laptop });
    const maint = vi.spyOn(inventoryApi, "maintenance").mockResolvedValue({ asset: laptop });
    renderPage("/dashboard/inventory?tab=assets");
    await user.click(await screen.findByRole("button", { name: "Open Dell Latitude" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Dell Latitude" })).getByRole("button", { name: "Give / return" }));
    const give = await screen.findByRole("dialog", { name: /Give Dell Latitude to someone/ });
    await user.click(within(give).getByRole("button", { name: "Give" }));
    expect(await within(give).findByText("Choose who it's going to.")).toBeInTheDocument();
    await user.type(within(give).getByLabelText("Find a staff member"), "ade");
    await user.click(await within(give).findByRole("button", { name: /Ade Teacher/ }));
    await user.click(within(give).getByRole("button", { name: "Give" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("a1", { userId: "u9", location: "Staff room" }));

    await user.click(within(await screen.findByRole("dialog", { name: "Dell Latitude" })).getByRole("button", { name: "Log maintenance" }));
    const m = await screen.findByRole("dialog", { name: /Log maintenance/ });
    await user.type(within(m).getByLabelText(/What was done/), "New battery");
    await user.type(within(m).getByLabelText("Cost"), "25000");
    await user.click(within(m).getByRole("button", { name: "Record" }));
    await waitFor(() => expect(maint).toHaveBeenCalledWith("a1", { note: "New battery", cost: 25000 }));
  });

  it("changing status needs a reason", async () => {
    const user = userEvent.setup();
    const status = vi.spyOn(inventoryApi, "assetStatus").mockResolvedValue({ asset: laptop });
    renderPage("/dashboard/inventory?tab=assets");
    await user.click(await screen.findByRole("button", { name: "Open Dell Latitude" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Dell Latitude" })).getByRole("button", { name: "Change status" }));
    const f = await screen.findByRole("dialog", { name: /Change status/ });
    await user.selectOptions(within(f).getByLabelText(/New status/), "under_repair");
    await user.click(within(f).getByRole("button", { name: "Update" }));
    expect(await within(f).findByText("Why? is required")).toBeInTheDocument();
    await user.type(within(f).getByLabelText(/Why/), "Cracked screen");
    await user.click(within(f).getByRole("button", { name: "Update" }));
    await waitFor(() => expect(status).toHaveBeenCalledWith("a1", { status: "under_repair", note: "Cracked screen" }));
  });
});

describe("requests (the stores' queue)", () => {
  it("gives out in full or in part, with a note", async () => {
    const user = userEvent.setup();
    const decide = vi.spyOn(inventoryApi, "decide").mockResolvedValue({ requisition: req({ status: "issued" }) });
    renderPage("/dashboard/inventory?tab=requests");
    await user.click(await screen.findByRole("button", { name: "Give out Ade Teacher's request" }));
    const dialog = await screen.findByRole("dialog", { name: /Give out to Ade Teacher/ });
    const markersField = within(dialog).getByLabelText(/Markers \(asked for 5/);
    await user.clear(markersField);
    await user.type(markersField, "2");
    await user.type(within(dialog).getByLabelText(/Note/), "More next week");
    await user.click(within(dialog).getByRole("button", { name: "Give out" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("r1", { decision: "issue", quantities: { i1: 30, i2: 2 }, note: "More next week" }));
  });

  it("declines with a reason", async () => {
    const user = userEvent.setup();
    const decide = vi.spyOn(inventoryApi, "decide").mockResolvedValue({ requisition: req({ status: "rejected" }) });
    vi.spyOn(window, "prompt").mockReturnValue("Budget frozen");
    renderPage("/dashboard/inventory?tab=requests");
    await user.click(await screen.findByRole("button", { name: "Decline Ade Teacher's request" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("r1", { decision: "reject", note: "Budget frozen" }));
  });

  it("surfaces a shortage from the server instead of hiding it", async () => {
    const user = userEvent.setup();
    vi.spyOn(inventoryApi, "decide").mockRejectedValue({ response: { data: { message: "Only 1 pieces of Markers in stock, not 5." } }, isAxiosError: true });
    renderPage("/dashboard/inventory?tab=requests");
    await user.click(await screen.findByRole("button", { name: "Give out Ade Teacher's request" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Give out" }));
    expect(await within(dialog).findByText(/Only 1 pieces of Markers/)).toBeInTheDocument();
  });
});

describe("suppliers", () => {
  it("lists them and adds one", async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(inventoryApi, "saveSupplier").mockResolvedValue({ supplier: {} as never });
    renderPage("/dashboard/inventory?tab=suppliers");
    expect(await screen.findByRole("link", { name: "0803 555 0101" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Add a supplier/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a supplier" });
    await user.type(within(dialog).getByLabelText(/Name/), "Sunrise Cleaning");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Sunrise Cleaning" })));
  });
});

describe("a staff member asking for supplies", () => {
  beforeEach(() => {
    vi.spyOn(inventoryApi, "catalogue").mockResolvedValue([{ id: "i1", name: "Exercise books", category: "Stationery", unit: "books", availability: "in_stock" }, { id: "i2", name: "Markers", category: "Stationery", unit: "pieces", availability: "low" }, { id: "i3", name: "Chalk", category: "", unit: "boxes", availability: "out" }]);
    vi.spyOn(inventoryApi, "requisitions").mockResolvedValue({ items: [req({ requester: undefined, status: "issued", items: [{ itemId: "i1", name: "Exercise books", unit: "books", quantity: 30, issued: 20 }], note: "More next week" })], total: 1, page: 1 });
  });
  const renderSupplies = () => renderPage("/dashboard/supplies", () => <SuppliesPage />);

  it("shows availability, builds a request and sends it", async () => {
    const user = userEvent.setup();
    const send = vi.spyOn(inventoryApi, "request").mockResolvedValue({ requisition: req() });
    renderSupplies();
    expect(await screen.findByText("Running low")).toBeInTheDocument();
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More Exercise books" }));
    await user.click(screen.getByRole("button", { name: "More Exercise books" }));
    await user.click(screen.getByRole("button", { name: "More Markers" }));
    expect(screen.getByRole("list", { name: "Items you're asking for" })).toHaveTextContent("2 books Exercise books");
    await user.type(screen.getByLabelText(/What's it for/), "Year 7");
    await user.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ items: [{ itemId: "i1", quantity: 2 }, { itemId: "i2", quantity: 1 }], purpose: "Year 7" }));
    expect(await violations()).toEqual([]);
  });

  it("shows what they've been given, including part-fills, and lets them cancel a waiting request", async () => {
    const user = userEvent.setup();
    renderSupplies();
    expect(await screen.findByText("30 books Exercise books (got 20)")).toBeInTheDocument();
    expect(screen.getByText("More next week")).toBeInTheDocument();
    vi.spyOn(inventoryApi, "requisitions").mockResolvedValue({ items: [req({ requester: undefined })], total: 1, page: 1 });
    const cancel = vi.spyOn(inventoryApi, "cancelRequest").mockResolvedValue({} as never);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderSupplies();
    await user.click(await screen.findByRole("button", { name: "Cancel request" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("r1"));
  });
});
