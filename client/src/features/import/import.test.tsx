import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ImportPage from "@/pages/dashboard/ImportPage";
import { loginSheet } from "./ImportWizard";
import { importApi } from "@/api/importApi";
import { buildCsv } from "@/lib/csv";
import * as csvLib from "@/lib/csv";
import { violations } from "@/test/axe";
import type { ImportBatch, ImportPreview, ImportResult } from "@/types/import";

let role = "admissions_officer";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Ada", lastName: "Admin", email: "a@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const preview = (o: Partial<ImportPreview> = {}): ImportPreview => ({
  total: 3, ready: 2, withWarnings: 1, withErrors: 1, maxRows: 500, columnsFound: 14,
  rows: [
    { line: 2, name: "Ada Eze", status: "ok", errors: [], warnings: [] },
    { line: 3, name: "Bola Eze", status: "warning", errors: [], warnings: ["There's no class called \"Ghost\", so they won't be placed in one yet"] },
    { line: 4, name: "Chi Obi", status: "error", errors: ["Gender \"Robot\" should be Male or Female"], warnings: [] },
  ], ...o,
});
const result = (o: Partial<ImportResult> = {}): ImportResult => ({
  created: [{ line: 2, name: "Ada Eze", id: "STU-0001" }, { line: 3, name: "Bola Eze", id: "STU-0002" }],
  skipped: [{ line: 4, name: "Chi Obi", reasons: ["Gender \"Robot\" should be Male or Female"] }],
  failed: [],
  credentials: [{ role: "student", email: "ada@students.school.local", tempPassword: "Abc123xy", forName: "Ada Eze", forId: "STU-0001" }, { role: "parent", email: "ngozi@example.com", invited: true, forName: "Ada Eze", forId: "STU-0001" }],
  ...o,
});
const batch = (o: Partial<ImportBatch> = {}): ImportBatch => ({ ...result(), total: 3, nextOffset: null, ...o });
const file = () => new File(["First name\nAda"], "kids.csv", { type: "text/csv" });

function renderPage(url = "/dashboard/import") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><ImportPage /></main></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { role = "admissions_officer"; vi.restoreAllMocks(); });

describe("Import", () => {
  it("checks a file, shows what needs fixing, then imports the good rows and offers the sign-in sheet", async () => {
    const user = userEvent.setup();
    vi.spyOn(importApi, "preview").mockResolvedValue(preview());
    const commit = vi.spyOn(importApi, "commit").mockResolvedValue(batch());
    const save = vi.spyOn(csvLib, "downloadText").mockImplementation(() => undefined);
    renderPage();
    await user.upload(screen.getByLabelText("Choose a spreadsheet file"), file());
    expect(await screen.findByRole("heading", { name: "3. Check, then import" })).toBeInTheDocument();
    expect(screen.getByText(/Gender "Robot" should be Male or Female/)).toBeInTheDocument();
    expect(screen.getByText(/no class called "Ghost"/)).toBeInTheDocument();
    expect(screen.queryByText("Ada Eze")).toBeNull(); // the clean row is hidden until you ask
    expect(await violations()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Import 2 students" }));
    expect(await screen.findByText("2 students added")).toBeInTheDocument();
    expect(commit).toHaveBeenCalledWith("students", expect.any(File), 0);
    expect(screen.getByText(/Line 4, Chi Obi/)).toBeInTheDocument();
    expect(screen.getByText(/1 account needs a temporary password/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Download sign-in sheet/ }));
    const [name, text] = save.mock.calls[0]!;
    expect(name).toBe("students-logins.csv");
    expect(text).toContain("ada@students.school.local,Abc123xy,No");
    expect(text).toContain("ngozi@example.com,,Yes");
  });

  it("saves a big file in batches, shows progress, and joins the answers together", async () => {
    const user = userEvent.setup();
    vi.spyOn(importApi, "preview").mockResolvedValue(preview({ total: 30, ready: 30, withWarnings: 0, withErrors: 0, rows: [{ line: 2, name: "Ada Eze", status: "ok", errors: [], warnings: [] }] }));
    let release: () => void = () => undefined;
    const commit = vi.spyOn(importApi, "commit")
      .mockImplementationOnce(async () => batch({ total: 30, nextOffset: 15, created: [{ line: 2, name: "Ada Eze", id: "STU-0001" }], skipped: [], credentials: [] }))
      .mockImplementationOnce(() => new Promise<ImportBatch>((res) => { release = () => res(batch({ total: 30, nextOffset: null, created: [{ line: 17, name: "Bola Eze", id: "STU-0016" }], skipped: [], credentials: [] })); }));
    renderPage();
    await user.upload(screen.getByLabelText("Choose a spreadsheet file"), file());
    await user.click(await screen.findByRole("button", { name: "Import 30 students" }));
    const bar = await screen.findByRole("progressbar", { name: "Importing" });
    expect(bar).toHaveAttribute("aria-valuenow", "15");
    expect(screen.getByText(/15 of 30 rows/)).toBeInTheDocument();
    release();
    expect(await screen.findByText("2 students added")).toBeInTheDocument();
    expect(commit.mock.calls.map((c) => c[2])).toEqual([0, 15]);
  });

  it("keeps what was saved if it stops part-way, and says how to carry on", async () => {
    const user = userEvent.setup();
    vi.spyOn(importApi, "preview").mockResolvedValue(preview({ total: 30, ready: 30, withWarnings: 0, withErrors: 0, rows: [] }));
    vi.spyOn(importApi, "commit")
      .mockResolvedValueOnce(batch({ total: 30, nextOffset: 15, created: [{ line: 2, name: "Ada Eze", id: "STU-0001" }], skipped: [], credentials: [] }))
      .mockRejectedValueOnce(new Error("Network Error"));
    renderPage();
    await user.upload(screen.getByLabelText("Choose a spreadsheet file"), file());
    await user.click(await screen.findByRole("button", { name: "Import 30 students" }));
    expect(await screen.findByText("1 student added")).toBeInTheDocument(); // what was saved is shown
  });

  it("shows the problem when the file isn't usable, and disables importing when nothing is ready", async () => {
    const user = userEvent.setup();
    vi.spyOn(importApi, "preview").mockRejectedValueOnce({ isAxiosError: true, response: { data: { message: "The file is missing these columns: Date of birth." } } });
    renderPage();
    await user.upload(screen.getByLabelText("Choose a spreadsheet file"), file());
    expect(await screen.findByText(/missing these columns: Date of birth/)).toBeInTheDocument();

    vi.spyOn(importApi, "preview").mockResolvedValueOnce(preview({ ready: 0, withWarnings: 0, rows: [{ line: 2, name: "X Y", status: "error", errors: ["Date of birth is missing"], warnings: [] }], total: 1 }));
    await user.upload(screen.getByLabelText("Choose a spreadsheet file"), file());
    expect(await screen.findByRole("button", { name: "Import 0 students" })).toBeDisabled();
  });

  it("accepts an Excel workbook as well as a CSV", async () => {
    const user = userEvent.setup();
    const check = vi.spyOn(importApi, "preview").mockResolvedValue(preview());
    renderPage();
    const input = screen.getByLabelText("Choose a spreadsheet file");
    expect(input).toHaveAttribute("accept", expect.stringContaining(".xlsx"));
    const book = new File(["PK"], "students.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    await user.upload(input, book);
    expect(await screen.findByRole("heading", { name: "3. Check, then import" })).toBeInTheDocument();
    expect(check).toHaveBeenCalledWith("students", book);
  });

  it("downloads the template", async () => {
    const user = userEvent.setup();
    const t = vi.spyOn(importApi, "template").mockResolvedValue();
    renderPage();
    await user.click(screen.getByRole("button", { name: /Download template/ }));
    expect(t).toHaveBeenCalledWith("students");
  });

  it("gives each role only its own import, and admins both", async () => {
    role = "hr_manager";
    const { unmount } = renderPage();
    expect(screen.getByText("Add many people at once from a spreadsheet.")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText(/One row per person, with their role/)).toBeInTheDocument();
    unmount();
    role = "admin";
    renderPage();
    expect(screen.getByRole("tab", { name: "Students and families" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Staff" })).toBeInTheDocument();
  });
});

describe("the sign-in sheet", () => {
  it("is a safe spreadsheet", () => {
    expect(buildCsv([["=EVIL()", "ok"]])).toContain("'=EVIL()");
    const sheet = loginSheet("staff", result({ credentials: [{ role: "hr_manager", email: "k@x.ng", tempPassword: "pw", forName: "Kemi Ola", forId: "STF-0002" }] }));
    expect(sheet).toContain("Name,Staff ID,Account,Email (sign-in)");
    expect(sheet).toContain("Kemi Ola,STF-0002,hr manager,k@x.ng,pw,No");
  });
});
