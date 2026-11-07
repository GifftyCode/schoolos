import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { violations } from "@/test/axe";

const sig = vi.hoisted(() => ({ mine: vi.fn(), image: vi.fn(), save: vi.fn(), remove: vi.fn(), verify: vi.fn() }));
const rc = vi.hoisted(() => ({ sign: vi.fn(), unsign: vi.fn(), signClass: vi.fn() }));
vi.mock("@/api/signatureApi", () => ({ signatureApi: sig }));
vi.mock("@/api/reportCardApi", () => ({ reportCardApi: rc }));

import { SignPanel, type CardSignature } from "./SignPanel";
import { SignatureModal } from "./SignatureModal";
import VerifyPage from "@/pages/VerifyPage";

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={client()}><main>{ui}</main></QueryClientProvider>);
const signature = (over: Partial<CardSignature> = {}): CardSignature => ({ as: "classTeacher", title: "Class teacher", name: "Ade Tutor", at: "2026-11-07T10:00:00Z", valid: true, mine: true, ...over });
const panel = (over: Partial<React.ComponentProps<typeof SignPanel>> = {}) => <SignPanel studentId="s1" academicYearId="y1" termId="t1" signatures={[]} signAs={["classTeacher"]} verifyCode={null} onChanged={() => {}} {...over} />;

beforeEach(() => { Object.values(sig).forEach((f) => f.mockReset()); Object.values(rc).forEach((f) => f.mockReset()); sig.mine.mockResolvedValue({ has: true, width: 200, height: 80, updatedAt: "now" }); sig.image.mockResolvedValue("blob:x"); });

describe("signing a card", () => {
  it("signs as class teacher with the signature on file, then reloads", async () => {
    rc.sign.mockResolvedValue({});
    const onChanged = vi.fn();
    const user = userEvent.setup();
    wrap(panel({ onChanged }));
    await user.click(await screen.findByRole("button", { name: "Sign as Class teacher" }));
    await waitFor(() => expect(rc.sign).toHaveBeenCalledWith("s1", { academicYearId: "y1", termId: "t1", as: "classTeacher" }));
    expect(onChanged).toHaveBeenCalled();
  });
  it("asks for a signature first when none is on file", async () => {
    sig.mine.mockResolvedValue({ has: false, width: null, height: null, updatedAt: null });
    wrap(panel());
    expect(await screen.findByRole("button", { name: "Add my signature first" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sign as/ })).not.toBeInTheDocument();
  });
  it("shows who has signed, flags a signature that no longer counts, and offers to sign again", async () => {
    wrap(panel({ signatures: [signature({ valid: false })] }));
    expect(await screen.findByText(/Ade Tutor/)).toBeInTheDocument();
    expect(screen.getByText(/no longer counts/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Sign again as Class teacher" })).toBeEnabled();
  });
  it("a valid signature disables signing and can be withdrawn by its owner only", async () => {
    rc.unsign.mockResolvedValue({});
    const user = userEvent.setup();
    const { rerender } = wrap(panel({ signatures: [signature(), signature({ as: "principal", title: "Principal", name: "Head", mine: false })], verifyCode: "K7QM-4XH2-9T" }));
    expect(await screen.findByRole("button", { name: "Signed as Class teacher" })).toBeDisabled();
    expect(screen.getByText("K7QM-4XH2-9T")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    expect(screen.getAllByRole("button", { name: "Withdraw" })).toHaveLength(1); // only the signer's own
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(rc.unsign).toHaveBeenCalledWith("s1", { academicYearId: "y1", termId: "t1", as: "classTeacher" }));
    rerender(<QueryClientProvider client={client()}><main>{panel({ signatures: [], signAs: [] })}</main></QueryClientProvider>);
  });
  it("shows nothing to someone who can't sign and where nothing is signed", () => {
    const { container } = wrap(panel({ signatures: [], signAs: [] }));
    expect(container.querySelector("section")).toBeNull();
  });
  it("shows a server refusal inline", async () => {
    rc.sign.mockRejectedValue({ response: { data: { message: "There are no approved results to sign yet." } }, isAxiosError: true });
    const user = userEvent.setup();
    wrap(panel());
    await user.click(await screen.findByRole("button", { name: "Sign as Class teacher" }));
    expect(await screen.findByText(/no approved results/)).toBeInTheDocument();
  });
});

describe("keeping a signature", () => {
  const pngFile = () => new File([new Uint8Array([137, 80, 78, 71])], "me.png", { type: "image/png" });
  it("uploads a PNG and saves it", async () => {
    sig.mine.mockResolvedValue({ has: false, width: null, height: null, updatedAt: null });
    sig.save.mockResolvedValue(null);
    const onClose = vi.fn();
    const user = userEvent.setup();
    wrap(<SignatureModal open onClose={onClose} />);
    await user.upload(await screen.findByLabelText(/upload an image of your signature/i), pngFile());
    await user.click(await screen.findByRole("button", { name: "Save signature" }));
    await waitFor(() => expect(sig.save).toHaveBeenCalledWith(expect.stringMatching(/^data:image\/png;base64,/)));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
  it("refuses a file that isn't a PNG and keeps Save disabled until there is something to save", async () => {
    sig.mine.mockResolvedValue({ has: false, width: null, height: null, updatedAt: null });
    const user = userEvent.setup({ applyAccept: false });
    wrap(<SignatureModal open onClose={() => {}} />);
    expect(await screen.findByRole("button", { name: "Save signature" })).toBeDisabled();
    await user.upload(screen.getByLabelText(/upload an image of your signature/i), new File(["x"], "me.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText("Please choose a PNG image.")).toBeInTheDocument();
    expect(sig.save).not.toHaveBeenCalled();
  });
  it("shows the signature on file and can remove it", async () => {
    sig.remove.mockResolvedValue(null);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    wrap(<SignatureModal open onClose={() => {}} />);
    expect(await screen.findByAltText("Your saved signature")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(sig.remove).toHaveBeenCalled());
  });
});

describe("the public check page", () => {
  const mount = (code = "K7QM-4XH2-9T") => render(<QueryClientProvider client={client()}><MemoryRouter initialEntries={[`/verify/${code}`]}><Routes><Route path="/verify/:code" element={<VerifyPage />} /></Routes></MemoryRouter></QueryClientProvider>);
  const result = (over = {}) => ({ school: "Ivory Hall", document: "Report card", term: "Term 1", year: "2026/2027", student: "A. O.", published: true, valid: true, signatures: [{ title: "Class teacher", name: "Ade Tutor", at: "2026-11-07T10:00:00Z", valid: true }], ...over });

  it("says a genuine card is genuine, with initials only", async () => {
    sig.verify.mockResolvedValue(result());
    mount();
    expect(await screen.findByText("This report card is genuine and unchanged.")).toBeInTheDocument();
    expect(screen.getByText("A. O.")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
  it("warns when a card has changed since signing", async () => {
    sig.verify.mockResolvedValue(result({ valid: false, signatures: [{ title: "Class teacher", name: "Ade Tutor", at: "2026-11-07T10:00:00Z", valid: false }] }));
    mount();
    expect(await screen.findByText("This report card can't be confirmed.")).toBeInTheDocument();
    expect(screen.getByText(/changed since it was signed/)).toBeInTheDocument();
  });
  it("explains an unknown code", async () => {
    sig.verify.mockRejectedValue({ response: { status: 404, data: { message: "nope" } }, isAxiosError: true });
    mount("ZZZZ-ZZZZ-ZZ");
    expect(await screen.findByText("Not found")).toBeInTheDocument();
  });
});
