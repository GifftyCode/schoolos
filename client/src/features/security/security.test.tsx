import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LoginPage from "@/pages/auth/LoginPage";
import SecurityPage from "@/pages/dashboard/SecurityPage";
import { ProtectedRoute } from "@/routes/ProtectedRoute";
import { Routes, Route } from "react-router-dom";
import { twoFactorApi, authApi } from "@/api/authApi";
import { violations } from "@/test/axe";

let role = "teacher";
let twoFactor: { enabled: boolean; required: boolean } = { enabled: false, required: false };
const login = vi.fn();
const completeTwoFactor = vi.fn();
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "u1", firstName: "Hope", lastName: "Okafor", email: "h@x.ng", role, isActive: true, isEmailVerified: true, createdAt: "", twoFactor }, booting: false, setUser: vi.fn(), login, completeTwoFactor }),
}));

const status = (o = {}) => ({ enabled: false, required: false, enabledAt: null, backupCodesLeft: 0, ...o });
function wrap(ui: React.ReactNode, url = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main>{ui}</main></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => {
  role = "teacher"; twoFactor = { enabled: false, required: false };
  vi.restoreAllMocks(); login.mockReset(); completeTwoFactor.mockReset();
  vi.spyOn(authApi, "me").mockResolvedValue({ success: true, data: { user: {} as never } } as never);
});

describe("signing in with a code", () => {
  async function passwordStep(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(/Email address/), "h@x.ng");
    await user.type(screen.getByLabelText(/^Password/), "Str0ng-Pass-123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
  }

  it("asks for the code after the password, then signs in", async () => {
    const user = userEvent.setup();
    login.mockResolvedValue({ challengeToken: "chal-1" });
    completeTwoFactor.mockResolvedValue({});
    wrap(<LoginPage />);
    await passwordStep(user);
    expect(await screen.findByRole("heading", { name: "Check your phone" })).toBeInTheDocument();
    expect(await violations()).toEqual([]);
    await user.type(screen.getByLabelText(/6-digit code/), "123456");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));
    await waitFor(() => expect(completeTwoFactor).toHaveBeenCalledWith("chal-1", "123456"));
  });

  it("switches to a backup code, shows a wrong-code message, and can go back", async () => {
    const user = userEvent.setup();
    login.mockResolvedValue({ challengeToken: "chal-1" });
    completeTwoFactor.mockRejectedValue({ isAxiosError: true, response: { status: 401, data: { message: "That code isn't right. Check the code in your app and try again." } } });
    wrap(<LoginPage />);
    await passwordStep(user);
    await user.click(await screen.findByRole("button", { name: "Use a backup code" }));
    await user.type(screen.getByLabelText(/Backup code/), "k7m2q-9xw4d");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByText(/That code isn't right/)).toBeInTheDocument();
    expect(completeTwoFactor).toHaveBeenCalledWith("chal-1", "k7m2q-9xw4d");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("starts over when the sign-in has expired", async () => {
    const user = userEvent.setup();
    login.mockResolvedValue({ challengeToken: "chal-1" });
    completeTwoFactor.mockRejectedValue({ isAxiosError: true, response: { status: 401, data: { message: "That sign-in has expired. Please start again." } } });
    wrap(<LoginPage />);
    await passwordStep(user);
    await user.type(await screen.findByLabelText(/6-digit code/), "123456");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });
});

describe("the Security page", () => {
  it("walks through setup: QR code, confirm, then backup codes that must be saved first", async () => {
    const user = userEvent.setup();
    vi.spyOn(twoFactorApi, "status").mockResolvedValue(status());
    vi.spyOn(twoFactorApi, "setup").mockResolvedValue({ secret: "ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567", uri: "otpauth://x", qr: "data:image/png;base64,AAAA" });
    const enable = vi.spyOn(twoFactorApi, "enable").mockResolvedValue({ backupCodes: ["aaaaa-bbbbb", "ccccc-ddddd"] });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    wrap(<SecurityPage />);
    await user.click(await screen.findByRole("button", { name: "Set up two-factor" }));
    const dialog = await screen.findByRole("dialog", { name: "Set up two-factor sign-in" });
    expect(await within(dialog).findByAltText(/QR code/)).toBeInTheDocument();
    expect(within(dialog).getByText(/ABCD EFGH/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/6-digit code/), "654321");
    await user.click(within(dialog).getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(enable).toHaveBeenCalledWith("654321"));
    const done = await screen.findByRole("dialog", { name: "Two-factor sign-in is on" });
    expect(within(done).getByText("aaaaa-bbbbb")).toBeInTheDocument();
    const finish = within(done).getByRole("button", { name: "Copy or download them first" });
    expect(finish).toBeDisabled();
    await user.click(within(done).getByRole("button", { name: "Copy" }));
    expect(await within(done).findByRole("button", { name: "I've saved them" })).toBeEnabled();
  });

  it("turns off with password and code, but not for roles that must keep it", async () => {
    const user = userEvent.setup();
    vi.spyOn(twoFactorApi, "status").mockResolvedValue(status({ enabled: true, backupCodesLeft: 1, enabledAt: "2026-11-01T10:00:00Z" }));
    const off = vi.spyOn(twoFactorApi, "disable").mockResolvedValue({ success: true, data: null } as never);
    const { unmount } = wrap(<SecurityPage />);
    expect(await screen.findByText(/1 backup code left/)).toBeInTheDocument();
    expect(screen.getByText(/Get new ones soon/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Your password/), "Str0ng-Pass-123");
    await user.type(within(dialog).getByLabelText(/Code from your app/), "123456");
    await user.click(within(dialog).getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(off).toHaveBeenCalledWith("Str0ng-Pass-123", "123456"));
    unmount();

    vi.spyOn(twoFactorApi, "status").mockResolvedValue(status({ enabled: true, required: true, backupCodesLeft: 8 }));
    wrap(<SecurityPage />);
    expect(await screen.findByText(/must keep this on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn off" })).toBeNull();
  });

  it("tells a required role they must set it up", async () => {
    vi.spyOn(twoFactorApi, "status").mockResolvedValue(status({ required: true }));
    wrap(<SecurityPage />);
    expect(await screen.findByText("Your role requires two-factor sign-in")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("lets an administrator reset someone, after confirming", async () => {
    const user = userEvent.setup();
    role = "admin";
    vi.spyOn(twoFactorApi, "status").mockResolvedValue(status({ enabled: true, required: true, backupCodesLeft: 5 }));
    const { privacyApi } = await import("@/api/privacyApi");
    vi.spyOn(privacyApi, "people").mockResolvedValue([{ id: "p1", name: "Tola Teacher", email: "t@x.ng", role: "teacher" }]);
    const reset = vi.spyOn(twoFactorApi, "reset").mockResolvedValue({ success: true, message: "Reset" } as never);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    wrap(<SecurityPage />);
    await user.type(await screen.findByLabelText("Find a person"), "tola");
    await user.click(await screen.findByRole("button", { name: "Reset two-factor for Tola Teacher" }));
    await waitFor(() => expect(reset).toHaveBeenCalledWith("p1"));
  });
});

describe("the gate for roles that must use it", () => {
  const tree = () => (
    <Routes>
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<p>Dashboard</p>} />
        <Route path="/dashboard/security" element={<p>Security screen</p>} />
      </Route>
    </Routes>
  );
  it("sends them to the Security page until it's on", () => {
    role = "admin"; twoFactor = { enabled: false, required: true };
    wrap(tree(), "/dashboard");
    expect(screen.getByText("Security screen")).toBeInTheDocument();
  });
  it("lets them through once it's on, and never gates others", () => {
    role = "admin"; twoFactor = { enabled: true, required: true };
    wrap(tree(), "/dashboard");
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });
});
