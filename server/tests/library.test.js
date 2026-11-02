import { describe, it, expect, beforeEach } from "vitest";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import Book from "../models/Book.js";
import BookCopy from "../models/BookCopy.js";
import Loan from "../models/Loan.js";
import LibraryFine from "../models/LibraryFine.js";
import LibraryReservation from "../models/LibraryReservation.js";
import Notification from "../models/Notification.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { runLibraryReminders } from "../services/library.js";
import { api, createUser, loginAs, bearer } from "./helpers/factory.js";

const DAY = 86_400_000;
let ctx;
const days = (n) => new Date(schoolToday().getTime() + n * DAY);
const as = async (role, extra) => { const user = await createUser(role, extra); return { user, h: bearer((await loginAs(user)).token) }; };
const post = (u, path, body = {}) => api().post(`/api/library${path}`).set(u.h).send(body);
const get = (u, path) => api().get(`/api/library${path}`).set(u.h);
const lend = (barcode, who, by = ctx.lib) => post(by, "/loans", { barcode, borrowerId: String(who.user._id) });
const note = (u, cat = "library") => Notification.find({ user: u.user._id, category: cat }).sort({ createdAt: 1 });
const copiesOf = (book) => BookCopy.find({ book }).sort({ barcode: 1 });

beforeEach(async () => {
  ctx = {
    lib: await as(ROLES.LIBRARIAN, { firstName: "Lola", lastName: "Librarian" }),
    admin: await as(ROLES.ADMIN),
    teacher: await as(ROLES.TEACHER, { firstName: "Ade", lastName: "Teacher" }),
    accountant: await as(ROLES.ACCOUNTANT),
    mum: await as(ROLES.PARENT),
    other: await as(ROLES.PARENT),
  };
  await Staff.create({ user: ctx.teacher.user._id, staffId: "STF-9" });
  const kid = async (n, first, parent) => {
    const w = await as(ROLES.STUDENT, { firstName: first, lastName: "Eze", email: `k${n}@students.school.local` });
    w.doc = await Student.create({ user: w.user._id, studentId: `STU-${n}`, dateOfBirth: new Date("2013-01-01"), gender: "female", yearGroup: "Year 7", guardians: [{ parent: parent.user._id }] });
    return w;
  };
  ctx.ada = await kid(1, "Ada", ctx.mum);
  ctx.zain = await kid(2, "Zain", ctx.other);
  const made = await post(ctx.lib, "/books", { title: "Things Fall Apart", authors: "Chinua Achebe", category: "Fiction", isbn: "9780385474542", shelf: "A1", price: 3500, copies: 2 });
  ctx.book = made.body.data.book;
  ctx.codes = made.body.data.barcodes;
  ctx.copies = await copiesOf(ctx.book._id);
});

describe("the catalogue", () => {
  it("anyone signed in can browse and search; the signed-out can't", async () => {
    for (const u of [ctx.ada, ctx.teacher, ctx.mum, ctx.accountant]) expect((await get(u, "/books")).status).toBe(200);
    expect((await api().get("/api/library/books")).status).toBe(401);
    const res = await get(ctx.ada, "/books?q=achebe");
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0]).toMatchObject({ title: "Things Fall Apart", authors: ["Chinua Achebe"], copies: { total: 2, available: 2, onLoan: 0 } });
    expect(res.body.data.items[0].price).toBeDefined();
    expect((await get(ctx.ada, "/books?q=zzz")).body.data.items).toHaveLength(0);
    expect((await get(ctx.ada, "/books?q=.*")).body.data.items).toHaveLength(0); // searches are literal, not patterns
    expect((await get(ctx.ada, "/books?category=Fiction")).body.data.items).toHaveLength(1);
    expect((await get(ctx.ada, "/books")).body.data.categories).toEqual(["Fiction"]);
  });

  it("can be limited to what's on the shelf right now", async () => {
    await post(ctx.lib, "/books", { title: "Out of stock", copies: 0 });
    expect((await get(ctx.ada, "/books")).body.data.items).toHaveLength(2);
    expect((await get(ctx.ada, "/books?available=true")).body.data.items.map((b) => b.title)).toEqual(["Things Fall Apart"]);
  });

  it("only the librarian and administrators can add, change or remove books", async () => {
    for (const u of [ctx.ada, ctx.teacher, ctx.mum, ctx.accountant]) {
      expect((await post(u, "/books", { title: "Nope" })).status).toBe(403);
      expect((await api().patch(`/api/library/books/${ctx.book._id}`).set(u.h).send({ title: "x" })).status).toBe(403);
      expect((await api().delete(`/api/library/books/${ctx.book._id}`).set(u.h)).status).toBe(403);
    }
    expect((await post(ctx.admin, "/books", { title: "Admin's book", copies: 1 })).status).toBe(201);
  });

  it("gives every copy its own barcode, in sequence", async () => {
    expect(ctx.codes).toEqual(["LIB-000001", "LIB-000002"]);
    const more = await post(ctx.lib, `/books/${ctx.book._id}/copies`, { count: 2 });
    expect(more.body.data.barcodes).toEqual(["LIB-000003", "LIB-000004"]);
    expect((await get(ctx.lib, `/books/${ctx.book._id}`)).body.data.copies).toHaveLength(4);
  });

  it("validates a new book", async () => {
    expect((await post(ctx.lib, "/books", { title: "" })).status).toBe(400);
    expect((await post(ctx.lib, "/books", { title: "x", copies: 500 })).status).toBe(400);
    expect((await post(ctx.lib, "/books", { title: "x", year: 5 })).status).toBe(400);
    const ok = await post(ctx.lib, "/books", { title: "Two authors", authors: "A One; B Two, C Three", copies: 0 });
    expect(ok.body.data.book.authors).toEqual(["A One", "B Two", "C Three"]);
  });

  it("members see availability but not who has a book; the desk sees both", async () => {
    await lend(ctx.codes[0], ctx.ada);
    const member = (await get(ctx.zain, `/books/${ctx.book._id}`)).body.data;
    expect(member.copies).toBeUndefined();
    expect(member.book.copies).toMatchObject({ total: 2, available: 1, onLoan: 1 });
    const desk = (await get(ctx.lib, `/books/${ctx.book._id}`)).body.data;
    expect(desk.copies.find((c) => c.barcode === ctx.codes[0]).loan.borrower).toBe("Ada Eze");
  });

  it("a book that has been borrowed can't be deleted; a never-used one can", async () => {
    await lend(ctx.codes[0], ctx.ada);
    expect((await api().delete(`/api/library/books/${ctx.book._id}`).set(ctx.lib.h)).status).toBe(409);
    const fresh = (await post(ctx.lib, "/books", { title: "Mistake", copies: 1 })).body.data.book;
    expect((await api().delete(`/api/library/books/${fresh._id}`).set(ctx.lib.h)).status).toBe(200);
    expect(await Book.countDocuments({ title: "Mistake" })).toBe(0);
    expect(await BookCopy.countDocuments({ book: fresh._id })).toBe(0);
  });

  it("a copy on loan can't be edited, and lost copies leave the collection count", async () => {
    await lend(ctx.codes[0], ctx.ada);
    expect((await api().patch(`/api/library/copies/${ctx.copies[0]._id}`).set(ctx.lib.h).send({ status: "withdrawn" })).status).toBe(409);
    await api().patch(`/api/library/copies/${ctx.copies[1]._id}`).set(ctx.lib.h).send({ status: "lost", note: "Missing at stocktake" });
    expect((await get(ctx.ada, "/books")).body.data.items[0].copies).toMatchObject({ total: 1, available: 0 });
  });
});

describe("lending", () => {
  it("lends to a student for 14 days and staff for 28, due on a school day", async () => {
    const a = await lend(ctx.codes[0], ctx.ada);
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.data.loan).toMatchObject({ barcode: ctx.codes[0], borrower: { name: "Ada Eze" } });
    const due = new Date(a.body.data.loan.dueDate);
    expect([0, 6]).not.toContain(due.getUTCDay());
    expect((due - schoolToday()) / DAY).toBeGreaterThanOrEqual(14);
    expect((due - schoolToday()) / DAY).toBeLessThanOrEqual(16);
    const t = await lend(ctx.codes[1], ctx.teacher);
    expect((new Date(t.body.data.loan.dueDate) - schoolToday()) / DAY).toBeGreaterThanOrEqual(28);
  });

  it("only the desk can lend", async () => {
    for (const u of [ctx.ada, ctx.teacher, ctx.mum]) expect((await lend(ctx.codes[0], ctx.zain, u)).status).toBe(403);
  });

  it("knows the barcode, the borrower and the copy's state", async () => {
    expect((await lend("LIB-999999", ctx.ada)).status).toBe(404);
    expect((await lend(ctx.codes[0].toLowerCase(), ctx.ada)).status).toBe(201); // case doesn't matter at the scanner
    const again = await lend(ctx.codes[0], ctx.zain);
    expect(again.status).toBe(409);
    expect(again.body.message).toMatch(/already out on loan/);
    expect((await lend(ctx.codes[1], ctx.mum)).status).toBe(404); // parents don't borrow
    expect((await post(ctx.lib, "/loans", { barcode: ctx.codes[1], borrowerId: "nope" })).status).toBe(400);
    await BookCopy.updateOne({ _id: ctx.copies[1]._id }, { status: "damaged" });
    expect((await lend(ctx.codes[1], ctx.zain)).body.message).toMatch(/damaged and can't be lent/);
    ctx.zain.user.isActive = false;
    await ctx.zain.user.save();
    await BookCopy.updateOne({ _id: ctx.copies[1]._id }, { status: "available" });
    expect((await lend(ctx.codes[1], ctx.zain)).status).toBe(404);
  });

  it("only current students can borrow", async () => {
    await Student.updateOne({ _id: ctx.zain.doc._id }, { status: "withdrawn" });
    expect((await lend(ctx.codes[0], ctx.zain)).status).toBe(400);
  });

  it("two people can't walk off with the same copy", async () => {
    const rs = await Promise.all([lend(ctx.codes[0], ctx.ada), lend(ctx.codes[0], ctx.zain), lend(ctx.codes[0], ctx.teacher)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await Loan.countDocuments({ returnedAt: null })).toBe(1);
  });

  it("the database itself refuses a second open loan of the same copy", async () => {
    await Loan.init();
    await lend(ctx.codes[0], ctx.ada);
    await expect(Loan.create({ copy: ctx.copies[0]._id, book: ctx.book._id, borrower: ctx.zain.user._id, issuedBy: ctx.lib.user._id, dueDate: days(14) })).rejects.toThrow(/duplicate key|E11000/);
  });

  it("enforces the limit on books out, one copy of a title each, and no borrowing while overdue", async () => {
    const titles = [];
    for (const t of ["B1", "B2", "B3", "B4"]) titles.push((await post(ctx.lib, "/books", { title: t, copies: 1 })).body.data.barcodes[0]);
    for (const code of titles.slice(0, 3)) expect((await lend(code, ctx.ada)).status).toBe(201);
    const over = await lend(titles[3], ctx.ada);
    expect(over.status).toBe(400);
    expect(over.body.message).toMatch(/already has 3 books out/);
    expect((await lend(ctx.codes[0], ctx.zain)).status).toBe(201);
    expect((await lend(ctx.codes[1], ctx.zain)).body.message).toMatch(/already has a copy of "Things Fall Apart"/);
    await Loan.updateOne({ borrower: ctx.zain.user._id }, { dueDate: days(-3) });
    expect((await lend(titles[3], ctx.zain)).body.message).toMatch(/1 overdue book/);
  });

  it("stops lending to someone who owes more than the threshold in fines", async () => {
    const loan = await Loan.create({ copy: ctx.copies[1]._id, book: ctx.book._id, borrower: ctx.ada.user._id, issuedBy: ctx.lib.user._id, dueDate: days(-30), returnedAt: new Date() });
    await LibraryFine.create({ loan: loan._id, borrower: ctx.ada.user._id, reason: "overdue", amount: 600, currency: "NGN" });
    const res = await lend(ctx.codes[0], ctx.ada);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/owes ₦600 in library fines/);
    await LibraryFine.updateMany({}, { status: "waived" });
    expect((await lend(ctx.codes[0], ctx.ada)).status).toBe(201);
  });

  it("finds a member by name or ID, with what they have out and owe", async () => {
    await lend(ctx.codes[0], ctx.ada);
    const byId = (await get(ctx.lib, "/members?q=STU-1")).body.data.members;
    expect(byId).toEqual([expect.objectContaining({ name: "Ada Eze", kind: "student", loans: 1, owes: 0, code: "STU-1" })]);
    const byName = (await get(ctx.lib, "/members?q=ade")).body.data.members;
    expect(byName.map((m) => m.name)).toContain("Ade Teacher");
    expect((await get(ctx.lib, "/members?q=a")).body.data.members).toEqual([]); // too short to search
    expect((await get(ctx.ada, "/members?q=ada")).status).toBe(403);
  });
});

describe("returning", () => {
  it("puts the copy back on the shelf with no fine when on time", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    const res = await post(ctx.lib, `/loans/${loan._id}/return`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ fines: [], overdueDays: 0 });
    expect((await BookCopy.findById(ctx.copies[0]._id)).status).toBe("available");
    expect((await post(ctx.lib, `/loans/${loan._id}/return`)).status).toBe(409);
  });

  it("charges a daily fine for lateness, capped, and tells the student and their parent", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await Loan.updateOne({ _id: loan._id }, { dueDate: days(-10) });
    const res = await post(ctx.lib, `/loans/${loan._id}/return`);
    expect(res.body.data.fines[0]).toMatchObject({ reason: "overdue", amount: 500, status: "unpaid" });
    for (const u of [ctx.ada, ctx.mum]) expect((await note(u)).map((n) => n.title)).toContain("Library fine: ₦500");

    const other = (await lend(ctx.codes[1], ctx.zain)).body.data.loan;
    await Loan.updateOne({ _id: other._id }, { dueDate: days(-400) });
    expect((await post(ctx.lib, `/loans/${other._id}/return`)).body.data.fines[0].amount).toBe(5000); // capped
  });

  it("a damaged book comes back out of circulation, with a fine if the desk sets one", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    const res = await post(ctx.lib, `/loans/${loan._id}/return`, { outcome: "damaged", damageFine: 750, note: "Water damage" });
    expect(res.body.data.fines).toEqual([expect.objectContaining({ reason: "damaged", amount: 750 })]);
    expect((await BookCopy.findById(ctx.copies[0]._id)).status).toBe("damaged");
    expect((await lend(ctx.codes[0], ctx.zain)).status).toBe(409);
  });

  it("a lost book is charged at replacement cost: the book's price, or what the desk enters", async () => {
    const a = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    expect((await post(ctx.lib, `/loans/${a._id}/return`, { outcome: "lost" })).body.data.fines[0].amount).toBe(3500);
    expect((await BookCopy.findById(ctx.copies[0]._id)).status).toBe("lost");
    const noPrice = (await post(ctx.lib, "/books", { title: "Unpriced", copies: 1 })).body.data;
    const b = (await lend(noPrice.barcodes[0], ctx.zain)).body.data.loan;
    const refuse = await post(ctx.lib, `/loans/${b._id}/return`, { outcome: "lost" });
    expect(refuse.status).toBe(400);
    expect((await Loan.findById(b._id)).returnedAt).toBeNull(); // nothing changed
    expect((await post(ctx.lib, `/loans/${b._id}/return`, { outcome: "lost", replacementCost: 1200 })).body.data.fines[0].amount).toBe(1200);
  });

  it("is for the desk only", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    for (const u of [ctx.ada, ctx.teacher, ctx.mum]) expect((await post(u, `/loans/${loan._id}/return`)).status).toBe(403);
  });

  it("lists loans: active, overdue, returned; searchable", async () => {
    const a = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await lend(ctx.codes[1], ctx.zain);
    await Loan.updateOne({ _id: a._id }, { dueDate: days(-2) });
    expect((await get(ctx.lib, "/loans")).body.data.items).toHaveLength(2);
    const overdue = (await get(ctx.lib, "/loans?status=overdue")).body.data.items;
    expect(overdue).toHaveLength(1);
    expect(overdue[0]).toMatchObject({ overdueDays: 2, borrower: { name: "Ada Eze" } });
    expect((await get(ctx.lib, "/loans?q=zain")).body.data.items).toHaveLength(1);
    expect((await get(ctx.lib, `/loans?q=${ctx.codes[1]}`)).body.data.items).toHaveLength(1);
    await post(ctx.lib, `/loans/${a._id}/return`);
    expect((await get(ctx.lib, "/loans?status=returned")).body.data.items).toHaveLength(1);
    expect((await get(ctx.ada, "/loans")).status).toBe(403);
  });
});

describe("renewing", () => {
  it("a student renews their own book, extending from the due date", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    const res = await post(ctx.ada, `/loans/${loan._id}/renew`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.loan.renewals).toBe(1);
    expect(new Date(res.body.data.loan.dueDate) - new Date(loan.dueDate)).toBeGreaterThanOrEqual(14 * DAY);
  });

  it("is limited in number, not allowed when overdue, and not for someone else's book", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    expect((await post(ctx.zain, `/loans/${loan._id}/renew`)).status).toBe(404);
    expect((await post(ctx.ada, `/loans/${loan._id}/renew`)).status).toBe(200);
    expect((await post(ctx.ada, `/loans/${loan._id}/renew`)).status).toBe(200);
    const third = await post(ctx.ada, `/loans/${loan._id}/renew`);
    expect(third.status).toBe(400);
    expect(third.body.message).toMatch(/renewed 2 times/);
    const late = (await lend(ctx.codes[1], ctx.zain)).body.data.loan;
    await Loan.updateOne({ _id: late._id }, { dueDate: days(-1) });
    expect((await post(ctx.zain, `/loans/${late._id}/renew`)).body.message).toMatch(/overdue/);
    expect((await post(ctx.lib, `/loans/${loan._id}/renew`)).status).toBe(400); // the desk follows the same rules
  });

  it("can't be renewed while someone is waiting for the book", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await lend(ctx.codes[1], ctx.teacher);
    await post(ctx.zain, `/books/${ctx.book._id}/reserve`);
    const res = await post(ctx.ada, `/loans/${loan._id}/renew`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Someone else has reserved/);
  });
});

describe("fines", () => {
  const withFine = async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await Loan.updateOne({ _id: loan._id }, { dueDate: days(-10) });
    return (await post(ctx.lib, `/loans/${loan._id}/return`)).body.data.fines[0];
  };

  it("are listed for the desk, paid or waived once, and a waiver needs a reason", async () => {
    const fine = await withFine();
    const list = (await get(ctx.lib, "/fines")).body.data.items;
    expect(list[0]).toMatchObject({ amount: 500, borrower: "Ada Eze", book: "Things Fall Apart" });
    expect((await post(ctx.lib, `/fines/${fine._id}/waive`, {})).status).toBe(400);
    expect((await post(ctx.lib, `/fines/${fine._id}/pay`, { note: "Cash, receipt 12" })).status).toBe(200);
    expect((await post(ctx.lib, `/fines/${fine._id}/pay`)).status).toBe(409);
    expect((await post(ctx.lib, `/fines/${fine._id}/waive`, { note: "Hospital stay" })).status).toBe(409);
    expect((await get(ctx.lib, "/fines")).body.data.items).toHaveLength(0);
    expect((await get(ctx.lib, "/fines?status=paid")).body.data.items).toHaveLength(1);
    expect((await get(ctx.ada, "/fines")).status).toBe(403);
    expect((await post(ctx.ada, `/fines/${fine._id}/pay`)).status).toBe(403);
  });
});

describe("reservations", () => {
  it("can only be made when no copy is on the shelf, once each, by students and staff", async () => {
    expect((await post(ctx.zain, `/books/${ctx.book._id}/reserve`)).body.message).toMatch(/on the shelf right now/);
    await lend(ctx.codes[0], ctx.ada);
    await lend(ctx.codes[1], ctx.teacher);
    expect((await post(ctx.zain, `/books/${ctx.book._id}/reserve`)).status).toBe(201);
    expect((await post(ctx.zain, `/books/${ctx.book._id}/reserve`)).status).toBe(409);
    expect((await post(ctx.ada, `/books/${ctx.book._id}/reserve`)).body.message).toMatch(/already have this book/);
    expect((await post(ctx.mum, `/books/${ctx.book._id}/reserve`)).status).toBe(403);
    expect((await get(ctx.zain, `/books/${ctx.book._id}`)).body.data.book.reservation).toBe("waiting");
  });

  it("the first in the queue is told when a copy comes back and gets it ahead of anyone else", async () => {
    const a = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await lend(ctx.codes[1], ctx.teacher);
    await post(ctx.zain, `/books/${ctx.book._id}/reserve`);
    await post(ctx.lib, `/loans/${a._id}/return`);
    expect((await LibraryReservation.findOne()).status).toBe("ready");
    expect((await note(ctx.zain))[0].title).toBe("Your reserved book is ready");
    const walkIn = await as(ROLES.STUDENT, { email: "w@students.school.local" });
    await Student.create({ user: walkIn.user._id, studentId: "STU-3", dateOfBirth: new Date("2013-01-01"), gender: "male", yearGroup: "Year 7", guardians: [{ parent: ctx.mum.user._id }] });
    const blocked = await lend(ctx.codes[0], walkIn);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/being held for someone who reserved/);
    expect((await lend(ctx.codes[0], ctx.zain)).status).toBe(201);
    expect((await LibraryReservation.findOne()).status).toBe("fulfilled");
  });

  it("cancelling a held reservation passes the copy to the next person", async () => {
    const a = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await lend(ctx.codes[1], ctx.teacher);
    const r1 = (await post(ctx.zain, `/books/${ctx.book._id}/reserve`)).body.data.reservation;
    await post(ctx.lib, `/loans/${a._id}/return`);
    await LibraryReservation.create({ book: ctx.book._id, user: ctx.teacher.user._id }); // second in the queue
    expect((await api().delete(`/api/library/reservations/${r1._id}`).set(ctx.ada.h)).status).toBe(404); // not hers
    expect((await api().delete(`/api/library/reservations/${r1._id}`).set(ctx.zain.h)).status).toBe(200);
    expect((await note(ctx.teacher)).map((n) => n.title)).toContain("Your reserved book is ready");
  });

  it("new copies and repaired copies go to people waiting", async () => {
    await lend(ctx.codes[0], ctx.ada);
    await lend(ctx.codes[1], ctx.teacher);
    await post(ctx.zain, `/books/${ctx.book._id}/reserve`);
    await post(ctx.lib, `/books/${ctx.book._id}/copies`, { count: 1 });
    expect((await LibraryReservation.findOne()).status).toBe("ready");
  });
});

describe("a member's own record", () => {
  it("shows what they have, what they owe, what they've returned and what they're waiting for", async () => {
    const a = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await Loan.updateOne({ _id: a._id }, { dueDate: days(-10) });
    await post(ctx.lib, `/loans/${a._id}/return`);
    await lend(ctx.codes[0], ctx.ada);
    const me = (await get(ctx.ada, "/me")).body.data;
    expect(me.active).toHaveLength(1);
    expect(me.history).toHaveLength(1);
    expect(me.fines[0]).toMatchObject({ amount: 500, book: "Things Fall Apart" });
    expect(me.canBorrow).toBe(true);
    expect((await get(ctx.mum, "/me")).body.data.canBorrow).toBe(false);
  });

  it("a parent sees only their own children's loans and unpaid fines", async () => {
    await lend(ctx.codes[0], ctx.ada);
    await lend(ctx.codes[1], ctx.zain);
    const mine = (await get(ctx.mum, "/children")).body.data.children;
    expect(mine).toHaveLength(1);
    expect(mine[0].student.name).toBe("Ada Eze");
    expect(mine[0].active[0].book.title).toBe("Things Fall Apart");
    expect(JSON.stringify(mine)).not.toMatch(/Zain/);
    expect((await get(ctx.ada, "/children")).status).toBe(403);
  });
});

describe("lookups, stats and settings", () => {
  it("scanning a barcode says what it is and who has it", async () => {
    await lend(ctx.codes[0], ctx.ada);
    const out = (await get(ctx.lib, `/barcode/${ctx.codes[0]}`)).body.data;
    expect(out).toMatchObject({ status: "on_loan", book: { title: "Things Fall Apart" }, loan: { borrower: { name: "Ada Eze" } } });
    expect((await get(ctx.lib, `/barcode/${ctx.codes[1]}`)).body.data.loan).toBeNull();
    expect((await get(ctx.lib, "/barcode/NOPE")).status).toBe(404);
    expect((await get(ctx.ada, `/barcode/${ctx.codes[0]}`)).status).toBe(403);
  });

  it("gives the desk the headline numbers", async () => {
    const a = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await Loan.updateOne({ _id: a._id }, { dueDate: days(-12) });
    await post(ctx.lib, `/loans/${a._id}/return`);
    await lend(ctx.codes[0], ctx.zain);
    expect((await get(ctx.lib, "/stats")).body.data).toEqual({ titles: 1, copies: 2, onLoan: 1, overdue: 0, unpaidFines: 600, reservations: 0 });
  });

  it("the policy can be changed by the desk, with sensible limits, and takes effect", async () => {
    const body = { studentLoanDays: 7, staffLoanDays: 28, studentMaxLoans: 1, staffMaxLoans: 10, maxRenewals: 1, finePerDay: 100, maxOverdueFine: 1000, blockAboveFine: 200, dueSoonDays: 1 };
    expect((await api().put("/api/library/settings").set(ctx.lib.h).send({ ...body, studentLoanDays: 0 })).status).toBe(400);
    expect((await api().put("/api/library/settings").set(ctx.ada.h).send(body)).status).toBe(403);
    expect((await api().put("/api/library/settings").set(ctx.lib.h).send(body)).status).toBe(200);
    expect((await get(ctx.lib, "/settings")).body.data.settings.finePerDay).toBe(100);
    await lend(ctx.codes[0], ctx.ada);
    expect((await lend(ctx.codes[1], ctx.ada)).status).toBe(400); // limit is now 1
  });
});

describe("reminders", () => {
  it("warns two days before, and chases weekly once overdue, telling a student's parent too, once", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await Loan.updateOne({ _id: loan._id }, { dueDate: days(2) });
    await runLibraryReminders();
    await runLibraryReminders();
    expect((await note(ctx.ada)).map((n) => n.title)).toEqual(["Library book due soon"]);
    expect(await note(ctx.mum)).toHaveLength(0); // due-soon is the student's own business

    await Loan.updateOne({ _id: loan._id }, { dueDate: days(-1) });
    await runLibraryReminders();
    await runLibraryReminders();
    expect((await note(ctx.ada)).map((n) => n.title)).toEqual(["Library book due soon", "Library book overdue"]);
    expect((await note(ctx.mum)).map((n) => n.title)).toEqual(["Library book overdue"]);
    await Loan.updateOne({ _id: loan._id }, { dueDate: days(-3) });
    await runLibraryReminders(); // not a reminder day
    expect(await note(ctx.ada)).toHaveLength(2);
    await Loan.updateOne({ _id: loan._id }, { dueDate: days(-8) });
    await runLibraryReminders();
    expect(await note(ctx.ada)).toHaveLength(3);
  });

  it("ignores returned books", async () => {
    const loan = (await lend(ctx.codes[0], ctx.ada)).body.data.loan;
    await Loan.updateOne({ _id: loan._id }, { dueDate: days(-1), returnedAt: new Date() });
    await runLibraryReminders();
    expect(await Notification.countDocuments()).toBe(0);
  });
});
