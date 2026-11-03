import { describe, it, expect, beforeEach } from "vitest";
import NewsPost from "../models/NewsPost.js";
import Enquiry from "../models/Enquiry.js";
import Notification from "../models/Notification.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { clearSiteCache } from "../services/site.js";
import { renderRichText, plainText, slugify } from "../services/richText.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

let ctx;
const as = async (role) => { const user = await createUser(role); return { user, h: bearer((await loginAs(user)).token) }; };
const cms = (u, method, path, body) => api()[method](`/api/site${path}`).set(u.h).send(body);
const long = " with enough words to pass";
const draft = (over = {}) => ({ title: "Founders' Day", summary: "Join us for a day of celebration", body: `Come along${long} the checks.`, ...over });
const form = (over = {}) => ({ name: "Mrs Eze", email: "mum@example.com", message: "I would like to visit the school next term.", interest: "visit", t: String(Date.now() - 10_000), ...over });
const send = (body) => api().post("/contact").type("form").send(body);

beforeEach(async () => {
  clearSiteCache();
  ctx = { admin: await as(ROLES.ADMIN), principal: await as(ROLES.PRINCIPAL), officer: await as(ROLES.ADMISSIONS_OFFICER), teacher: await as(ROLES.TEACHER), parent: await as(ROLES.PARENT) };
});

describe("rich text", () => {
  it("escapes everything and only allows the few formats we offer", () => {
    expect(renderRichText("<script>alert(1)</script>")).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
    expect(renderRichText("a **bold** and *soft* word")).toBe("<p>a <strong>bold</strong> and <em>soft</em> word</p>");
    expect(renderRichText("- one\n- two")).toBe("<ul><li>one</li><li>two</li></ul>");
    expect(renderRichText("first\n\nsecond")).toBe("<p>first</p>\n<p>second</p>");
    expect(renderRichText("[home](https://x.ng)")).toContain('<a href="https://x.ng" rel="noopener noreferrer" target="_blank">home</a>');
  });
  it("won't make links out of scripts or odd schemes", () => {
    for (const bad of ["[x](javascript:alert(1))", "[x](data:text/html,hi)", '[x](https://a.ng" onclick="alert(1))']) expect(renderRichText(bad)).not.toMatch(/<a |onclick="/);
  });
  it("makes plain text and slugs", () => {
    expect(plainText("**Hello** [world](https://x.ng)\n\nmore text here", 20)).toBe("Hello world more…");
    expect(slugify("Founders' Day: 2026!")).toBe("founders-day-2026");
    expect(slugify("???")).toBe("post");
  });
});

describe("the public pages", () => {
  it("shows a finished home page with defaults, SEO tags and structured data, to anyone", async () => {
    const res = await api().get("/");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.headers["cache-control"]).toContain("public");
    expect(res.text).toContain("<h1>Where curious children become confident leaders</h1>");
    expect(res.text).toMatch(/<title>.*Nigerian–British curriculum school<\/title>/);
    expect(res.text).toContain('<link rel="canonical" href="http');
    expect(res.text).toContain('property="og:title"');
    expect(res.text).toContain('"@type":"EducationalOrganization"');
    expect(res.text).toContain('rel="stylesheet" href="/site-assets/site.css');
    expect(res.text).toContain('<html lang="en-NG">');
    expect(res.text).not.toMatch(/<script(?![^>]*ld\+json)/); // no JavaScript at all
  });

  it("serves every section", async () => {
    for (const [path, text] of [["/about", "What we stand for"], ["/admissions", "How to apply"], ["/news", "What&#39;s happening"], ["/contact", "Send message"]]) {
      const res = await api().get(path);
      expect(res.status, path).toBe(200);
      expect(res.text, path).toContain(text);
      expect(res.text.match(/<h1/g), path).toHaveLength(1);
    }
    expect((await api().get("/site-assets/site.css")).status).toBe(200);
  });

  it("has a friendly 404 for pages and a JSON 404 for the API", async () => {
    const page = await api().get("/nope");
    expect(page.status).toBe(404);
    expect(page.text).toContain("couldn&#39;t find that page");
    expect(page.text).toContain('content="noindex"');
    const json = await api().get("/api/nope");
    expect(json.status).toBe(404);
    expect(json.body.success).toBe(false);
  });

  it("publishes robots.txt and a sitemap", async () => {
    expect((await api().get("/robots.txt")).text).toMatch(/Disallow: \/api\/[\s\S]*Sitemap: http.*\/sitemap\.xml/);
    const map = (await api().get("/sitemap.xml")).text;
    expect(map).toContain("<urlset");
    expect(map).toContain("/admissions</loc>");
  });
});

describe("running the site", () => {
  it("lets leaders edit the words, and the page changes at once", async () => {
    const res = await cms(ctx.principal, "put", "/content", { hero: { headline: "Excellence <em>with</em> heart" }, contact: { phone: "0803 555 0101", address: "12 Admiralty Way, Lekki" } });
    expect(res.status).toBe(200);
    const home = (await api().get("/")).text;
    expect(home).toContain("<h1>Excellence &lt;em&gt;with&lt;/em&gt; heart</h1>");
    expect(home).toContain("12 Admiralty Way, Lekki");
    expect(home).toContain("Nursery"); // untouched fields keep their defaults
    const saved = (await cms(ctx.admin, "get", "/content")).body.data;
    expect(saved.saved.hero.headline).toBe("Excellence <em>with</em> heart");
    expect(saved.effective.hero.subline).toBeTruthy();
  });

  it("rejects bad links and too many items", async () => {
    expect((await cms(ctx.admin, "put", "/content", { social: { facebook: "javascript:alert(1)" } })).status).toBe(400);
    expect((await cms(ctx.admin, "put", "/content", { stats: Array(5).fill({ value: "1", label: "x" }) })).status).toBe(400);
  });

  it("keeps drafts private and shows published posts everywhere they should be", async () => {
    const d = (await cms(ctx.admin, "post", "/news", draft())).body.data.post;
    expect(d.status).toBe("draft");
    expect((await api().get(`/news/${d.slug}`)).status).toBe(404);
    expect((await api().get("/news")).text).not.toContain("Founders");
    expect((await api().get("/sitemap.xml")).text).not.toContain(d.slug);

    const pub = await cms(ctx.admin, "patch", `/news/${d.id}`, { publish: true });
    expect(pub.body.data.post.status).toBe("published");
    const page = await api().get(`/news/${d.slug}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain("<h1>Founders&#39; Day</h1>");
    expect(page.text).toContain('"@type":"Article"');
    expect(page.text).toContain('property="og:type" content="article"');
    expect((await api().get("/")).text).toContain("Founders&#39; Day");
    expect((await api().get("/sitemap.xml")).text).toContain(`/news/${d.slug}</loc>`);

    await cms(ctx.admin, "patch", `/news/${d.id}`, { publish: false });
    expect((await api().get(`/news/${d.slug}`)).status).toBe(404);
  });

  it("escapes post text and never lets an editor inject markup", async () => {
    const p = (await cms(ctx.admin, "post", "/news", draft({ title: "<img src=x onerror=alert(1)>", body: `<script>alert(1)</script>${long} the checks.`, publish: true }))).body.data.post;
    const page = (await api().get(`/news/${p.slug}`)).text;
    expect(page).not.toContain("<script>alert");
    expect(page).not.toContain("<img src=x");
  });

  it("gives each post its own address and never changes a published one", async () => {
    const a = (await cms(ctx.admin, "post", "/news", draft({ publish: true }))).body.data.post;
    const b = (await cms(ctx.admin, "post", "/news", draft())).body.data.post;
    expect(b.slug).toBe(`${a.slug}-2`);
    const renamed = (await cms(ctx.admin, "patch", `/news/${a.id}`, { title: "A completely new title" })).body.data.post;
    expect(renamed.slug).toBe(a.slug);
    expect(renamed.kind).toBe("news"); // an edit doesn't reset other fields
    expect(renamed.status).toBe("published");
  });

  it("lists events with their date, pages the news and deletes", async () => {
    for (let i = 0; i < 10; i++) await NewsPost.create({ title: `Story ${i}`, slug: `story-${i}`, summary: "A short summary here", body: "Body text goes here for the story.", status: "published", publishedAt: new Date(Date.now() - i * 1000), author: ctx.admin.user._id });
    const p1 = (await api().get("/news")).text, p2 = (await api().get("/news?page=2")).text;
    expect(p1).toContain("Story 0"); expect(p1).not.toContain("Story 9"); expect(p1).toContain("Older →");
    expect(p2).toContain("Story 9"); expect(p2).toContain('content="noindex"');
    const ev = (await cms(ctx.admin, "post", "/news", draft({ kind: "event", eventDate: "2026-12-05T09:00:00Z", publish: true }))).body.data.post;
    expect((await api().get(`/news/${ev.slug}`)).text).toContain("Takes place on");
    expect((await cms(ctx.admin, "delete", `/news/${ev.id}`)).status).toBe(200);
    expect((await api().get(`/news/${ev.slug}`)).status).toBe(404);
  });

  it("only lets the right people in", async () => {
    for (const u of [ctx.teacher, ctx.parent, ctx.officer]) {
      expect((await cms(u, "put", "/content", {})).status).toBe(403);
      expect((await cms(u, "post", "/news", draft())).status).toBe(403);
    }
    expect((await api().get("/api/site/content")).status).toBe(401);
    expect((await cms(ctx.officer, "get", "/enquiries")).status).toBe(200);
    expect((await cms(ctx.teacher, "get", "/enquiries")).status).toBe(403);
  });
});

describe("the contact form", () => {
  it("saves the message, thanks the visitor and tells the admissions team", async () => {
    const res = await send(form());
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/contact?sent=1");
    expect(await Enquiry.countDocuments()).toBe(1);
    expect((await api().get("/contact?sent=1")).text).toContain("Thank you.");
    expect(await Notification.countDocuments({ user: ctx.officer.user._id, category: "admissions" })).toBe(1);
    expect(await Notification.countDocuments({ user: ctx.admin.user._id, category: "admissions" })).toBe(1);
    const list = (await cms(ctx.officer, "get", "/enquiries")).body.data;
    expect(list.items[0]).toMatchObject({ name: "Mrs Eze", interest: "visit", status: "new" });
    expect(list.newCount).toBe(1);
  });

  it("shows what to fix and keeps what was typed", async () => {
    const res = await send(form({ email: "nope", message: "short", name: "<b>X</b>" }));
    expect(res.status).toBe(422);
    expect(res.text).toContain("Please enter a valid email address");
    expect(res.text).toContain("Please write a few words");
    expect(res.text).toContain("&lt;b&gt;X&lt;/b&gt;");
    expect(await Enquiry.countDocuments()).toBe(0);
  });

  it("quietly drops robots (hidden field, or posted instantly)", async () => {
    expect((await send(form({ website: "http://spam.example" }))).status).toBe(303);
    expect((await send(form({ t: String(Date.now()) }))).status).toBe(303);
    expect(await Enquiry.countDocuments()).toBe(0);
  });

  it("lets the team mark enquiries as handled", async () => {
    await send(form());
    const e = (await Enquiry.findOne());
    const res = await cms(ctx.officer, "patch", `/enquiries/${e._id}`, { status: "replied", note: "Called on Monday" });
    expect(res.body.data.enquiry).toMatchObject({ status: "replied", note: "Called on Monday" });
    expect((await cms(ctx.officer, "get", "/enquiries?status=new")).body.data.items).toHaveLength(0);
    expect((await cms(ctx.officer, "patch", `/enquiries/${e._id}`, { status: "bogus" })).status).toBe(400);
  });
});

describe("the school's own name", () => {
  it("comes from settings", async () => {
    const s = await SchoolSettings.getSettings();
    s.schoolName = "Crown Heights College"; s.shortName = "Crown Heights"; await s.save();
    clearSiteCache();
    const home = (await api().get("/")).text;
    expect(home).toContain("Crown Heights College");
    expect(home).toContain('aria-label="Crown Heights College home"');
  });
});
