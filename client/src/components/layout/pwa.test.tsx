import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OfflineBanner } from "./OfflineBanner";
import { InstallPrompt } from "./InstallPrompt";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { violations } from "@/test/axe";

let role = "parent";
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { _id: "u1", role } }) }));

const setOnline = (v: boolean) => Object.defineProperty(navigator, "onLine", { value: v, configurable: true });
afterEach(() => { setOnline(true); vi.restoreAllMocks(); role = "parent"; });

describe("OfflineBanner", () => {
  it("appears when the connection drops and goes when it returns", () => {
    setOnline(true);
    render(<OfflineBanner />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => { setOnline(false); window.dispatchEvent(new Event("offline")); });
    expect(screen.getByRole("status")).toHaveTextContent(/You're offline/);
    act(() => { setOnline(true); window.dispatchEvent(new Event("online")); });
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("tells a teacher they can still take registers, and everyone else what won't work", () => {
    setOnline(false);
    role = "teacher";
    const { unmount } = render(<OfflineBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/You can still take registers/);
    unmount();
    role = "accountant";
    render(<OfflineBanner />);
    expect(screen.getByRole("status")).toHaveTextContent(/changes can't be saved/);
  });

  it("starts visible if the page opens with no connection, and is accessible", async () => {
    setOnline(false);
    const { container } = render(<main><OfflineBanner /></main>);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

describe("InstallPrompt", () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* ignore */ } });

  it("shows nothing until the browser says the app can be installed", () => {
    render(<InstallPrompt />);
    expect(screen.queryByRole("region", { name: "Install the app" })).toBeNull();
  });

  it("offers an Install button when the browser allows it, and asks the browser to show its own dialog", async () => {
    const user = userEvent.setup();
    render(<InstallPrompt />);
    const prompt = vi.fn().mockResolvedValue(undefined);
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: "accepted" as const }) });
    act(() => { window.dispatchEvent(e); });
    expect(e.defaultPrevented).toBe(true); // we show our own button instead of the browser's mini-bar
    await user.click(await screen.findByRole("button", { name: "Install" }));
    expect(prompt).toHaveBeenCalled();
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("region", { name: "Install the app" })).toBeNull(); // installed: gone
  });

  it("stays dismissed once dismissed", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<InstallPrompt />);
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: "dismissed" as const }) });
    act(() => { window.dispatchEvent(e); });
    await user.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(localStorage.getItem("ih-install-dismissed")).toBe("1");
    unmount();
    render(<InstallPrompt />);
    act(() => { window.dispatchEvent(e); });
    expect(screen.queryByRole("region", { name: "Install the app" })).toBeNull();
  });
});

describe("friendly errors offline", () => {
  it("explains a network failure in plain words", () => {
    expect(getErrorMessage({ code: "ERR_NETWORK", message: "Network Error" })).toMatch(/Check your internet connection/);
    expect(getErrorMessage({ message: "Network Error" })).toMatch(/can't reach the school's system/);
  });
  it("still shows the server's own message when there is one", () => {
    expect(getErrorMessage({ response: { data: { message: "Incorrect email or password" } }, code: "ERR_BAD_REQUEST" })).toBe("Incorrect email or password");
  });
});
