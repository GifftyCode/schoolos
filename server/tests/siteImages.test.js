import { describe, it, expect, beforeEach } from "vitest";
import mongoose from "mongoose";
import NewsPost from "../models/NewsPost.js";
import SiteContent from "../models/SiteContent.js";
import SiteImage from "../models/SiteImage.js";
import { clearSiteCache } from "../services/site.js";
import { imageInfo } from "../utils/imageInfo.js";
import { ROLES } from "../utils/roles.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";
import { jpeg, png, svg, webp } from "./helpers/images.js";

let admin, teacher, principal;
const as = async (role) => { const user = await createUser(role); return { user, h: bearer((await loginAs(user)).token) }; };
const upload = (u, { full = jpeg(1600, 1000, 5000), thumb = jpeg(640, 400, 2000), alt = "Pupils in the science lab", gallery = false, caption, fullType = "image/jpeg", thumbType = "image/jpeg" } = {}) => {
  let r = api().post("/api/site/images").set(u.h).field("alt", alt).field("gallery", String(gallery));
  if (caption) r = r.field("caption", caption);
  if (full) r = r.attach("full", full, { filename: "full.jpg", contentType: fullType });
  if (thumb) r = r.attach("thumb", thumb, { filename: "thumb.jpg", contentType: thumbType });
  return r;
};
const cms = (u, method, path, body) => api()[method](`/api/site${path}`).set(u.h).send(body);

beforeEach(async () => {
  clearSiteCache();
  admin = await as(ROLES.ADMIN); teacher = await as(ROLES.TEACHER); principal = await as(ROLES.PRINCIPAL);
});

describe("telling pictures apart", () => {
  it("reads kind and size from the bytes themselves", () => {
    expect(imageInfo(png(800, 600))).toEqual({ mime: "image/png", width: 800, height: 600 });
    expect(imageInfo(jpeg(1600, 900))).toEqual({ mime: "image/jpeg", width: 1600, height: 900 });
    expect(imageInfo(webp(1200, 800))).toEqual({ mime: "image/webp", width: 1200, height: 800 });
    expect(imageInfo(svg())).toBeNull();
    expect(imageInfo(Buffer.from("MZ" + "x".repeat(60)))).toBeNull();
    expect(imageInfo(Buffer.alloc(10))).toBeNull();
    expect(imageInfo(null)).toBeNull();
  });
});

describe("uploading", () => {
  it("stores both sizes and never returns the picture data in lists", async () => {
    const res = await upload(admin, { gallery: true, caption: "Science week" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.data.image).toMatchObject({ alt: "Pupils in the science lab", caption: "Science week", width: 1600, height: 1000, gallery: true });
    const list = (await cms(admin, "get", "/images")).body.data;
    expect(list.images).toHaveLength(1);
    expect(JSON.stringify(list)).not.toMatch(/"data"|buffer/i);
    const saved = await SiteImage.findOne().select("+full.data +thumb.data");
    expect(saved.full.mime).toBe("image/jpeg");
    expect(saved.thumb).toMatchObject({ width: 640, height: 400 });
  });

  it("accepts PNG and WebP too", async () => {
    expect((await upload(admin, { full: png(1200, 800), thumb: png(600, 400), fullType: "image/png", thumbType: "image/png" })).status).toBe(201);
    expect((await upload(admin, { full: webp(1200, 800), thumb: webp(600, 400), fullType: "image/webp", thumbType: "image/webp" })).status).toBe(201);
  });

  it("decides by the real bytes, not the claimed type or file name", async () => {
    const fake = await upload(admin, { full: svg(), thumb: svg() }); // claims to be a JPEG
    expect(fake.status).toBe(400);
    expect(fake.body.message).toMatch(/isn't a JPEG, PNG or WebP/);
    const text = await upload(admin, { full: Buffer.from("hello world, definitely not a picture at all"), thumb: jpeg() });
    expect(text.status).toBe(400);
    const svgType = await upload(admin, { full: svg(), thumb: svg(), fullType: "image/svg+xml", thumbType: "image/svg+xml" });
    expect(svgType.status).toBe(400);
    expect(svgType.body.message).toMatch(/JPEG, PNG or WebP/);
    expect(await SiteImage.countDocuments()).toBe(0);
  });

  it("refuses oversized files and pictures, and incomplete uploads", async () => {
    expect((await upload(admin, { full: jpeg(1600, 1000, 1_900_000) })).status).toBe(400); // too many bytes
    expect((await upload(admin, { full: jpeg(5000, 3000, 100) })).status).toBe(400); // too many pixels
    expect((await upload(admin, { thumb: jpeg(2000, 1500, 100) })).status).toBe(400); // the preview isn't small
    expect((await upload(admin, { thumb: null })).status).toBe(400);
    expect((await upload(admin, { full: null })).status).toBe(400);
  });

  it("needs a description of the picture", async () => {
    const res = await upload(admin, { alt: "x" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Describe the picture/);
  });

  it("is for editors only", async () => {
    expect((await upload(teacher)).status).toBe(403);
    expect((await api().post("/api/site/images")).status).toBe(401);
    expect((await upload(principal)).status).toBe(201);
  });
});

describe("serving pictures to everyone", () => {
  let id;
  beforeEach(async () => { id = (await upload(admin, { gallery: true })).body.data.image.id; });

  it("serves the right file with a year-long cache and safe headers", async () => {
    const full = await api().get(`/media/${id}/full`).buffer(true).parse((res, cb) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect(full.status).toBe(200);
    expect(full.headers["content-type"]).toBe("image/jpeg");
    expect(full.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(full.headers["x-content-type-options"]).toBe("nosniff");
    expect(full.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(imageInfo(full.body)).toMatchObject({ width: 1600, height: 1000 });
    const thumb = await api().get(`/media/${id}/thumb`).buffer(true).parse((res, cb) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect(imageInfo(thumb.body).width).toBe(640);
  });

  it("answers 304 when the browser already has it", async () => {
    const first = await api().get(`/media/${id}/thumb`);
    const again = await api().get(`/media/${id}/thumb`).set("If-None-Match", first.headers.etag);
    expect(again.status).toBe(304);
  });

  it("gives a plain 404 for anything else", async () => {
    expect((await api().get(`/media/${new mongoose.Types.ObjectId()}/full`)).status).toBe(404);
    expect((await api().get(`/media/${id}/huge`)).status).toBe(404);
    expect((await api().get("/media/not-an-id/full")).status).toBe(404);
  });
});

describe("on the website", () => {
  let id;
  beforeEach(async () => { id = (await upload(admin, { gallery: true, alt: "Assembly in the school hall <b>", caption: "Monday assembly" })).body.data.image.id; });

  it("shows the front-page photo with its real size, a picture for link previews, and loads it first", async () => {
    expect((await cms(admin, "put", "/hero-image", { imageId: id })).status).toBe(200);
    const home = (await api().get("/")).text;
    expect(home).toContain("hero-in has-media");
    expect(home).toContain(`src="/media/${id}/thumb"`);
    expect(home).toContain(`srcset="/media/${id}/thumb 640w, /media/${id}/full 1600w"`);
    expect(home).toContain('width="1600" height="1000"');
    expect(home).toContain('alt="Assembly in the school hall &lt;b&gt;"'); // escaped
    expect(home).toContain('fetchpriority="high"');
    expect(home).toMatch(new RegExp(`property="og:image" content="http[^"]*/media/${id}/full"`));
    expect(home).toContain('name="twitter:card" content="summary_large_image"');
    expect(home).toContain(`rel="preload" as="image" href="/media/${id}/thumb"`);
  });

  it("has no picture tags until a photo is chosen", async () => {
    const home = (await api().get("/")).text;
    expect(home).not.toContain("has-media");
    expect(home).not.toContain("og:image");
    expect(home).toContain('name="twitter:card" content="summary"');
  });

  it("editing the words never removes the front-page photo", async () => {
    await cms(admin, "put", "/hero-image", { imageId: id });
    await cms(admin, "put", "/content", { hero: { headline: "A fresh headline" } });
    const home = (await api().get("/")).text;
    expect(home).toContain("A fresh headline");
    expect(home).toContain("has-media");
  });

  it("builds a gallery page and a menu link, with lazy loading, captions and links to the big photo", async () => {
    const gallery = (await api().get("/gallery")).text;
    expect(gallery).toContain('<h1>Life at the school</h1>');
    expect(gallery).toContain(`href="/media/${id}/full"`);
    expect(gallery).toContain("Monday assembly");
    expect(gallery).toContain('loading="lazy"');
    expect((await api().get("/")).text).toContain('<a href="/gallery">Gallery</a>');
    expect((await api().get("/sitemap.xml")).text).toContain("/gallery</loc>");
    expect((await api().get("/")).text).toContain("A look around"); // a few photos on the front page too
  });

  it("hides the gallery link and says so politely when there are no photos", async () => {
    await cms(admin, "patch", `/images/${id}`, { gallery: false });
    expect((await api().get("/")).text).not.toContain('href="/gallery"');
    expect((await api().get("/gallery")).text).toContain("Photos will appear here soon");
    expect((await api().get("/sitemap.xml")).text).not.toContain("/gallery");
  });

  it("puts a cover on a news post and its card", async () => {
    const post = (await cms(admin, "post", "/news", { title: "Science week", summary: "A week of experiments", body: "Come and see what we have been doing this term.", publish: true, coverId: id })).body.data.post;
    expect(post.cover).toBe(id);
    const page = (await api().get(`/news/${post.slug}`)).text;
    expect(page).toContain('class="post-cover"');
    expect(page).toContain(`og:image" content="http`);
    expect(page).toContain('property="og:type" content="article"');
    expect((await api().get("/news")).text).toContain('class="card card-pic"');
    // an edit that doesn't mention the cover keeps it; null removes it
    expect((await cms(admin, "patch", `/news/${post.id}`, { summary: "Updated summary here" })).body.data.post.cover).toBe(id);
    expect((await cms(admin, "patch", `/news/${post.id}`, { coverId: null })).body.data.post.cover).toBeNull();
    expect((await cms(admin, "post", "/news", { title: "Bad cover", summary: "Summary here ok", body: "Body text of the post goes here.", coverId: String(new mongoose.Types.ObjectId()) })).status).toBe(400);
  });
});

describe("managing photos", () => {
  it("edits the description, caption, order and whether it's in the gallery", async () => {
    const id = (await upload(admin)).body.data.image.id;
    const res = await cms(admin, "patch", `/images/${id}`, { alt: "Year 7 football team", caption: "Winners", gallery: true, order: 3 });
    expect(res.body.data.image).toMatchObject({ alt: "Year 7 football team", caption: "Winners", gallery: true, order: 3 });
    expect((await cms(admin, "patch", `/images/${id}`, { alt: "x" })).status).toBe(400);
    expect((await cms(teacher, "patch", `/images/${id}`, { gallery: true })).status).toBe(403);
    expect((await cms(admin, "patch", `/images/${new mongoose.Types.ObjectId()}`, { gallery: true })).status).toBe(404);
  });

  it("marks which photo is on the front page", async () => {
    const a = (await upload(admin)).body.data.image.id, b = (await upload(admin)).body.data.image.id;
    await cms(admin, "put", "/hero-image", { imageId: b });
    const list = (await cms(admin, "get", "/images")).body.data.images;
    expect(list.find((i) => i.id === b).isHero).toBe(true);
    expect(list.find((i) => i.id === a).isHero).toBe(false);
    await cms(admin, "put", "/hero-image", { imageId: null });
    expect((await api().get("/")).text).not.toContain("has-media");
    expect((await cms(admin, "put", "/hero-image", { imageId: String(new mongoose.Types.ObjectId()) })).status).toBe(400);
  });

  it("deleting a photo takes it off every page that used it", async () => {
    const id = (await upload(admin, { gallery: true })).body.data.image.id;
    await cms(admin, "put", "/hero-image", { imageId: id });
    const post = (await cms(admin, "post", "/news", { title: "With cover", summary: "A summary goes here", body: "Body of the post goes here today.", publish: true, coverId: id })).body.data.post;
    expect((await cms(admin, "delete", `/images/${id}`)).status).toBe(200);
    expect((await api().get(`/media/${id}/full`)).status).toBe(404);
    expect((await NewsPost.findById(post.id)).cover).toBeNull();
    expect((await SiteContent.findOne()).hero.image).toBeNull();
    const home = (await api().get("/")).text;
    expect(home).not.toContain("has-media");
    expect(home).not.toContain('href="/gallery"');
    expect((await api().get(`/news/${post.slug}`)).status).toBe(200);
  });

  it("limits how many photos are kept", async () => {
    const full = jpeg(1600, 1000, 10), thumb = jpeg(640, 400, 10);
    await SiteImage.insertMany(Array.from({ length: 150 }, (_, i) => ({ alt: `Photo ${i}`, width: 10, height: 10, full: { mime: "image/jpeg", size: 1, data: full }, thumb: { mime: "image/jpeg", size: 1, data: thumb } })));
    const res = await upload(admin);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/up to 150 photos/);
  });
});
