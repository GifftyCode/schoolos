export interface Titled { title: string; text: string }
export interface Figure { value: string; label: string }
export interface SiteContent {
  hero: { eyebrow: string; headline: string; subline: string };
  stats: Figure[];
  about: { story: string; values: Titled[] };
  programmes: Titled[];
  admissions: { intro: string; steps: Titled[]; requirements: string[] };
  contact: { address: string; phone: string; email: string; hours: string };
  social: { facebook: string; instagram: string; x: string; youtube: string };
  seo: { title: string; description: string };
}
/** What was saved (any part may be missing) and what the site shows for it, defaults included. */
export interface SiteContentResponse { saved: Partial<{ [K in keyof SiteContent]: Partial<SiteContent[K]> | SiteContent[K] }>; effective: SiteContent & { name: string; short: string } }
export type PostKind = "news" | "event" | "achievement";
export interface Photo { id: string; alt: string; caption: string; width: number; height: number; gallery: boolean; order: number; isHero: boolean; createdAt: string }
export interface Post { cover: string | null; id: string; title: string; slug: string; kind: PostKind; summary: string; body: string; status: "draft" | "published"; publishedAt: string | null; eventDate: string | null; updatedAt: string; createdAt: string }
export type EnquiryStatus = "new" | "replied" | "closed";
export interface Enquiry { id: string; name: string; email: string; phone: string; interest: "admissions" | "visit" | "general"; yearGroup: string; message: string; status: EnquiryStatus; note: string; handledAt: string | null; createdAt: string }
export interface Paged<T> { items: T[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
