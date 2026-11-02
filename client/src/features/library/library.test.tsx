import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LibraryPage from "@/pages/dashboard/LibraryPage";
import { libraryApi } from "@/api/libraryApi";
import { violations } from "@/test/axe";
import type { BookItem, FineItem, LoanItem, MyLibrary } from "@/types/library";

let role = "student";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ada", lastName: "Eze", email: "a@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const book = (over: Partial<BookItem> = {}): BookItem => ({
  _id: "b1", title: "Things Fall Apart", authors: ["Chinua Achebe"], isbn: "9780385474542", publisher: "Heinemann", year: 1958, category: "Fiction", language: "English", shelf: "A1", description: "A classic.", price: 3500,
  copies: { total: 2, available: 1, onLoan: 1 }, ...over,
});
const loan = (over: Partial<LoanItem> = {}): LoanItem => ({
  _id: "l1", book: { id: "b1", title: "Things Fall Apart", authors: [] }, barcode: "LIB-000001", borrower: { id: "u9", name: "Zain Eze", role: "student" },
  issuedAt: "2026-11-01", dueDate: "2026-11-15", renewals: 0, returnedAt: null, outcome: null, overdueDays: 0, ...over,
});
const fine = (over: Partial<FineItem> = {}): FineItem => ({ _id: "f1", reason: "overdue", amount: 500, currency: "NGN", status: "unpaid", resolution: "", createdAt: "2026-11-02", resolvedAt: null, borrower: "Zain Eze", book: "Things Fall Apart", ...over });
const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, totalPages: 1 });
const mine = (over: Partial<MyLibrary> = {}): MyLibrary => ({ canBorrow: true, active: [loan()], history: [], fines: [], reservations: [], ...over });

function renderAt(url = "/dashboard/library") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><LibraryPage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(libraryApi, "books").mockResolvedValue({ ...page([book(), book({ _id: "b2", title: "Half of a Yellow Sun", authors: ["Chimamanda Adichie"], copies: { total: 1, available: 0, onLoan: 1 } })]), categories: ["Fiction", "Science"] });
  vi.spyOn(libraryApi, "book").mockResolvedValue({ book: book() });
  vi.spyOn(libraryApi, "me").mockResolvedValue(mine());
  vi.spyOn(libraryApi, "stats").mockResolvedValue({ titles: 120, copies: 340, onLoan: 18, overdue: 3, unpaidFines: 1500, reservations: 2 });
});
afterEach(() => { vi.restoreAllMocks(); role = "student"; });

describe("tabs by role", () => {
  it("students get the catalogue and their own library", async () => {
    renderAt();
    expect(await screen.findByRole("tab", { name: "My library" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Desk" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add a book/ })).not.toBeInTheDocument();
  });
  it("parents see their children's loans; the librarian gets the desk", async () => {
    role = "parent";
    const a = renderAt();
    expect(await screen.findByRole("tab", { name: "My children" })).toBeInTheDocument();
    a.unmount();
    role = "librarian";
    renderAt();
    for (const t of ["Catalogue", "Desk", "Loans", "Fines", "Settings"]) expect(await screen.findByRole("tab", { name: t })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Desk" })).toHaveAttribute("aria-selected", "true"); // the desk opens first
  });
});

describe("the catalogue", () => {
  it("lists books with how many are on the shelf, and passes axe", async () => {
    renderAt("/dashboard/library?tab=catalogue");
    const first = await screen.findByRole("button", { name: /Things Fall Apart by Chinua Achebe/ });
    expect(first).toHaveTextContent("1 on the shelf");
    expect(screen.getByRole("button", { name: /Half of a Yellow Sun/ })).toHaveTextContent("All out");
    expect(await violations()).toEqual([]);
  });

  it("searches and filters through the server", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(libraryApi, "books");
    renderAt("/dashboard/library?tab=catalogue");
    await screen.findByRole("button", { name: /Things Fall Apart/ });
    await user.type(screen.getByLabelText("Search the catalogue"), "achebe");
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ q: "achebe" })));
    await user.click(screen.getByRole("checkbox", { name: "On the shelf now" }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ available: true })));
  });

  it("explains an empty result differently from an empty library", async () => {
    vi.spyOn(libraryApi, "books").mockResolvedValue({ ...page([]), categories: [] });
    renderAt("/dashboard/library?tab=catalogue");
    expect(await screen.findByText("The catalogue is empty")).toBeInTheDocument();
  });

  it("a student can reserve a book that's all out, but not one on the shelf", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "book").mockResolvedValue({ book: book({ _id: "b2", title: "Half of a Yellow Sun", copies: { total: 1, available: 0, onLoan: 1 } }) });
    const reserve = vi.spyOn(libraryApi, "reserve").mockResolvedValue({ reservation: { _id: "r1" } });
    renderAt("/dashboard/library?tab=catalogue");
    await user.click(await screen.findByRole("button", { name: /Half of a Yellow Sun/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("status")).toHaveTextContent("All copies are out on loan");
    await user.click(within(dialog).getByRole("button", { name: "Reserve this book" }));
    await waitFor(() => expect(reserve).toHaveBeenCalledWith("b2"));
  });

  it("shows a queued reservation instead of the button, and parents never get one", async () => {
    vi.spyOn(libraryApi, "book").mockResolvedValue({ book: book({ copies: { total: 1, available: 0, onLoan: 1 }, reservation: "ready" }) });
    const user = userEvent.setup();
    const a = renderAt("/dashboard/library?tab=catalogue");
    await user.click(await screen.findByRole("button", { name: /Things Fall Apart/ }));
    expect(await screen.findByText("Ready for you at the desk")).toBeInTheDocument();
    a.unmount();
    role = "parent";
    vi.spyOn(libraryApi, "book").mockResolvedValue({ book: book({ copies: { total: 1, available: 0, onLoan: 1 } }) });
    renderAt("/dashboard/library?tab=catalogue");
    await user.click(await screen.findByRole("button", { name: /Things Fall Apart/ }));
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: "Reserve this book" })).not.toBeInTheDocument();
  });

  it("the desk sees every copy and who has it, and can add a book showing the new barcodes", async () => {
    role = "librarian";
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "book").mockResolvedValue({
      book: book(), copies: [
        { _id: "c1", barcode: "LIB-000001", status: "on_loan", note: "", loan: { id: "l1", borrower: "Zain Eze", dueDate: "2026-11-15" } },
        { _id: "c2", barcode: "LIB-000002", status: "available", note: "", loan: null },
      ], reservations: [{ _id: "r1", user: "Ada Eze", status: "waiting", since: "2026-11-01" }],
    });
    const create = vi.spyOn(libraryApi, "createBook").mockResolvedValue({ book: book(), barcodes: ["LIB-000010", "LIB-000011"] });
    renderAt("/dashboard/library?tab=catalogue");
    await user.click(await screen.findByRole("button", { name: /Things Fall Apart/ }));
    const copies = await screen.findByRole("list", { name: "Copies" });
    expect(within(copies).getByText(/Zain Eze, due/)).toBeInTheDocument();
    expect(screen.getByText(/Waiting for this book: Ada Eze/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: /Add a book/ }));
    const dialog = await screen.findByRole("dialog", { name: "Add a book" });
    await user.click(within(dialog).getByRole("button", { name: "Add book" }));
    expect(await within(dialog).findByText("Title is required")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Title/), "Purple Hibiscus");
    await user.type(within(dialog).getByLabelText("Author(s)"), "Chimamanda Adichie");
    await user.click(within(dialog).getByRole("button", { name: "Add book" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ title: "Purple Hibiscus", authors: "Chimamanda Adichie", copies: 1 })));
    const codes = await screen.findByRole("list", { name: "New barcodes" });
    expect(within(codes).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["LIB-000010", "LIB-000011"]);
  });
});

describe("my library", () => {
  it("shows books, due dates and overdue warnings, renews, and cancels a reservation", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "me").mockResolvedValue(mine({
      active: [loan({ _id: "l1" }), loan({ _id: "l2", book: { id: "b3", title: "Purple Hibiscus", authors: [] }, overdueDays: 4 })],
      reservations: [{ _id: "r1", status: "ready", book: { id: "b2", title: "Half of a Yellow Sun" } }],
      fines: [fine({ borrower: undefined })],
    }));
    const renew = vi.spyOn(libraryApi, "renew").mockResolvedValue({ loan: loan() });
    const cancel = vi.spyOn(libraryApi, "cancelReservation").mockResolvedValue({} as never);
    renderAt("/dashboard/library?tab=mine");
    expect(await screen.findByText("4 days overdue")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Renew Purple Hibiscus" })).toBeDisabled(); // overdue books can't be renewed
    await user.click(screen.getByRole("button", { name: "Renew Things Fall Apart" }));
    await waitFor(() => expect(renew).toHaveBeenCalledWith("l1"));
    expect(screen.getByText("Ready at the desk")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel reservation of Half of a Yellow Sun" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith("r1"));
    expect(screen.getByText("Fines to pay")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("has a friendly empty state", async () => {
    vi.spyOn(libraryApi, "me").mockResolvedValue(mine({ active: [] }));
    renderAt("/dashboard/library?tab=mine");
    expect(await screen.findByText("No books out")).toBeInTheDocument();
  });

  it("a parent sees each child's books and fines", async () => {
    role = "parent";
    vi.spyOn(libraryApi, "children").mockResolvedValue([{ student: { id: "s1", name: "Ada Eze" }, active: [loan({ overdueDays: 2 })], fines: [fine()] }, { student: { id: "s2", name: "Zain Eze" }, active: [], fines: [] }]);
    renderAt("/dashboard/library?tab=children");
    const ada = await screen.findByRole("region", { name: "Ada Eze" });
    expect(within(ada).getByText("2 days overdue")).toBeInTheDocument();
    expect(within(ada).getByText("Fines to pay")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Zain Eze" })).getByText(/No library books out/)).toBeInTheDocument();
  });
});

describe("the desk", () => {
  beforeEach(() => { role = "librarian"; });

  it("shows the numbers, and lends a book to a member found by name", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "members").mockResolvedValue([{ userId: "u9", name: "Zain Eze", kind: "student", code: "STU-2", detail: "Year 7", loans: 1, owes: 200 }]);
    const lend = vi.spyOn(libraryApi, "lend").mockResolvedValue({ loan: loan({ dueDate: "2026-11-20" }) });
    renderAt();
    expect(await screen.findByText("340")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Who is borrowing?"), "zain");
    await user.click(await screen.findByRole("button", { name: /Zain Eze/ }));
    expect(screen.getByRole("status")).toHaveTextContent("owes ₦200");
    await user.type(screen.getByLabelText("Book barcode"), "LIB-000001");
    await user.click(screen.getByRole("button", { name: "Lend" }));
    await waitFor(() => expect(lend).toHaveBeenCalledWith("LIB-000001", "u9"));
    expect(await screen.findByText(/lent to Zain Eze/)).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("asks for a borrower and a barcode, and shows the server's refusal", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "members").mockResolvedValue([{ userId: "u9", name: "Zain Eze", kind: "student", code: "STU-2", detail: "", loans: 3, owes: 0 }]);
    const lend = vi.spyOn(libraryApi, "lend").mockRejectedValue({ response: { data: { message: "Zain Eze already has 3 books out, which is the limit." } }, isAxiosError: true });
    renderAt();
    await user.click(await screen.findByRole("button", { name: "Lend" }));
    expect(await screen.findByText("Choose who is borrowing.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Who is borrowing?"), "zain");
    await user.click(await screen.findByRole("button", { name: /Zain Eze/ }));
    await user.click(screen.getByRole("button", { name: "Lend" }));
    expect(await screen.findByText("Scan or type the book's barcode.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Book barcode"), "LIB-000001");
    await user.click(screen.getByRole("button", { name: "Lend" }));
    expect(await screen.findByText(/which is the limit/)).toBeInTheDocument();
    expect(lend).toHaveBeenCalledTimes(1);
  });

  it("takes a book back: finds the loan, says if it's late, and confirms with the condition", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "lookup").mockResolvedValue({ barcode: "LIB-000001", status: "on_loan", book: { id: "b1", title: "Things Fall Apart", authors: [] }, loan: loan({ overdueDays: 3 }) });
    const back = vi.spyOn(libraryApi, "giveBack").mockResolvedValue({ loan: loan(), fines: [fine({ amount: 150 })], overdueDays: 3 });
    renderAt();
    await user.type(await screen.findByLabelText("Book barcode to return"), "LIB-000001");
    await user.click(screen.getByRole("button", { name: "Find" }));
    expect(await screen.findByText(/3 days late \(a fine will be added\)/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm return" }));
    await waitFor(() => expect(back).toHaveBeenCalledWith("l1", { outcome: "returned", damageFine: undefined, replacementCost: undefined }));
    expect(await screen.findByText(/Fines added: overdue ₦150/)).toBeInTheDocument();
  });

  it("a lost book asks for its replacement cost", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "lookup").mockResolvedValue({ barcode: "LIB-000001", status: "on_loan", book: { id: "b1", title: "Things Fall Apart", authors: [] }, loan: loan() });
    const back = vi.spyOn(libraryApi, "giveBack").mockResolvedValue({ loan: loan(), fines: [fine({ reason: "lost", amount: 4000 })], overdueDays: 0 });
    renderAt();
    await user.type(await screen.findByLabelText("Book barcode to return"), "LIB-000001");
    await user.click(screen.getByRole("button", { name: "Find" }));
    await user.selectOptions(await screen.findByLabelText("Condition"), "lost");
    await user.type(screen.getByLabelText("Replacement cost"), "4000");
    await user.click(screen.getByRole("button", { name: "Confirm return" }));
    await waitFor(() => expect(back).toHaveBeenCalledWith("l1", expect.objectContaining({ outcome: "lost", replacementCost: 4000 })));
  });

  it("says when a scanned book isn't on loan", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "lookup").mockResolvedValue({ barcode: "LIB-000002", status: "available", book: { id: "b1", title: "Things Fall Apart", authors: [] }, loan: null });
    renderAt();
    await user.type(await screen.findByLabelText("Book barcode to return"), "LIB-000002");
    await user.click(screen.getByRole("button", { name: "Find" }));
    expect(await screen.findByText(/isn't out on loan \(it's available\)/)).toBeInTheDocument();
  });

  it("lists loans by status with late ones flagged, and fines with pay and waive", async () => {
    const user = userEvent.setup();
    const loans = vi.spyOn(libraryApi, "loans").mockResolvedValue(page([loan({ overdueDays: 5 })]));
    renderAt("/dashboard/library?tab=loans");
    expect(await screen.findByText(/5d late/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Show"), "overdue");
    await waitFor(() => expect(loans).toHaveBeenLastCalledWith(expect.objectContaining({ status: "overdue" })));
  });

  it("settles and waives fines", async () => {
    const user = userEvent.setup();
    vi.spyOn(libraryApi, "fines").mockResolvedValue(page([fine(), fine({ _id: "f2", borrower: "Ada Eze", amount: 750 })]));
    const pay = vi.spyOn(libraryApi, "payFine").mockResolvedValue({ fine: fine() });
    const waive = vi.spyOn(libraryApi, "waiveFine").mockResolvedValue({ fine: fine() });
    vi.spyOn(window, "prompt").mockReturnValueOnce("Hospital stay");
    renderAt("/dashboard/library?tab=fines");
    await user.click(await screen.findByRole("button", { name: "Mark Zain Eze's fine as paid" }));
    await waitFor(() => expect(pay).toHaveBeenCalledWith("f1"));
    await user.click(screen.getByRole("button", { name: "Waive Ada Eze's fine" }));
    await waitFor(() => expect(waive).toHaveBeenCalledWith("f2", "Hospital stay"));
  });

  it("edits the lending rules", async () => {
    const user = userEvent.setup();
    const s = { studentLoanDays: 14, staffLoanDays: 28, studentMaxLoans: 3, staffMaxLoans: 10, maxRenewals: 2, finePerDay: 50, maxOverdueFine: 5000, blockAboveFine: 500, dueSoonDays: 2 };
    vi.spyOn(libraryApi, "settings").mockResolvedValue(s);
    const save = vi.spyOn(libraryApi, "saveSettings").mockResolvedValue(s);
    renderAt("/dashboard/library?tab=settings");
    const days = await screen.findByLabelText("Student loan period (days)");
    await user.clear(days);
    await user.type(days, "7");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ...s, studentLoanDays: 7 }));
  });
});
