export type AnnouncementStatus = "draft" | "published" | "archived";
export type AnnouncementPriority = "normal" | "urgent";

export interface Announcement {
  _id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  status: AnnouncementStatus;
  audienceRoles: string[];
  classes: string[];
  expiresAt: string | null;
  publishedAt: string | null;
  sortAt: string;
  createdAt: string;
  /** Only sent to leaders. */
  delivery?: { audience: number; inApp: number; emails: number; sms: number };
  readCount?: number;
}

export interface AnnouncementInput {
  title: string;
  body: string;
  priority: AnnouncementPriority;
  audienceRoles: string[];
  classes: string[];
  expiresAt: string | null;
}

export interface AudiencePreview {
  total: number;
  byRole: Record<string, number>;
}
