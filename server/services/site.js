import SchoolSettings from "../models/SchoolSettings.js";
import SiteContent from "../models/SiteContent.js";
import NewsPost from "../models/NewsPost.js";
import { env } from "../config/env.js";
import { esc, plainText, renderRichText } from "./richText.js";

const KIND = { news: "News", event: "Event", achievement: "Achievement" };
const fmtDate = (d) => new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" }).format(new Date(d));
const isoDay = (d) => new Date(d).toISOString();
const listOr = (v, fallback) => (Array.isArray(v) && v.length ? v : fallback);
const has = (v) => typeof v === "string" && v.trim().length > 0;

/** What the school has written, with a finished-looking default for anything left empty. */
export function withDefaults(c, settings) {
  const name = settings.schoolName;
  const short = settings.shortName || name;
  return {
    name, short,
    hero: {
      eyebrow: has(c.hero?.eyebrow) ? c.hero.eyebrow : "Nursery · Primary · Secondary",
      headline: has(c.hero?.headline) ? c.hero.headline : "Where curious children become confident leaders",
      subline: has(c.hero?.subline) ? c.hero.subline : `${name} blends the Nigerian and British curricula in a caring, disciplined community, so every child is known, challenged and prepared for the world.`,
    },
    stats: listOr(c.stats, [{ value: "Nigerian–British", label: "Blended curriculum" }, { value: "Day & boarding", label: "For every family" }, { value: "Small classes", label: "Every child known" }]),
    about: {
      story: has(c.about?.story) ? c.about.story : `${name} was founded on a simple belief: that a child learns best when they feel safe, known and stretched.\n\nOur teachers combine the rigour of the Nigerian and British curricula with real care for each child, from their first day in the early years to the moment they sit their final examinations.`,
      values: listOr(c.about?.values, [{ title: "Character first", text: "Integrity, respect and responsibility sit beside every lesson." }, { title: "Academic excellence", text: "High expectations, expert teaching and honest feedback." }, { title: "A caring community", text: "Families, teachers and pupils working as one." }]),
    },
    programmes: listOr(c.programmes, [
      { title: "Early years", text: "Play-led learning that builds language, number and confidence." },
      { title: "Primary", text: "A strong foundation in literacy, numeracy, science and the arts." },
      { title: "Secondary", text: "Rigorous preparation for national and international examinations." },
      { title: "Boarding", text: "A warm, supervised home from home with house parents who know every child." },
    ]),
    admissions: {
      intro: has(c.admissions?.intro) ? c.admissions.intro : "We welcome families who share our values. Applying takes a few minutes online, and our admissions team will guide you through each step.",
      steps: listOr(c.admissions?.steps, [{ title: "Apply online", text: "Create a parent account and complete the application form." }, { title: "Submit documents", text: "Upload your child's birth certificate and recent school reports." }, { title: "Meet us", text: "Your child joins an interview and a short assessment." }, { title: "Receive your offer", text: "We confirm our decision and help you secure the place." }]),
      requirements: listOr(c.admissions?.requirements, ["Birth certificate", "Two recent passport photographs", "Last two school reports", "Immunisation record"]),
    },
    contact: { address: c.contact?.address || settings.address || "", phone: c.contact?.phone || settings.phone || "", email: c.contact?.email || settings.email || "", hours: c.contact?.hours || "Monday to Friday, 8:00am to 4:00pm" },
    social: { facebook: c.social?.facebook || "", instagram: c.social?.instagram || "", x: c.social?.x || "", youtube: c.social?.youtube || "" },
    seo: { title: c.seo?.title || `${name}: Nigerian–British curriculum school`, description: c.seo?.description || plainText(`${name} offers the Nigerian and British curricula with day and boarding places. Apply online and meet our admissions team.`, 170) },
  };
}

// Every visitor to every page needs this, so keep it for a few seconds; editing the site clears it straight away.
let siteCache = null;
export const clearSiteCache = () => { siteCache = null; };
export async function loadSite() {
  if (siteCache && siteCache.until > Date.now()) return siteCache.value;
  const [settings, content] = await Promise.all([SchoolSettings.getSettings(), SiteContent.getContent()]);
  const value = withDefaults(content, settings);
  siteCache = { value, until: Date.now() + 30_000 };
  return value;
}

export const publishedNews = (limit, skip = 0) => NewsPost.find({ status: "published" }).sort({ publishedAt: -1 }).skip(skip).limit(limit);

export function baseUrl(req) {
  return (env.PUBLIC_SITE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
}

// ── Templates ─────────────────────────────────────────────────────────────────
const NAV = [["/", "Home"], ["/about", "About"], ["/admissions", "Admissions"], ["/news", "News & events"], ["/contact", "Contact"]];

function layout({ site, base, path, title, description, body, jsonLd = [], type = "website", noindex = false, cssV }) {
  const url = `${base}${path}`;
  const fullTitle = path === "/" ? title : `${title} | ${site.short}`;
  const portal = env.CLIENT_URL.replace(/\/$/, "");
  const social = Object.entries(site.social).filter(([, v]) => v);
  const ld = [{ "@context": "https://schema.org", "@type": "EducationalOrganization", name: site.name, url: base, ...(site.contact.phone && { telephone: site.contact.phone }), ...(site.contact.email && { email: site.contact.email }), ...(site.contact.address && { address: { "@type": "PostalAddress", streetAddress: site.contact.address, addressCountry: "NG" } }), ...(social.length && { sameAs: social.map(([, v]) => v) }) }, ...jsonLd];
  return `<!doctype html>
<html lang="en-NG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta name="theme-color" content="#faf7f1" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0a1220" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:locale" content="en_NG">
<meta name="twitter:card" content="summary">
<link rel="icon" href="${esc(portal)}/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site-assets/site.css?v=${cssV}">
${ld.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="wrap bar">
    <a class="brand" href="/" aria-label="${esc(site.name)} home"><span class="mark" aria-hidden="true">${esc(site.short.trim().charAt(0))}</span><span>${esc(site.short)}</span></a>
    <input type="checkbox" id="menu" class="menu-toggle" aria-label="Open menu">
    <label for="menu" class="menu-btn" aria-hidden="true"><span></span></label>
    <nav class="nav" aria-label="Main">
      ${NAV.map(([href, label]) => `<a href="${href}"${href === path || (href !== "/" && path.startsWith(`${href}/`)) ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
      <a class="btn btn-quiet" href="${esc(portal)}/login">Portal sign in</a>
      <a class="btn" href="${esc(portal)}/register">Apply now</a>
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="wrap foot-grid">
    <div><p class="foot-brand">${esc(site.name)}</p><p class="muted">${esc(plainText(site.hero.subline, 110))}</p></div>
    <div><h2>Visit</h2><p>${esc(site.contact.address || "Contact us to arrange a visit.")}</p><p class="muted">${esc(site.contact.hours)}</p></div>
    <div><h2>Contact</h2>${site.contact.phone ? `<p><a href="tel:${esc(site.contact.phone.replace(/\s+/g, ""))}">${esc(site.contact.phone)}</a></p>` : ""}${site.contact.email ? `<p><a href="mailto:${esc(site.contact.email)}">${esc(site.contact.email)}</a></p>` : ""}${social.length ? `<p class="social">${social.map(([k, v]) => `<a href="${esc(v)}" rel="noopener noreferrer" target="_blank">${esc(k === "x" ? "X" : k[0].toUpperCase() + k.slice(1))}</a>`).join(" · ")}</p>` : ""}</div>
    <div><h2>Explore</h2><p><a href="/admissions">Admissions</a></p><p><a href="/news">News & events</a></p><p><a href="${esc(portal)}/login">Parent & staff portal</a></p></div>
  </div>
  <div class="wrap legal"><p>© ${new Date().getFullYear()} ${esc(site.name)}. All rights reserved.</p></div>
</footer>
</body>
</html>`;
}

const cta = () => `<section class="band"><div class="wrap band-in"><div><h2>Ready to meet us?</h2><p>Apply online or send us a message. We reply within one working day.</p></div><p class="actions"><a class="btn btn-light" href="${esc(env.CLIENT_URL.replace(/\/$/, ""))}/register">Apply now</a><a class="btn btn-ghost" href="/contact">Book a visit</a></p></div></section>`;

function newsCard(p) {
  return `<article class="card"><p class="kicker">${esc(KIND[p.kind] ?? "News")} · <time datetime="${isoDay(p.publishedAt)}">${fmtDate(p.publishedAt)}</time></p><h3><a href="/news/${esc(p.slug)}">${esc(p.title)}</a></h3><p>${esc(p.summary)}</p><a class="more" href="/news/${esc(p.slug)}" aria-label="Read more: ${esc(p.title)}">Read more →</a></article>`;
}

const head = (kicker, title, lead) => `<section class="page-head"><div class="wrap"><p class="eyebrow">${esc(kicker)}</p><h1>${esc(title)}</h1>${lead ? `<p class="lead">${esc(lead)}</p>` : ""}</div></section>`;

export function pages(ctx) {
  const { site, base, cssV } = ctx;
  const L = (o) => layout({ site, base, cssV, ...o });
  const portal = env.CLIENT_URL.replace(/\/$/, "");
  return {
    home: (news) => L({
      path: "/", title: site.seo.title, description: site.seo.description,
      body: `<section class="hero"><div class="wrap hero-in"><p class="eyebrow">${esc(site.hero.eyebrow)}</p><h1>${esc(site.hero.headline)}</h1><p class="lead">${esc(site.hero.subline)}</p><p class="actions"><a class="btn btn-lg" href="${esc(portal)}/register">Apply now</a><a class="btn btn-lg btn-quiet" href="/contact">Book a visit</a></p></div></section>
<section class="stats" aria-label="At a glance"><div class="wrap stats-in">${site.stats.map((s) => `<div><p class="stat">${esc(s.value)}</p><p class="muted">${esc(s.label)}</p></div>`).join("")}</div></section>
<section class="section"><div class="wrap"><p class="eyebrow">Our programmes</p><h2>An education for every stage</h2><div class="grid">${site.programmes.map((p) => `<article class="card"><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p></article>`).join("")}</div></div></section>
<section class="section alt"><div class="wrap split"><div><p class="eyebrow">About us</p><h2>A school that knows every child</h2><div class="prose">${renderRichText(site.about.story.split(/\n{2,}/)[0])}</div><p><a class="more" href="/about">Our story →</a></p></div><ul class="values">${site.about.values.map((v) => `<li><strong>${esc(v.title)}</strong><span>${esc(v.text)}</span></li>`).join("")}</ul></div></section>
${news.length ? `<section class="section"><div class="wrap"><p class="eyebrow">Latest</p><h2>News & events</h2><div class="grid">${news.map(newsCard).join("")}</div><p><a class="more" href="/news">All news →</a></p></div></section>` : ""}
${cta()}`,
    }),
    about: () => L({
      path: "/about", title: "About us", description: plainText(site.about.story, 160),
      body: `${head("About us", `About ${site.name}`, site.hero.subline)}<section class="section"><div class="wrap narrow prose">${renderRichText(site.about.story)}</div></section><section class="section alt"><div class="wrap"><h2>What we stand for</h2><div class="grid">${site.about.values.map((v) => `<article class="card"><h3>${esc(v.title)}</h3><p>${esc(v.text)}</p></article>`).join("")}</div></div></section>${cta()}`,
    }),
    admissions: () => L({
      path: "/admissions", title: "Admissions", description: plainText(site.admissions.intro, 160),
      jsonLd: [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: base }, { "@type": "ListItem", position: 2, name: "Admissions", item: `${base}/admissions` }] }],
      body: `${head("Admissions", "Join our community", plainText(site.admissions.intro, 220))}<section class="section"><div class="wrap"><h2>How to apply</h2><ol class="steps">${site.admissions.steps.map((s) => `<li><strong>${esc(s.title)}</strong><span>${esc(s.text)}</span></li>`).join("")}</ol></div></section><section class="section alt"><div class="wrap split"><div><h2>What you'll need</h2><ul class="ticks">${site.admissions.requirements.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div><div class="prose">${renderRichText(site.admissions.intro)}<p class="actions"><a class="btn" href="${esc(portal)}/register">Start your application</a><a class="btn btn-quiet" href="/contact">Ask a question</a></p></div></div></section>`,
    }),
    newsIndex: (items, page, pages_) => L({
      path: "/news", title: "News & events", description: `The latest news, events and achievements from ${site.name}.`, noindex: page > 1,
      body: `${head("News & events", "What's happening", "Stories, dates and achievements from across the school.")}<section class="section"><div class="wrap">${items.length ? `<div class="grid">${items.map(newsCard).join("")}</div>` : '<p class="muted">Nothing has been published yet. Please check back soon.</p>'}${pages_ > 1 ? `<nav class="pager" aria-label="Pages">${page > 1 ? `<a href="/news?page=${page - 1}">← Newer</a>` : "<span></span>"}<span>Page ${page} of ${pages_}</span>${page < pages_ ? `<a href="/news?page=${page + 1}">Older →</a>` : "<span></span>"}</nav>` : ""}</div></section>`,
    }),
    post: (p) => L({
      path: `/news/${p.slug}`, title: p.title, description: p.summary, type: "article",
      jsonLd: [{ "@context": "https://schema.org", "@type": "Article", headline: p.title, description: p.summary, datePublished: isoDay(p.publishedAt), dateModified: isoDay(p.updatedAt), mainEntityOfPage: `${base}/news/${p.slug}`, publisher: { "@type": "Organization", name: site.name } }],
      body: `<article><section class="page-head"><div class="wrap narrow"><p class="eyebrow">${esc(KIND[p.kind] ?? "News")} · <time datetime="${isoDay(p.publishedAt)}">${fmtDate(p.publishedAt)}</time></p><h1>${esc(p.title)}</h1><p class="lead">${esc(p.summary)}</p>${p.kind === "event" && p.eventDate ? `<p class="event-date">Takes place on <time datetime="${isoDay(p.eventDate)}">${fmtDate(p.eventDate)}</time></p>` : ""}</div></section><section class="section"><div class="wrap narrow prose">${renderRichText(p.body)}<p><a class="more" href="/news">← All news</a></p></div></section></article>`,
    }),
    contact: ({ values = {}, errors = {}, sent = false } = {}) => L({
      path: "/contact", title: "Contact us", description: `Get in touch with ${site.name}: book a visit, ask about admissions or say hello.`,
      body: `${head("Contact", "We'd love to hear from you", "Send us a message and we'll reply within one working day.")}<section class="section"><div class="wrap split">
<div>${sent ? '<div class="notice ok" role="status"><strong>Thank you.</strong> Your message is with our team and we will reply within one working day.</div>' : ""}
<form method="post" action="/contact" class="form" novalidate>
<p class="hp" aria-hidden="true"><label>Leave this empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></p>
<input type="hidden" name="t" value="${Date.now()}">
${field("name", "Your name", values, errors, "text", "name")}${field("email", "Email address", values, errors, "email", "email")}${field("phone", "Phone (optional)", values, errors, "tel", "tel")}
<label>I'm interested in<select name="interest"><option value="admissions"${values.interest === "admissions" ? " selected" : ""}>Admissions</option><option value="visit"${values.interest === "visit" ? " selected" : ""}>Booking a visit</option><option value="general"${!values.interest || values.interest === "general" ? " selected" : ""}>Something else</option></select></label>
${field("yearGroup", "Year group your child is joining (optional)", values, errors, "text")}
<label>Message${errors.message ? ` <span class="err" role="alert">${esc(errors.message)}</span>` : ""}<textarea name="message" rows="5" required${errors.message ? ' aria-invalid="true"' : ""}>${esc(values.message ?? "")}</textarea></label>
<button class="btn btn-lg" type="submit">Send message</button></form></div>
<aside class="card contact-card"><h2>Find us</h2>${site.contact.address ? `<p>${esc(site.contact.address)}</p>` : ""}${site.contact.phone ? `<p><a href="tel:${esc(site.contact.phone.replace(/\s+/g, ""))}">${esc(site.contact.phone)}</a></p>` : ""}${site.contact.email ? `<p><a href="mailto:${esc(site.contact.email)}">${esc(site.contact.email)}</a></p>` : ""}<p class="muted">${esc(site.contact.hours)}</p></aside></div></section>`,
    }),
    notFound: () => L({ path: "/404", title: "Page not found", description: "That page doesn't exist.", noindex: true, body: `${head("404", "We couldn't find that page", "It may have moved. Try the menu above or head back home.")}<section class="section"><div class="wrap"><p class="actions"><a class="btn" href="/">Go to the home page</a><a class="btn btn-quiet" href="/news">Read our news</a></p></div></section>` }),
  };
}

function field(name, label, values, errors, type = "text", autocomplete) {
  return `<label>${esc(label)}${errors[name] ? ` <span class="err" role="alert">${esc(errors[name])}</span>` : ""}<input type="${type}" name="${name}" value="${esc(values[name] ?? "")}"${autocomplete ? ` autocomplete="${autocomplete}"` : ""}${errors[name] ? ' aria-invalid="true"' : ""}></label>`;
}
