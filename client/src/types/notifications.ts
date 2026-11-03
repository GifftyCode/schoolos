export type NotificationCategory =
  | "attendance" | "results" | "fees" | "admissions" | "assignments" | "behaviour" | "announcements" | "messages" | "leave" | "payroll" | "library" | "transport" | "health" | "inventory" | "boarding" | "privacy";

export interface NotificationItem {
  _id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationItem[];
  hasMore: boolean;
  unread: number;
}

export interface ChannelPrefs { inApp: boolean; email: boolean; sms: boolean; whatsapp: boolean }

export interface NotificationPreferences {
  categories: { id: NotificationCategory; label: string; description: string; channels: ChannelPrefs }[];
  phone: string;
  phoneUsable: boolean;
  emailAvailable: boolean;
  smsAvailable: boolean;
  whatsappAvailable: boolean;
  /** The person has agreed to be messaged on WhatsApp (and hasn't withdrawn). */
  whatsappConsent: boolean;
}
