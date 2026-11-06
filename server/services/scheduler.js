import Invoice from "../models/Invoice.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { dayKey } from "../utils/timetable.js";
import { schoolToday } from "../utils/schoolDate.js";
import { installmentSchedule } from "../utils/financeHelpers.js";
import { guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";
import { runLibraryReminders } from "./library.js";
import { runTransportReminders } from "./transport.js";
import { runClinicReminders } from "./clinic.js";
import { runInventoryReminders } from "./inventory.js";
import { runBoardingReminders } from "./boarding.js";
import { REGION } from "../config/region.js";

const DAY = 86_400_000;
const money = (n, currency) => new Intl.NumberFormat(REGION.locale, { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
const dateLong = (d) => new Intl.DateTimeFormat(REGION.locale, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(d));

/**
 * Fee reminders: three days before an invoice is due, the day after it becomes overdue,
 * and weekly after that. Every reminder has a per-day dedupe key, so running this as
 * often as you like (or on two servers) sends each reminder once.
 */
export async function runFeeReminders({ now = new Date() } = {}) {
  const today = schoolToday(now);
  const settings = await SchoolSettings.getSettings();
  const horizon = new Date(today.getTime() + 3 * DAY + DAY);
  // An invoice on a payment plan can have an early instalment due long before its final due date.
  const open = await Invoice.find({
    status: { $nin: ["cancelled", "paid"] },
    $or: [{ dueDate: { $lte: horizon } }, { "plan.installments.dueDate": { $lte: horizon } }],
  }).populate({ path: "student", select: "user", populate: { path: "user", select: "firstName" } });

  let sent = 0;
  for (const inv of open) {
    const balance = Math.round((inv.totalAmount - inv.amountPaid) * 100) / 100;
    if (balance <= 0 || !inv.student) continue;
    const plan = installmentSchedule(inv.toObject(), now);
    // What is being asked for, and by when: the next unpaid instalment, or the whole invoice.
    const due = plan ? plan.next : { dueDate: inv.dueDate, due: balance, label: null };
    if (!due) continue;
    const amount = plan ? Math.round((plan.dueNow > 0 && plan.next.state === "overdue" ? plan.dueNow : due.due) * 100) / 100 : balance;
    const daysUntilDue = Math.round((dayKey(due.dueDate) - today) / DAY);
    const daysOverdue = -daysUntilDue;
    const child = inv.student.user.firstName;
    const what = due.label ? `${due.label} (${money(amount, settings.currency)})` : money(amount, settings.currency);
    // Plan reminders are keyed by the instalment's date, so each instalment gets its own reminders.
    const tag = plan ? `:${dayKey(due.dueDate).toISOString().slice(0, 10)}` : "";

    let reminder = null;
    if (daysUntilDue === 3) {
      reminder = { key: `fee-soon:${inv._id}${tag}`, title: `Fees due in 3 days: ${inv.invoiceNumber}`, body: `${what} ${due.label ? "of" : "for"} ${child}'s ${inv.termLabel} fees is due on ${dateLong(due.dueDate)}.` };
    } else if (daysOverdue >= 1 && (daysOverdue - 1) % 7 === 0) {
      reminder = { key: `fee-overdue:${inv._id}${tag}:${daysOverdue}`, title: `Fees overdue: ${inv.invoiceNumber}`, body: `${what} ${due.label ? "of" : "for"} ${child}'s ${inv.termLabel} fees was due on ${dateLong(due.dueDate)}. Please arrange payment or contact the bursar.` };
    }
    if (!reminder) continue;

    const res = await notifySafe({
      users: await guardianUserIds([inv.student._id]), category: "fees", link: "/dashboard/fees",
      title: reminder.title, body: reminder.body, dedupeKey: reminder.key,
    });
    sent += res.notified;
  }
  return { reminders: sent };
}

/** Everything that should happen on a schedule. */
export async function runDailyJobs(opts) {
  return { fees: await runFeeReminders(opts), library: await runLibraryReminders(opts), transport: await runTransportReminders(opts), clinic: await runClinicReminders(opts), inventory: await runInventoryReminders(opts), boarding: await runBoardingReminders(opts) };
}
