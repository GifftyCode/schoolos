import Book from "../models/Book.js";
import BookCopy from "../models/BookCopy.js";
import LibraryFine from "../models/LibraryFine.js";
import LibraryReservation from "../models/LibraryReservation.js";
import LibrarySettings from "../models/LibrarySettings.js";
import Loan from "../models/Loan.js";
import SchoolSettings from "../models/SchoolSettings.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { ROLES } from "../utils/roles.js";
import { schoolToday } from "../utils/schoolDate.js";
import { guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";
import { REGION } from "../config/region.js";

const DAY = 86_400_000;
const round2 = (n) => Math.round(n * 100) / 100;
const money = (n, currency) => new Intl.NumberFormat(REGION.locale, { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
const dateLong = (d) => new Intl.DateTimeFormat(REGION.locale, { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(d));
const sid = (x) => String(x?._id ?? x);

/** Students and staff can borrow. Parents and the signed-out can only browse. */
export const canBorrow = (user) => user.role !== ROLES.PARENT;
const isStudent = (user) => user.role === ROLES.STUDENT;

/** A due date lands on a school day: Saturday and Sunday roll to Monday. */
export function dueDateFrom(start, days) {
  let d = new Date(start.getTime() + days * DAY);
  while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() + DAY);
  return d;
}

const limitsFor = (settings, user) => (isStudent(user)
  ? { days: settings.studentLoanDays, max: settings.studentMaxLoans }
  : { days: settings.staffLoanDays, max: settings.staffMaxLoans });

export const overdueDays = (loan, today = schoolToday()) => Math.max(Math.round((today - new Date(loan.dueDate)) / DAY), 0);

/** The borrowers' people (students and their guardians) to tell about a problem. */
async function peopleToTell(borrower) {
  if (!isStudent(borrower)) return [borrower._id];
  const student = await Student.findOne({ user: borrower._id }).select("_id");
  return [borrower._id, ...(student ? await guardianUserIds([student._id]) : [])];
}

export async function issueLoan({ barcode, borrowerId, by }) {
  const code = String(barcode ?? "").trim().toUpperCase();
  const copy = await BookCopy.findOne({ barcode: code });
  if (!copy) throw ApiError.notFound(`No book has the barcode ${code}`);
  const book = await Book.findById(copy.book);
  if (copy.status !== "available") {
    throw ApiError.conflict(copy.status === "on_loan" ? `"${book.title}" (${code}) is already out on loan` : `"${book.title}" (${code}) is ${copy.status} and can't be lent`);
  }

  const borrower = await User.findOne({ _id: borrowerId, isActive: true });
  if (!borrower || !canBorrow(borrower)) throw ApiError.notFound("That borrower can't be found");
  if (isStudent(borrower)) {
    const s = await Student.findOne({ user: borrower._id });
    if (!s || s.status !== "active") throw ApiError.badRequest("Only current students can borrow books");
  }

  const [settings, school, active, unpaid] = await Promise.all([
    LibrarySettings.current(),
    SchoolSettings.getSettings(),
    Loan.find({ borrower: borrower._id, returnedAt: null }),
    LibraryFine.aggregate([{ $match: { borrower: borrower._id, status: "unpaid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
  ]);
  const { days, max } = limitsFor(settings, borrower);
  const today = schoolToday();
  const name = `${borrower.firstName} ${borrower.lastName}`;
  if (active.length >= max) throw ApiError.badRequest(`${name} already has ${active.length} book${active.length === 1 ? "" : "s"} out, which is the limit.`);
  const late = active.filter((l) => new Date(l.dueDate) < today);
  if (late.length) throw ApiError.badRequest(`${name} has ${late.length} overdue book${late.length === 1 ? "" : "s"}. Those need to come back first.`);
  const owed = unpaid[0]?.total ?? 0;
  if (owed > settings.blockAboveFine) throw ApiError.badRequest(`${name} owes ${money(owed, school.currency)} in library fines. Those need to be settled before borrowing more.`);
  if (active.some((l) => sid(l.book) === sid(book))) throw ApiError.badRequest(`${name} already has a copy of "${book.title}".`);

  // Hold the queue fairly: people who reserved come first, and a copy can't be taken from under them.
  const queue = await LibraryReservation.find({ book: book._id, status: { $in: ["waiting", "ready"] } }).sort({ createdAt: 1 });
  const availableNow = await BookCopy.countDocuments({ book: book._id, status: "available" });
  const mine = queue.findIndex((r) => sid(r.user) === sid(borrower));
  if (mine >= 0 ? mine >= availableNow : queue.length >= availableNow) {
    throw ApiError.conflict(`"${book.title}" is being held for ${mine >= 0 ? "people who reserved it before" : "someone who reserved it"}.`);
  }

  const claimed = await BookCopy.findOneAndUpdate({ _id: copy._id, status: "available" }, { $set: { status: "on_loan" } }, { new: true });
  if (!claimed) throw ApiError.conflict(`"${book.title}" has just been lent to someone else`);
  let loan;
  try {
    loan = await Loan.create({ copy: copy._id, book: book._id, borrower: borrower._id, issuedBy: by._id, dueDate: dueDateFrom(today, days) });
  } catch (err) {
    await BookCopy.updateOne({ _id: copy._id }, { $set: { status: "available" } });
    throw err.code === 11000 ? ApiError.conflict(`"${book.title}" has just been lent to someone else`) : err;
  }
  if (mine >= 0) await LibraryReservation.updateOne({ _id: queue[mine]._id }, { $set: { status: "fulfilled" } });
  return loan;
}

async function addFine(loan, borrower, reason, amount, currency) {
  if (!(amount > 0)) return null;
  try {
    const fine = await LibraryFine.create({ loan: loan._id, borrower: borrower._id, reason, amount: round2(amount), currency });
    await notifySafe({
      users: await peopleToTell(borrower), category: "library", link: "/dashboard/library",
      title: `Library fine: ${money(fine.amount, currency)}`,
      body: `${money(fine.amount, currency)} was added for ${reason === "overdue" ? "a book returned late" : reason === "lost" ? "a lost book" : "a damaged book"}.`,
      dedupeKey: `lib-fine:${fine._id}`,
    });
    return fine;
  } catch (err) {
    if (err.code === 11000) return null; // already recorded
    throw err;
  }
}

/** Take a book back. `outcome` says what state it came back in; a lost book needs a replacement cost. */
export async function returnLoan(loan, { outcome = "returned", note, damageFine = 0, replacementCost }, by) {
  if (loan.returnedAt) throw ApiError.conflict("This book has already been returned");
  const [book, borrower, settings, school] = await Promise.all([Book.findById(loan.book), User.findById(loan.borrower), LibrarySettings.current(), SchoolSettings.getSettings()]);
  const cost = round2(replacementCost ?? book.price ?? 0);
  if (outcome === "lost" && !(cost > 0)) throw ApiError.badRequest("Enter what it costs to replace the lost book.");

  const done = await Loan.findOneAndUpdate({ _id: loan._id, returnedAt: null }, { $set: { returnedAt: new Date(), returnedTo: by._id, outcome, note: note || undefined } }, { new: true });
  if (!done) throw ApiError.conflict("This book has already been returned");
  await BookCopy.updateOne({ _id: loan.copy }, { $set: { status: outcome === "lost" ? "lost" : outcome === "damaged" ? "damaged" : "available" } });

  const days = overdueDays(loan);
  const fines = [];
  if (days > 0) fines.push(await addFine(done, borrower, "overdue", Math.min(days * settings.finePerDay, settings.maxOverdueFine), school.currency));
  if (outcome === "damaged") fines.push(await addFine(done, borrower, "damaged", damageFine, school.currency));
  if (outcome === "lost") fines.push(await addFine(done, borrower, "lost", cost, school.currency));

  if (outcome === "returned") await holdForNextReservation(book);
  return { loan: done, fines: fines.filter(Boolean), overdueDays: days };
}

/** A copy is back on the shelf: tell the first person waiting for the title. */
export async function holdForNextReservation(book) {
  const next = await LibraryReservation.findOneAndUpdate({ book: book._id, status: "waiting" }, { $set: { status: "ready", readyAt: new Date() } }, { sort: { createdAt: 1 }, new: true });
  if (!next) return null;
  await notifySafe({
    users: [next.user], category: "library", link: "/dashboard/library",
    title: "Your reserved book is ready", body: `"${book.title}" is back and waiting for you at the library desk.`, dedupeKey: `lib-ready:${next._id}`,
  });
  return next;
}

export async function renewLoan(loan, actor) {
  const settings = await LibrarySettings.current();
  if (loan.returnedAt) throw ApiError.conflict("This book has already been returned");
  const today = schoolToday();
  if (new Date(loan.dueDate) < today) throw ApiError.badRequest("This book is overdue. Please bring it back to the library.");
  if (loan.renewals >= settings.maxRenewals) throw ApiError.badRequest(`Books can be renewed ${settings.maxRenewals === 0 ? "never" : `${settings.maxRenewals} time${settings.maxRenewals === 1 ? "" : "s"}`}. Please return it.`);
  if (await LibraryReservation.exists({ book: loan.book, status: { $in: ["waiting", "ready"] } })) throw ApiError.conflict("Someone else has reserved this book, so it can't be renewed.");
  const borrower = await User.findById(loan.borrower);
  const { days } = limitsFor(settings, borrower);
  const next = dueDateFrom(new Date(Math.max(new Date(loan.dueDate).getTime(), today.getTime())), days);
  const done = await Loan.findOneAndUpdate({ _id: loan._id, returnedAt: null, renewals: loan.renewals }, { $set: { dueDate: next }, $inc: { renewals: 1 } }, { new: true });
  if (!done) throw ApiError.conflict("This loan has just changed. Refresh and try again.");
  void actor;
  return done;
}

/** Daily reminders: books due soon, and overdue books (weekly), to the borrower and, for students, their guardians. */
export async function runLibraryReminders({ now = new Date() } = {}) {
  const today = schoolToday(now);
  const settings = await LibrarySettings.current();
  const open = await Loan.find({ returnedAt: null, dueDate: { $lte: new Date(today.getTime() + (settings.dueSoonDays + 1) * DAY) } }).populate("book", "title").populate("borrower", "firstName lastName role");
  let sent = 0;
  for (const loan of open) {
    if (!loan.borrower || !loan.book) continue;
    const until = Math.round((new Date(loan.dueDate) - today) / DAY);
    const late = -until;
    let r = null;
    if (until === settings.dueSoonDays && settings.dueSoonDays > 0) {
      r = { key: `lib-soon:${loan._id}:${loan.renewals}`, title: "Library book due soon", body: `"${loan.book.title}" is due back on ${dateLong(loan.dueDate)}.`, users: [loan.borrower._id] };
    } else if (late >= 1 && (late - 1) % 7 === 0) {
      r = { key: `lib-overdue:${loan._id}:${late}`, title: "Library book overdue", body: `"${loan.book.title}" was due on ${dateLong(loan.dueDate)}. Please return it to the library. A fine builds up each day.`, users: await peopleToTell(loan.borrower) };
    }
    if (!r) continue;
    sent += (await notifySafe({ users: r.users, category: "library", link: "/dashboard/library", title: r.title, body: r.body, dedupeKey: r.key })).notified;
  }
  return { reminders: sent };
}
