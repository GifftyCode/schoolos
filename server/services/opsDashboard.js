import Book from "../models/Book.js";
import BookCopy from "../models/BookCopy.js";
import ClinicVisit from "../models/ClinicVisit.js";
import LibraryFine from "../models/LibraryFine.js";
import LibraryReservation from "../models/LibraryReservation.js";
import Loan from "../models/Loan.js";
import TransportAssignment from "../models/TransportAssignment.js";
import TransportRoute from "../models/TransportRoute.js";
import TransportTrip from "../models/TransportTrip.js";
import Vehicle from "../models/Vehicle.js";
import Visitor from "../models/Visitor.js";
import { env } from "../config/env.js";
import { schoolToday } from "../utils/schoolDate.js";
import { stockAlerts } from "./clinic.js";
import { stockOverview } from "./inventory.js";
import { expiringItems } from "./transport.js";

// The home screens for the people who run a department (library, sick bay, stores, school bus): the few numbers they
// check first thing, and what needs doing today. Each reuses what that department's own screens already count.
const DAY = 86_400_000;
const sid = (x) => String(x?._id ?? x);

export async function libraryHome() {
  const today = schoolToday();
  const [titles, copies, onLoan, overdue, fines, reservations, dueToday, ready] = await Promise.all([
    Book.countDocuments(), BookCopy.countDocuments({ status: { $nin: ["lost", "withdrawn"] } }), Loan.countDocuments({ returnedAt: null }),
    Loan.countDocuments({ returnedAt: null, dueDate: { $lt: today } }),
    LibraryFine.aggregate([{ $match: { status: "unpaid" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    LibraryReservation.countDocuments({ status: { $in: ["waiting", "ready"] } }),
    Loan.countDocuments({ returnedAt: null, dueDate: today }),
    LibraryReservation.countDocuments({ status: "ready" }),
  ]);
  return { titles, copies, onLoan, overdue, dueToday, unpaidFines: fines[0]?.total ?? 0, reservations, readyForPickup: ready };
}

export async function clinicHome() {
  const tz = env.DEFAULT_TIMEZONE;
  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const weekAgo = new Date(Date.now() - 7 * DAY);
  const [recent, alerts] = await Promise.all([
    ClinicVisit.find({ visitedAt: { $gte: weekAgo } }).select("visitedAt outcome").lean(),
    stockAlerts(),
  ]);
  const day = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const today = recent.filter((v) => day(v.visitedAt) === todayKey);
  return {
    visitsToday: today.length, visitsThisWeek: recent.length,
    sentHomeToday: today.filter((v) => v.outcome === "sent_home").length,
    stockAlerts: alerts.length, alerts: alerts.slice(0, 5),
  };
}

export async function storesHome() {
  const o = await stockOverview();
  return { items: o.items, stockValue: o.stockValue, lowStock: o.lowStock.length, low: o.lowStock.slice(0, 6), pendingRequests: o.pendingRequests, warrantyExpiring: o.warrantyExpiring.length, warranties: o.warrantyExpiring.slice(0, 4) };
}

export async function transportHome() {
  const today = schoolToday();
  const [vehicles, routes, seats, trips, expiring] = await Promise.all([
    Vehicle.countDocuments({ status: "active" }), TransportRoute.find({ active: true }).select("name vehicle driver minder"),
    TransportAssignment.countDocuments({ status: "active" }), TransportTrip.find({ date: today }).populate("route", "name"), expiringItems({ within: 30 }),
  ]);
  return {
    vehicles, routes: routes.length, seats, expiring: expiring.length,
    needsAttention: routes.filter((r) => !r.vehicle || !r.driver).length,
    today: trips.map((t) => ({ id: sid(t), route: t.route?.name ?? "", direction: t.direction, status: t.status, boarded: t.entries.filter((e) => ["boarded", "dropped"].includes(e.status)).length, total: t.entries.length })),
  };
}

/** The gate's home: who is on site, who is expected, and anything the gate should look at. */
export async function gateHome() {
  const start = schoolToday();
  const end = new Date(start.getTime() + 864e5);
  const [onSite, expected, leftToday, unlisted, stale, recent] = await Promise.all([
    Visitor.countDocuments({ status: "on_site" }),
    Visitor.countDocuments({ status: "expected", expectedAt: { $gte: start, $lt: end } }),
    Visitor.countDocuments({ status: "left", checkedOutAt: { $gte: start } }),
    Visitor.countDocuments({ purpose: "collect_student", collectorVerified: false, checkedInAt: { $gte: start } }),
    Visitor.countDocuments({ status: "on_site", checkedInAt: { $lt: start } }),
    Visitor.find({ status: "expected", expectedAt: { $gte: start, $lt: end } }).sort({ expectedAt: 1 }).limit(6).select("name purpose expectedAt organisation"),
  ]);
  return { onSite, expected, leftToday, unlisted, stale, next: recent.map((v) => ({ id: sid(v), name: v.name, purpose: v.purpose, organisation: v.organisation || "", expectedAt: v.expectedAt })) };
}
