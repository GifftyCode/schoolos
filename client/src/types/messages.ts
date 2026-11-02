export interface ConversationItem {
  _id: string;
  with: { id: string; name: string; role: string };
  student: { id: string; name: string; className: string };
  lastMessageAt: string;
  lastMessagePreview: string;
  lastFromMe: boolean;
  unread: number;
}

export interface ChatMessage {
  _id: string;
  sender: string;
  body: string;
  createdAt: string;
}

export interface ContactGroup {
  student: { id: string; name: string; className: string };
  people: { userId: string; name: string; role: string; label: string }[];
}
