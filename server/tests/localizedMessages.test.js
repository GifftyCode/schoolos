import { describe, it, expect } from "vitest";
import { tt, render } from "../utils/messages.js";
import { notify } from "../services/notifications.js";
import Notification from "../models/Notification.js";
import Delivery from "../models/Delivery.js";
import NotificationPreference from "../models/NotificationPreference.js";
import { createUser } from "./helpers/factory.js";

describe("messages in the reader's language", () => {
  it("fills in values, nested messages and per-language functions", () => {
    const m = tt("Thank you. We received {amount} towards {number} (receipt {receipt}). {status}", { amount: (l) => (l === "fr" ? "100 €" : "€100"), number: "INV-1", receipt: "R-1", status: tt("This invoice is now fully paid.") });
    expect(render(m, "en")).toBe("Thank you. We received €100 towards INV-1 (receipt R-1). This invoice is now fully paid.");
    expect(render(m, "fr")).toBe("Merci. Nous avons reçu 100 € pour INV-1 (reçu R-1). Cette facture est maintenant entièrement payée.");
  });
  it("falls back to English for unknown text or language", () => {
    expect(render(tt("Not in the catalogue {x}", { x: 1 }), "fr")).toBe("Not in the catalogue 1");
    expect(render(tt("{first} was marked absent today", { first: "Ada" }), "xx")).toBe("Ada was marked absent today");
    expect(render("plain text", "fr")).toBe("plain text");
  });
  it("each person receives the in-app notice, email and SMS in their own language", async () => {
    const fr = await createUser("parent", { language: "fr", phone: "08031234567" });
    const en = await createUser("parent", { phone: "08031234568" });
    for (const u of [fr, en]) await NotificationPreference.create({ user: u._id, prefs: { attendance: { sms: true } } });
    const res = await notify({
      users: [fr._id, en._id], category: "attendance",
      title: tt("{first} was marked absent today", { first: "Ada" }),
      body: tt("{full} was marked absent on {day}. If you weren't expecting this, please contact the school.", { full: "Ada Obi", day: "Monday" }),
      sms: tt("{first} was marked absent today. Please contact the school if this is unexpected.", { first: "Ada" }),
      dedupeKey: "lang-test",
    });
    expect(res.notified).toBe(2);
    expect((await Notification.findOne({ user: fr._id })).title).toBe("Ada a été noté absent aujourd'hui");
    expect((await Notification.findOne({ user: en._id })).title).toBe("Ada was marked absent today");
    const mails = await Delivery.find({ channel: "email" }).lean();
    expect(mails.find((d) => String(d.user) === String(fr._id)).subject).toBe("Ada a été noté absent aujourd'hui");
    const texts = await Delivery.find({ channel: "sms" }).lean();
    expect(texts.find((d) => String(d.user) === String(fr._id)).body).toContain("a été noté absent aujourd'hui");
    expect(texts.find((d) => String(d.user) === String(en._id)).body).toContain("was marked absent today");
  });
});

describe("emails in the reader's language", () => {
  it("writes the whole email, shell included, in French or English", async () => {
    const { resetPasswordTemplate, notificationTemplate } = await import("../services/emailTemplates.js");
    const fr = resetPasswordTemplate({ firstName: "Ada", token: "t", lang: "fr" });
    expect(fr.subject).toMatch(/^Réinitialisez votre mot de passe — /);
    expect(fr.html).toContain('<html lang="fr">');
    expect(fr.html).toContain("Choisir un nouveau mot de passe");
    expect(fr.html).toContain("Ceci est un message automatique");
    expect(fr.text).toContain("Bonjour Ada,");
    const en = resetPasswordTemplate({ firstName: "Ada", token: "t" });
    expect(en.subject).toMatch(/^Reset your password — /);
    expect(en.html).toContain('<html lang="en">');
    const note = notificationTemplate({ firstName: "Ada", title: "T", body: "B", link: "/x", lang: "fr" });
    expect(note.html).toContain("Ouvrir dans le portail");
  });
  it("queues each email with the recipient's language", async () => {
    const u = await createUser("parent", { language: "fr" });
    await notify({ users: [u._id], category: "attendance", title: tt("{first} was marked absent today", { first: "Ada" }), body: "x", dedupeKey: "mail-lang" });
    expect((await Delivery.findOne({ user: u._id, channel: "email" })).language).toBe("fr");
  });
});

describe("PDF documents in the reader's language", () => {
  it("every phrase the document code asks to translate has a French version", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../services/pdfReports.js", import.meta.url), "utf8");
    const phrases = [...src.matchAll(/\bL\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    expect(phrases.length).toBeGreaterThan(20);
    const missing = phrases.filter((p) => render(tt(p), "fr") === p && !/^\{/.test(p));
    expect(missing).toEqual([]);
  });
  it("the labels in the tables and fact grids are covered too", async () => {
    for (const label of ["Student ID", "Position in class", "Overall average", "Subject", "Assessments", "Remark", "Payment method", "Total billed", "Balance", "Invoice summary", "Payments received", "Grading key", "Registrar"]) {
      expect(render(tt(label), "fr"), label).not.toBe(label);
    }
  });
  it("a parent whose language is French can still download receipts and statements", async () => {
    const { default: SchoolSettings } = await import("../models/SchoolSettings.js");
    const { default: Student } = await import("../models/Student.js");
    const { default: Invoice } = await import("../models/Invoice.js");
    const { default: Payment } = await import("../models/Payment.js");
    const { api, loginAs, bearer } = await import("./helpers/factory.js");
    const settings = await SchoolSettings.getSettings();
    settings.academicYears.push({ label: "2026/2027", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 200 * 864e5), isCurrent: true, terms: [{ name: "Term 1", startDate: new Date(Date.now() - 864e5), endDate: new Date(Date.now() + 90 * 864e5) }] });
    await settings.save();
    const year = settings.academicYears[0];
    const mum = await createUser("parent", { language: "fr" });
    const kid = await createUser("student", { email: "fr-kid@students.school.local" });
    const stu = await Student.create({ user: kid._id, studentId: "STU-FR", dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: mum._id }] });
    const inv = await Invoice.create({ invoiceNumber: "INV-FR", student: stu._id, academicYearId: year._id, academicYearLabel: "2026/2027", termId: year.terms[0]._id, termLabel: "Term 1", items: [{ name: "Tuition", amount: 1000 }], totalAmount: 1000, amountPaid: 400, status: "partially_paid", dueDate: new Date(Date.now() + 864e5) });
    const pay = await Payment.create({ receiptNumber: "RCT-FR", invoice: inv._id, student: stu._id, amount: 400, method: "paystack", recordedBy: mum._id });
    const h = bearer((await loginAs(mum)).token);
    const grab = (path) => new Promise((resolve) => api().get(path).set(h).buffer(true).parse((r, done) => { const c = []; r.on("data", (x) => c.push(x)); r.on("end", () => done(null, Buffer.concat(c))); }).then(resolve));
    for (const path of [`/api/finance/payments/${pay._id}/receipt.pdf`, `/api/finance/statement/${stu._id}.pdf`]) {
      const res = await grab(path);
      expect(res.status, path).toBe(200);
      expect(res.body.slice(0, 5).toString()).toBe("%PDF-");
    }
  });
});
