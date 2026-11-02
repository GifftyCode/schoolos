import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MessagesPage from "@/pages/dashboard/MessagesPage";
import { messageApi } from "@/api/messageApi";
import { violations } from "@/test/axe";
import type { ChatMessage, ContactGroup, ConversationItem } from "@/types/messages";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { _id: "me", firstName: "Ngozi", lastName: "Eze", email: "n@e.ng", role: "parent", isActive: true, isEmailVerified: true, createdAt: "" } }),
}));

const convo = (over: Partial<ConversationItem> = {}): ConversationItem => ({
  _id: "c1", with: { id: "t1", name: "Ade Tutor", role: "teacher" }, student: { id: "s1", name: "Ada Eze", className: "Year 7" },
  lastMessageAt: new Date().toISOString(), lastMessagePreview: "Ada did well today", lastFromMe: false, unread: 2, ...over,
});
const msgs: ChatMessage[] = [
  { _id: "m1", sender: "me", body: "Is Ada coping with fractions?", createdAt: "2026-11-02T09:00:00Z" },
  { _id: "m2", sender: "t1", body: "Yes, she did well today.", createdAt: "2026-11-02T10:30:00Z" },
];
const contacts: ContactGroup[] = [{ student: { id: "s1", name: "Ada Eze", className: "Year 7" }, people: [
  { userId: "t1", name: "Ade Tutor", role: "teacher", label: "Class teacher" }, { userId: "t2", name: "Bisi Maths", role: "teacher", label: "Mathematics" },
] }];

function renderAt(url = "/dashboard/messages") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}><main><MessagesPage /></main></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(messageApi, "conversations").mockResolvedValue({ conversations: [convo()], unread: 1 });
  vi.spyOn(messageApi, "thread").mockResolvedValue({ conversation: convo({ unread: 0 }), messages: msgs, hasMore: false });
  vi.spyOn(messageApi, "contacts").mockResolvedValue(contacts);
  vi.spyOn(messageApi, "markRead").mockResolvedValue({ unread: 0 });
});
afterEach(() => vi.restoreAllMocks());

describe("conversation list", () => {
  it("shows who, about whom, a preview and the unread count, and passes axe", async () => {
    renderAt();
    const item = await screen.findByRole("button", { name: /Ade Tutor/ });
    expect(item).toHaveTextContent("About Ada Eze");
    expect(item).toHaveTextContent("Ada did well today");
    expect(item).toHaveTextContent("2 unread");
    expect(screen.getByText("Select a conversation")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });

  it("has an empty state that points at starting one", async () => {
    vi.spyOn(messageApi, "conversations").mockResolvedValue({ conversations: [], unread: 0 });
    renderAt();
    expect(await screen.findByText("No conversations yet")).toBeInTheDocument();
  });
});

describe("a thread", () => {
  it("opens from the list, shows both sides, and marks it read", async () => {
    const user = userEvent.setup();
    vi.spyOn(messageApi, "thread").mockResolvedValue({ conversation: convo({ unread: 2 }), messages: msgs, hasMore: false });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /Ade Tutor/ }));
    const log = await screen.findByRole("log", { name: "Messages with Ade Tutor" });
    expect(within(log).getByText("Is Ada coping with fractions?")).toBeInTheDocument();
    expect(within(log).getByText("Yes, she did well today.")).toBeInTheDocument();
    await waitFor(() => expect(messageApi.markRead).toHaveBeenCalledWith("c1"));
    expect(await violations()).toEqual([]);
  });

  it("opens straight to a thread from a notification link", async () => {
    renderAt("/dashboard/messages?c=c1");
    expect(await screen.findByRole("log", { name: /Ade Tutor/ })).toBeInTheDocument();
    expect(screen.getByText(/about Ada Eze \(Year 7\)/)).toBeInTheDocument();
    expect(messageApi.markRead).not.toHaveBeenCalled(); // nothing unread
  });

  it("sends on Enter, keeps Shift+Enter for new lines, and clears the box", async () => {
    const user = userEvent.setup();
    const send = vi.spyOn(messageApi, "send").mockResolvedValue({ message: { _id: "m3", sender: "me", body: "x", createdAt: "" } });
    renderAt("/dashboard/messages?c=c1");
    const box = await screen.findByRole("textbox", { name: "Message" });
    await user.type(box, "Thank you{Shift>}{Enter}{/Shift}Speak soon");
    expect(box).toHaveValue("Thank you\nSpeak soon");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(send).toHaveBeenCalledWith("c1", "Thank you\nSpeak soon"));
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("won't send an empty message", async () => {
    const send = vi.spyOn(messageApi, "send");
    renderAt("/dashboard/messages?c=c1");
    expect(await screen.findByRole("button", { name: "Send message" })).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps what you typed and explains when sending fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(messageApi, "send").mockRejectedValue({ response: { data: { message: "This conversation has ended" } }, isAxiosError: true });
    renderAt("/dashboard/messages?c=c1");
    const box = await screen.findByRole("textbox", { name: "Message" });
    await user.type(box, "Hello");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("This conversation has ended")).toBeInTheDocument();
    expect(box).toHaveValue("Hello");
  });
});

describe("new message", () => {
  it("preselects a lone child, lets you choose the teacher, and opens the new thread", async () => {
    const user = userEvent.setup();
    const start = vi.spyOn(messageApi, "start").mockResolvedValue({ conversation: convo({ _id: "c9" }), message: msgs[0]! });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /New message/ }));
    const dialog = await screen.findByRole("dialog", { name: "New message" });
    await waitFor(() => expect(within(dialog).getByLabelText(/About/)).toHaveValue("s1"));
    await user.selectOptions(within(dialog).getByLabelText(/To/), "t2");
    await user.type(within(dialog).getByLabelText(/^Message/), "Quick question about homework");
    await user.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith({ studentId: "s1", recipientId: "t2", body: "Quick question about homework" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("log")).toBeInTheDocument(); // moved into the new thread (c9)
  });

  it("asks for a recipient and a message before sending", async () => {
    const user = userEvent.setup();
    const start = vi.spyOn(messageApi, "start");
    renderAt();
    await user.click(await screen.findByRole("button", { name: /New message/ }));
    const dialog = await screen.findByRole("dialog", { name: "New message" });
    await within(dialog).findByLabelText(/To/);
    await user.click(within(dialog).getByRole("button", { name: "Send" }));
    expect(await within(dialog).findByText("Choose who to message")).toBeInTheDocument();
    expect(within(dialog).getByText("Write a message")).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it("shows the server's reason if it's refused", async () => {
    const user = userEvent.setup();
    vi.spyOn(messageApi, "start").mockRejectedValue({ response: { data: { message: "You can't message this person about this student" } }, isAxiosError: true });
    renderAt();
    await user.click(await screen.findByRole("button", { name: /New message/ }));
    const dialog = await screen.findByRole("dialog", { name: "New message" });
    await user.selectOptions(await within(dialog).findByLabelText(/To/), "t1");
    await user.type(within(dialog).getByLabelText(/^Message/), "Hi");
    await user.click(within(dialog).getByRole("button", { name: "Send" }));
    expect(await within(dialog).findByText("You can't message this person about this student")).toBeInTheDocument();
  });

  it("says so when there is nobody to message", async () => {
    const user = userEvent.setup();
    vi.spyOn(messageApi, "contacts").mockResolvedValue([]);
    renderAt();
    await user.click(await screen.findByRole("button", { name: /New message/ }));
    expect(await screen.findByText(/nobody to message yet/)).toBeInTheDocument();
  });
});
