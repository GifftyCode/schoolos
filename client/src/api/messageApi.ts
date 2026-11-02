import { api } from "./axios";
import type { ApiResponse } from "@/types/api";
import type { ChatMessage, ContactGroup, ConversationItem } from "@/types/messages";

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export const messageApi = {
  contacts: () => unwrap<{ contacts: ContactGroup[] }>(api.get("/messages/contacts")).then((d) => d.contacts),
  unreadCount: () => unwrap<{ unread: number }>(api.get("/messages/unread-count")).then((d) => d.unread),
  conversations: () => unwrap<{ conversations: ConversationItem[]; unread: number }>(api.get("/messages/conversations")),
  thread: (id: string, params: { before?: string; limit?: number } = {}) =>
    unwrap<{ conversation: ConversationItem; messages: ChatMessage[]; hasMore: boolean }>(api.get(`/messages/conversations/${id}`, { params })),
  start: (body: { studentId: string; recipientId: string; body: string }) =>
    unwrap<{ conversation: ConversationItem; message: ChatMessage }>(api.post("/messages/conversations", body)),
  send: (id: string, body: string) => unwrap<{ message: ChatMessage }>(api.post(`/messages/conversations/${id}/messages`, { body })),
  markRead: (id: string) => unwrap<{ unread: number }>(api.post(`/messages/conversations/${id}/read`)),
};
