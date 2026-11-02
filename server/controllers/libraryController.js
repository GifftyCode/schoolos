import mongoose from "mongoose";
import Book from "../models/Book.js";
import BookCopy from "../models/BookCopy.js";
import LibraryFine from "../models/LibraryFine.js";
import LibraryReservation from "../models/LibraryReservation.js";
import LibrarySettings from "../models/LibrarySettings.js";
import Loan from "../models/Loan.js";
import Staff from "../models/Staff.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { getNextSequence } from "../models/Counter.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { canBorrow, holdForNextReservation, issueLoan, overdueDays, renewLoan, returnLoan } from "../services/library.js";

const MANAGERS = [ROLES.LIBRARIAN, ROLES.ADMIN, ROLES.SUPER_ADMIN];
const isManager = (u) => MANAGERS.includes(u.role);
const sid = (x) => String(x?._id ?? x);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const oid = (id, what) => { if (!mongoose.isValidObjectId(id)) throw ApiError.notFound(`${what} not found`); return id; };

// ── Catalogue ─────────────────────────────────────────────────────────────────

async function countsFor(bookIds) {
  const rows = await BookCopy.aggregate([{ $match: { book: { $in: bookIds } } }, { $group: { _id: { book: "$book", status: "$status" }, n: { $sum: 1 } } }]);
  const map = new Map();
  for (const r of rows) {
    const c = map.get(sid(r._id.book)) ?? { total: 0, available: 0, onLoan: 0 };
    if (!["lost", "withdrawn"].includes(r._id.status)) c.total += r.n; // lost and withdrawn copies aren't part of the collection any more
    if (r._id.status === "available") c.available += r.n;
    if (r._id.status === "on_loan") c.onLoan += r.n;
    map.set(sid(r._id.book), c);
  }
  return map;
}

const bookItem = (b, counts, mine) => ({
  _id: b._id, title: b.title, authors: b.authors, isbn: b.isbn || "", publisher: b.publisher || "", year: b.year ?? null, category: b.category || "",
  language: b.language || "", shelf: b.shelf || "", description: b.description || "", price: b.price ?? 0,
  copies: counts ?? { total: 0, available: 0, onLoan: 0 },
  ...(mine ? { reservation: mine } : {}),
});

// GET /api/library/books?q=&category=&available=true&page=&limit=
export const listBooks = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  const q = String(req.query.q ?? "").trim().slice(0, 80);
  if (q) { const re = new RegExp(escapeRe(q), "i"); filter.$or = [{ title: re }, { authors: re }, { isbn: re }, { category: re }]; }
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.available === "true") filter._id = { $in: await BookCopy.distinct("book", { status: "available" }) };
  const [books, total] = await Promise.all([Book.find(filter).sort({ title: 1 }).skip(skip).limit(limit), Book.countDocuments(filter)]);
  const ids = books.map((b) => b._id);
  const [counts, mine] = await Promise.all([countsFor(ids), LibraryReservation.find({ book: { $in: ids }, user: req.user._id, status: { $in: ["waiting", "ready"] } })]);
  const mineBy = new Map(mine.map((r) => [sid(r.book), r.status]));
  res.json({ success: true, data: { ...paginatedResponse({ items: books.map((b) => bookItem(b, counts.get(sid(b._id)), mineBy.get(sid(b._id)))), total, page, limit }), categories: (await Book.distinct("category")).filter(Boolean).sort() } });
});

// GET /api/library/books/:id — managers also get every copy and who has it
export const getBook = asyncHandler(async (req, res) => {
  const book = await Book.findById(oid(req.params.id, "Book"));
  if (!book) throw ApiError.notFound("Book not found");
  const counts = (await countsFor([book._id])).get(sid(book._id));
  const mine = await LibraryReservation.findOne({ book: book._id, user: req.user._id, status: { $in: ["waiting", "ready"] } });
  const out = { book: bookItem(book, counts, mine?.status) };
  if (isManager(req.user)) {
    const [copies, loans, queue] = await Promise.all([
      BookCopy.find({ book: book._id }).sort({ barcode: 1 }),
      Loan.find({ book: book._id, returnedAt: null }).populate("borrower", "firstName lastName"),
      LibraryReservation.find({ book: book._id, status: { $in: ["waiting", "ready"] } }).sort({ createdAt: 1 }).populate("user", "firstName lastName"),
    ]);
    const loanBy = new Map(loans.map((l) => [sid(l.copy), l]));
    out.copies = copies.map((c) => ({ _id: c._id, barcode: c.barcode, status: c.status, note: c.note || "", loan: loanBy.get(sid(c._id)) ? { id: loanBy.get(sid(c._id))._id, borrower: `${loanBy.get(sid(c._id)).borrower.firstName} ${loanBy.get(sid(c._id)).borrower.lastName}`, dueDate: loanBy.get(sid(c._id)).dueDate } : null }));
    out.reservations = queue.map((r) => ({ _id: r._id, user: `${r.user.firstName} ${r.user.lastName}`, status: r.status, since: r.createdAt }));
  }
  res.json({ success: true, data: out });
});

async function makeCopies(bookId, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push({ book: bookId, barcode: `LIB-${String(await getNextSequence("libcopy")).padStart(6, "0")}` });
  return count ? BookCopy.insertMany(out) : [];
}

// POST /api/library/books
export const createBook = asyncHandler(async (req, res) => {
  const { copies, ...fields } = req.body;
  const book = await Book.create({ ...fields, createdBy: req.user._id });
  const made = await makeCopies(book._id, copies);
  res.status(201).json({ success: true, message: "Book added", data: { book: bookItem(book, { total: made.length, available: made.length, onLoan: 0 }), barcodes: made.map((c) => c.barcode) } });
});

// PATCH /api/library/books/:id
export const updateBook = asyncHandler(async (req, res) => {
  const book = await Book.findByIdAndUpdate(oid(req.params.id, "Book"), { $set: req.body }, { new: true, runValidators: true });
  if (!book) throw ApiError.notFound("Book not found");
  res.json({ success: true, message: "Saved", data: { book: bookItem(book, (await countsFor([book._id])).get(sid(book._id))) } });
});

// DELETE /api/library/books/:id — only a title nobody has ever borrowed
export const removeBook = asyncHandler(async (req, res) => {
  const book = await Book.findById(oid(req.params.id, "Book"));
  if (!book) throw ApiError.notFound("Book not found");
  if (await Loan.exists({ book: book._id })) throw ApiError.conflict("This book has been borrowed before, so it stays in the records. Withdraw its copies instead.");
  await BookCopy.deleteMany({ book: book._id });
  await LibraryReservation.deleteMany({ book: book._id });
  await book.deleteOne();
  res.json({ success: true, message: "Book removed" });
});

// POST /api/library/books/:id/copies
export const addCopies = asyncHandler(async (req, res) => {
  const book = await Book.findById(oid(req.params.id, "Book"));
  if (!book) throw ApiError.notFound("Book not found");
  const made = await makeCopies(book._id, req.body.count);
  for (let i = 0; i < made.length; i++) await holdForNextReservation(book); // new copies go to people waiting
  res.status(201).json({ success: true, message: `${made.length} cop${made.length === 1 ? "y" : "ies"} added`, data: { barcodes: made.map((c) => c.barcode) } });
});

// PATCH /api/library/copies/:id — repaired, written off, withdrawn…
export const setCopyStatus = asyncHandler(async (req, res) => {
  const copy = await BookCopy.findById(oid(req.params.id, "Copy"));
  if (!copy) throw ApiError.notFound("Copy not found");
  if (copy.status === "on_loan") throw ApiError.conflict("This copy is out on loan. Take it back first.");
  const was = copy.status;
  copy.status = req.body.status;
  copy.note = req.body.note;
  await copy.save();
  if (was !== "available" && copy.status === "available") await holdForNextReservation(await Book.findById(copy.book));
  res.json({ success: true, message: "Saved", data: { copy } });
});

// ── Loans ─────────────────────────────────────────────────────────────────────

const loanItem = (l, today = schoolToday()) => ({
  _id: l._id, book: { id: sid(l.book), title: l.book?.title ?? "", authors: l.book?.authors ?? [] }, barcode: l.copy?.barcode ?? "",
  borrower: l.borrower?.firstName ? { id: sid(l.borrower), name: `${l.borrower.firstName} ${l.borrower.lastName}`, role: l.borrower.role } : undefined,
  issuedAt: l.issuedAt, dueDate: l.dueDate, renewals: l.renewals, returnedAt: l.returnedAt, outcome: l.outcome ?? null,
  overdueDays: l.returnedAt ? 0 : overdueDays(l, today),
});
const populateLoan = (q) => q.populate("book", "title authors").populate("copy", "barcode").populate("borrower", "firstName lastName role");
const fineItem = (f) => ({ _id: f._id, reason: f.reason, amount: f.amount, currency: f.currency, status: f.status, resolution: f.resolution || "", createdAt: f.createdAt, resolvedAt: f.resolvedAt || null,
  borrower: f.borrower?.firstName ? `${f.borrower.firstName} ${f.borrower.lastName}` : undefined, book: f.loan?.book?.title });

// POST /api/library/loans { barcode, borrowerId }
export const issue = asyncHandler(async (req, res) => {
  const loan = await issueLoan({ barcode: req.body.barcode, borrowerId: req.body.borrowerId, by: req.user });
  res.status(201).json({ success: true, message: "Book lent", data: { loan: loanItem(await populateLoan(Loan.findById(loan._id))) } });
});

// POST /api/library/loans/:id/return
export const giveBack = asyncHandler(async (req, res) => {
  const loan = await Loan.findById(oid(req.params.id, "Loan"));
  if (!loan) throw ApiError.notFound("Loan not found");
  const r = await returnLoan(loan, req.body, req.user);
  res.json({ success: true, message: r.fines.length ? "Returned, with a fine" : "Returned", data: { loan: loanItem(await populateLoan(Loan.findById(loan._id))), fines: r.fines.map(fineItem), overdueDays: r.overdueDays } });
});

// POST /api/library/loans/:id/renew — the borrower, or the librarian on their behalf
export const renew = asyncHandler(async (req, res) => {
  const loan = await Loan.findById(oid(req.params.id, "Loan"));
  if (!loan || (!isManager(req.user) && sid(loan.borrower) !== sid(req.user))) throw ApiError.notFound("Loan not found");
  const done = await renewLoan(loan, req.user);
  res.json({ success: true, message: "Renewed", data: { loan: loanItem(await populateLoan(Loan.findById(done._id))) } });
});

// GET /api/library/loans?status=active|overdue|returned&q=&page=  — librarian
export const listLoans = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const today = schoolToday();
  const status = ["active", "overdue", "returned"].includes(req.query.status) ? req.query.status : "active";
  const filter = status === "returned" ? { returnedAt: { $ne: null } } : status === "overdue" ? { returnedAt: null, dueDate: { $lt: today } } : { returnedAt: null };
  const q = String(req.query.q ?? "").trim().slice(0, 80);
  if (q) {
    const re = new RegExp(escapeRe(q), "i");
    const [users, books, copies] = await Promise.all([User.find({ $or: [{ firstName: re }, { lastName: re }] }).distinct("_id"), Book.find({ title: re }).distinct("_id"), BookCopy.find({ barcode: re }).distinct("_id")]);
    filter.$or = [{ borrower: { $in: users } }, { book: { $in: books } }, { copy: { $in: copies } }];
  }
  const [rows, total] = await Promise.all([populateLoan(Loan.find(filter).sort(status === "returned" ? { returnedAt: -1 } : { dueDate: 1 }).skip(skip).limit(limit)), Loan.countDocuments(filter)]);
  res.json({ success: true, data: paginatedResponse({ items: rows.map((l) => loanItem(l, today)), total, page, limit }) });
});

// GET /api/library/me — the signed-in member's loans, fines and reservations
export const mine = asyncHandler(async (req, res) => {
  const [active, history, fines, reservations] = await Promise.all([
    populateLoan(Loan.find({ borrower: req.user._id, returnedAt: null }).sort({ dueDate: 1 })),
    populateLoan(Loan.find({ borrower: req.user._id, returnedAt: { $ne: null } }).sort({ returnedAt: -1 }).limit(20)),
    LibraryFine.find({ borrower: req.user._id }).sort({ createdAt: -1 }).limit(30).populate({ path: "loan", select: "book", populate: { path: "book", select: "title" } }),
    LibraryReservation.find({ user: req.user._id, status: { $in: ["waiting", "ready"] } }).sort({ createdAt: 1 }).populate("book", "title authors"),
  ]);
  res.json({ success: true, data: { canBorrow: canBorrow(req.user), active: active.map((l) => loanItem(l)), history: history.map((l) => loanItem(l)), fines: fines.map(fineItem), reservations: reservations.map((r) => ({ _id: r._id, status: r.status, book: { id: sid(r.book), title: r.book?.title ?? "" } })) } });
});

// GET /api/library/children — a parent sees what their children have out and owe
export const children = asyncHandler(async (req, res) => {
  const kids = await Student.find({ "guardians.parent": req.user._id }).populate("user", "firstName lastName");
  const items = await Promise.all(kids.map(async (s) => ({
    student: { id: sid(s), name: `${s.user.firstName} ${s.user.lastName}` },
    active: (await populateLoan(Loan.find({ borrower: s.user._id, returnedAt: null }).sort({ dueDate: 1 }))).map((l) => loanItem(l)),
    fines: (await LibraryFine.find({ borrower: s.user._id, status: "unpaid" }).populate({ path: "loan", select: "book", populate: { path: "book", select: "title" } })).map(fineItem),
  })));
  res.json({ success: true, data: { children: items } });
});

// ── Fines ─────────────────────────────────────────────────────────────────────

// GET /api/library/fines?status=
export const listFines = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = ["unpaid", "paid", "waived"].includes(req.query.status) ? { status: req.query.status } : { status: "unpaid" };
  const [rows, total] = await Promise.all([
    LibraryFine.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("borrower", "firstName lastName").populate({ path: "loan", select: "book", populate: { path: "book", select: "title" } }),
    LibraryFine.countDocuments(filter),
  ]);
  res.json({ success: true, data: paginatedResponse({ items: rows.map(fineItem), total, page, limit }) });
});

const resolveFine = (status) => asyncHandler(async (req, res) => {
  const fine = await LibraryFine.findOneAndUpdate({ _id: oid(req.params.id, "Fine"), status: "unpaid" }, { $set: { status, resolvedBy: req.user._id, resolvedAt: new Date(), resolution: req.body.note || undefined } }, { new: true });
  if (!fine) {
    if (!(await LibraryFine.exists({ _id: req.params.id }))) throw ApiError.notFound("Fine not found");
    throw ApiError.conflict("This fine has already been settled");
  }
  res.json({ success: true, message: status === "paid" ? "Marked as paid" : "Fine waived", data: { fine: fineItem(fine) } });
});
export const payFine = resolveFine("paid");
export const waiveFine = resolveFine("waived");

// ── Reservations ──────────────────────────────────────────────────────────────

// POST /api/library/books/:id/reserve
export const reserve = asyncHandler(async (req, res) => {
  if (!canBorrow(req.user)) throw ApiError.forbidden("Only students and staff can reserve books");
  const book = await Book.findById(oid(req.params.id, "Book"));
  if (!book) throw ApiError.notFound("Book not found");
  if ((await BookCopy.countDocuments({ book: book._id, status: "available" })) > 0 && !(await LibraryReservation.exists({ book: book._id, status: { $in: ["waiting", "ready"] } }))) {
    throw ApiError.badRequest("A copy is on the shelf right now. You can borrow it at the library desk.");
  }
  if (await Loan.exists({ book: book._id, borrower: req.user._id, returnedAt: null })) throw ApiError.badRequest("You already have this book.");
  try {
    const r = await LibraryReservation.create({ book: book._id, user: req.user._id });
    res.status(201).json({ success: true, message: "Reserved. We'll tell you when it's ready.", data: { reservation: { _id: r._id, status: r.status } } });
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict("You've already reserved this book");
    throw err;
  }
});

// DELETE /api/library/reservations/:id — the person, or the librarian
export const cancelReservation = asyncHandler(async (req, res) => {
  const r = await LibraryReservation.findOne({ _id: oid(req.params.id, "Reservation"), status: { $in: ["waiting", "ready"] } });
  if (!r || (!isManager(req.user) && sid(r.user) !== sid(req.user))) throw ApiError.notFound("Reservation not found");
  const wasReady = r.status === "ready";
  r.status = "cancelled";
  await r.save();
  if (wasReady) await holdForNextReservation(await Book.findById(r.book)); // the held copy goes to the next person
  res.json({ success: true, message: "Reservation cancelled" });
});

// ── Desk helpers ──────────────────────────────────────────────────────────────

// GET /api/library/members?q= — find a student or staff member to lend to
export const members = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ success: true, data: { members: [] } });
  const re = new RegExp(escapeRe(q), "i");
  const [students, staff] = await Promise.all([
    Student.find({ status: "active" }).populate({ path: "user", match: { isActive: true }, select: "firstName lastName" }).populate("class", "name").then((all) =>
      all.filter((s) => s.user && (re.test(`${s.user.firstName} ${s.user.lastName}`) || re.test(s.studentId))).slice(0, 10)),
    Staff.find({ status: { $ne: "inactive" } }).populate({ path: "user", match: { isActive: true }, select: "firstName lastName role" }).then((all) =>
      all.filter((s) => s.user && re.test(`${s.user.firstName} ${s.user.lastName}`) || (s.user && re.test(s.staffId))).slice(0, 10)),
  ]);
  const ids = [...students.map((s) => s.user._id), ...staff.map((s) => s.user._id)];
  const [loans, owed] = await Promise.all([
    Loan.aggregate([{ $match: { borrower: { $in: ids }, returnedAt: null } }, { $group: { _id: "$borrower", n: { $sum: 1 } } }]),
    LibraryFine.aggregate([{ $match: { borrower: { $in: ids }, status: "unpaid" } }, { $group: { _id: "$borrower", total: { $sum: "$amount" } } }]),
  ]);
  const loanBy = new Map(loans.map((l) => [sid(l._id), l.n]));
  const owedBy = new Map(owed.map((l) => [sid(l._id), l.total]));
  const shape = (user, extra) => ({ userId: sid(user), name: `${user.firstName} ${user.lastName}`, loans: loanBy.get(sid(user)) ?? 0, owes: owedBy.get(sid(user)) ?? 0, ...extra });
  res.json({ success: true, data: { members: [
    ...students.map((s) => shape(s.user, { kind: "student", code: s.studentId, detail: s.class?.name ?? s.yearGroup ?? "" })),
    ...staff.map((s) => shape(s.user, { kind: "staff", code: s.staffId, detail: s.jobTitle ?? "" })),
  ] } });
});

// GET /api/library/barcode/:code — what is this copy, who has it? (the desk scans a book to look it up)
export const lookup = asyncHandler(async (req, res) => {
  const copy = await BookCopy.findOne({ barcode: String(req.params.code).trim().toUpperCase() }).populate("book", "title authors");
  if (!copy) throw ApiError.notFound("No book has that barcode");
  const loan = copy.status === "on_loan" ? await populateLoan(Loan.findOne({ copy: copy._id, returnedAt: null })) : null;
  res.json({ success: true, data: { barcode: copy.barcode, status: copy.status, book: { id: sid(copy.book), title: copy.book.title, authors: copy.book.authors }, loan: loan ? loanItem(loan) : null } });
});

// GET /api/library/stats
export const stats = asyncHandler(async (req, res) => {
  const today = schoolToday();
  const [titles, copies, onLoan, overdue, owed, waiting] = await Promise.all([
    Book.countDocuments(), BookCopy.countDocuments({ status: { $nin: ["lost", "withdrawn"] } }), Loan.countDocuments({ returnedAt: null }),
    Loan.countDocuments({ returnedAt: null, dueDate: { $lt: today } }),
    LibraryFine.aggregate([{ $match: { status: "unpaid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    LibraryReservation.countDocuments({ status: { $in: ["waiting", "ready"] } }),
  ]);
  res.json({ success: true, data: { titles, copies, onLoan, overdue, unpaidFines: owed[0]?.total ?? 0, reservations: waiting } });
});

// ── Settings ──────────────────────────────────────────────────────────────────
export const getSettings = asyncHandler(async (req, res) => res.json({ success: true, data: { settings: await LibrarySettings.current() } }));
export const putSettings = asyncHandler(async (req, res) => {
  const s = await LibrarySettings.current();
  s.set(req.body);
  await s.save();
  res.json({ success: true, message: "Library settings saved", data: { settings: s } });
});
