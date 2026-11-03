import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { Providers } from "@/app/Providers";
import { notificationApi } from "@/api/notificationApi";
import { violations } from "@/test/axe";
import NotificationsPage from "@/pages/dashboard/NotificationsPage";
import { NotificationBell } from "./NotificationBell";
import { timeAgo } from "./meta";
import type { NotificationItem, NotificationPreferences } from "@/types/notifications";

const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  _id: "n1", category: "attendance", title: "Ada was marked absent today", body: "Ada Eze was marked absent.", link: "/dashboard/attendance",
  read: false, createdAt: new Date().toISOString(), ...over,
});
const prefs = (over: Partial<NotificationPreferences> = {}): NotificationPreferences => ({
  categories: [
    { id: "attendance", label: "Attendance", description: "When your child is marked absent.", channels: { inApp: true, email: true, sms: false, whatsapp: false } },
    { id: "fees", label: "Fees and payments", description: "Invoices and payments.", channels: { inApp: true, email: false, sms: false, whatsapp: false } },
  ],
  phone: "", phoneUsable: false, emailAvailable: true, smsAvailable: false, whatsappAvailable: false, whatsappConsent: false, ...over,
});

function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }
const renderBell = () => render(
  <Providers><MemoryRouter><NotificationBell /><Routes><Route path="*" element={<Where />} /></Routes></MemoryRouter></Providers>
);

beforeEach(() => {
  vi.spyOn(notificationApi, "unreadCount").mockResolvedValue(3);
  vi.spyOn(notificationApi, "list").mockResolvedValue({ items: [item()], hasMore: false, unread: 3 });
});
afterEach(() => vi.restoreAllMocks());

describe("timeAgo", () => {
  const now = new Date("2026-10-31T12:00:00Z").getTime();
  const ago = (ms: number) => new Date(now - ms).toISOString();
  it("reads naturally", () => {
    expect(timeAgo(ago(10_000), now)).toBe("Just now");
    expect(timeAgo(ago(5 * 60_000), now)).toBe("5 min ago");
    expect(timeAgo(ago(3 * 3600_000), now)).toBe("3 h ago");
    expect(timeAgo(ago(30 * 3600_000), now)).toBe("Yesterday");
    expect(timeAgo(ago(3 * 86400_000), now)).toBe("3 days ago");
    expect(timeAgo(ago(20 * 86400_000), now)).toMatch(/Oct 2026/);
  });
});

describe("NotificationBell", () => {
  it("shows the unread count in its accessible name", async () => {
    renderBell();
    expect(await screen.findByRole("button", { name: "Notifications, 3 unread" })).toBeInTheDocument();
  });

  it("has no count badge or unread wording when all caught up", async () => {
    vi.spyOn(notificationApi, "unreadCount").mockResolvedValue(0);
    renderBell();
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });

  it("opens, lists notifications, marks one read and follows its link", async () => {
    const user = userEvent.setup();
    const markRead = vi.spyOn(notificationApi, "markRead").mockResolvedValue({ unread: 2 });
    renderBell();
    await user.click(await screen.findByRole("button", { name: /Notifications, 3 unread/ }));
    await user.click(await screen.findByRole("button", { name: /Ada was marked absent today/ }));
    expect(markRead).toHaveBeenCalledWith("n1");
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard/attendance");
  });

  it("does not follow a link that isn't an in-app path", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationApi, "list").mockResolvedValue({ items: [item({ link: "https://evil.example", read: true })], hasMore: false, unread: 0 });
    renderBell();
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    await user.click(await screen.findByRole("button", { name: /Ada was marked absent today/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/");
    expect(screen.getByTestId("where")).not.toHaveTextContent("evil");
  });

  it("marks everything read", async () => {
    const user = userEvent.setup();
    const all = vi.spyOn(notificationApi, "markAllRead").mockResolvedValue({ unread: 0 });
    renderBell();
    await user.click(await screen.findByRole("button", { name: /Notifications, 3 unread/ }));
    await user.click(await screen.findByRole("button", { name: /Mark all read/ }));
    expect(all).toHaveBeenCalled();
  });

  it("shows a friendly empty state", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationApi, "list").mockResolvedValue({ items: [], hasMore: false, unread: 0 });
    renderBell();
    await user.click(await screen.findByRole("button", { name: /Notifications/ }));
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
  });
});

describe("NotificationsPage", () => {
  const page = () => render(<Providers><MemoryRouter><main><NotificationsPage /></main></MemoryRouter></Providers>);

  it("shows the inbox and passes axe", async () => {
    vi.spyOn(notificationApi, "preferences").mockResolvedValue(prefs());
    page();
    expect(await screen.findByText("Ada was marked absent today")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("filters to unread", async () => {
    const user = userEvent.setup();
    page();
    await screen.findByText("Ada was marked absent today");
    await user.click(screen.getByRole("button", { name: "Unread" }));
    await waitFor(() => expect(notificationApi.list).toHaveBeenLastCalledWith({ unread: true, limit: 20 }));
  });

  it("saves a preference toggle for one topic and channel only", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationApi, "preferences").mockResolvedValue(prefs());
    const save = vi.spyOn(notificationApi, "savePreferences").mockResolvedValue(prefs());
    page();
    await user.click(await screen.findByRole("tab", { name: "Preferences" }));
    await user.click(await screen.findByRole("switch", { name: "Fees and payments by email" }));
    expect(save).toHaveBeenCalledWith({ preferences: { fees: { email: true } } });
  });

  it("is honest when email or SMS can't be delivered", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationApi, "preferences").mockResolvedValue(prefs({ emailAvailable: false }));
    page();
    await user.click(await screen.findByRole("tab", { name: "Preferences" }));
    expect(await screen.findByText(/Email delivery isn't set up/)).toBeInTheDocument();
    expect(screen.getByText(/SMS alerts aren't switched on/)).toBeInTheDocument();
  });

  it("saves a phone number and shows the server's complaint about a bad one", async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationApi, "preferences").mockResolvedValue(prefs());
    const save = vi.spyOn(notificationApi, "savePreferences")
      .mockRejectedValueOnce({ response: { data: { message: "Enter a valid phone number" } }, isAxiosError: true })
      .mockResolvedValueOnce(prefs({ phone: "08031234567", phoneUsable: true }));
    page();
    await user.click(await screen.findByRole("tab", { name: "Preferences" }));
    const field = await screen.findByLabelText("Mobile number");
    await user.type(field, "123");
    await user.click(screen.getByRole("button", { name: "Save number" }));
    expect(await screen.findByText("Enter a valid phone number")).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, "08031234567");
    await user.click(screen.getByRole("button", { name: "Save number" }));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith({ phone: "08031234567" }));
  });

  describe("WhatsApp", () => {
    const open = async (over: Partial<NotificationPreferences>) => {
      const user = userEvent.setup();
      vi.spyOn(notificationApi, "preferences").mockResolvedValue(prefs(over));
      page();
      await user.click(await screen.findByRole("tab", { name: "Preferences" }));
      return user;
    };

    it("stays out of the way when the school hasn't set WhatsApp up", async () => {
      await open({});
      expect(await screen.findByText("What you hear about, and how")).toBeInTheDocument();
      expect(screen.queryByText("Yes, message me on WhatsApp")).toBeNull();
      expect(screen.queryByRole("switch", { name: /by WhatsApp/ })).toBeNull();
    });

    it("asks for permission first: topics stay locked until they agree", async () => {
      const user = await open({ whatsappAvailable: true, phone: "0803 555 0101", phoneUsable: true });
      const box = await screen.findByRole("checkbox", { name: /Yes, message me on WhatsApp/ });
      expect(box).not.toBeChecked();
      expect(screen.getByText(/Reply STOP to any message/)).toBeInTheDocument();
      expect(screen.getByRole("switch", { name: "Attendance by WhatsApp" })).toBeDisabled();
      const save = vi.spyOn(notificationApi, "savePreferences").mockResolvedValue(prefs({ whatsappAvailable: true, whatsappConsent: true, phone: "0803 555 0101", phoneUsable: true }));
      await user.click(box);
      expect(save).toHaveBeenCalledWith({ whatsappConsent: true });
    });

    it("lets them choose topics once they've agreed, and withdraw", async () => {
      const user = await open({ whatsappAvailable: true, whatsappConsent: true, phone: "0803 555 0101", phoneUsable: true });
      const save = vi.spyOn(notificationApi, "savePreferences").mockResolvedValue(prefs({ whatsappAvailable: true, whatsappConsent: true }));
      await user.click(await screen.findByRole("switch", { name: "Attendance by WhatsApp" }));
      expect(save).toHaveBeenCalledWith({ preferences: { attendance: { whatsapp: true } } });
      await user.click(screen.getByRole("checkbox", { name: /Yes, message me on WhatsApp/ }));
      expect(save).toHaveBeenLastCalledWith({ whatsappConsent: false });
    });

    it("needs a saved phone number before it can be turned on, and passes accessibility checks", async () => {
      await open({ whatsappAvailable: true });
      expect(await screen.findByRole("checkbox", { name: /Yes, message me on WhatsApp/ })).toBeDisabled();
      expect(screen.getByText(/Add and save your mobile number above first/)).toBeInTheDocument();
      expect(await violations()).toEqual([]);
    });
  });
});
