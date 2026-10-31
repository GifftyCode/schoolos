import Invoice from "../models/Invoice.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { dayKey } from "../utils/timetable.js";
import { schoolToday } from "../utils/schoolDate.js";
import { guardianUserIds } from "./recipients.js";
import { notifySafe } from "./notifications.js";

const DAY = 86_400_000;
const money = (n, currency) => new Intl.NumberFormat("en-NG", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
const dateLong = (d) => new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(d));

/**
 * Fee reminders: three days before an invoice is due, the day after it becomes overdue,
 * and weekly after that. Every reminder has a per-day dedupe key, so running this as
 * often as you like (or on two servers) sends each reminder once.
 */
export async function runFeeReminders({ now = new Date() } = {}) {
  const today = schoolToday(now);
  const settings = await SchoolSettings.getSettings();
  const open = await Invoice.find({ status: { $nin: ["cancelled", "paid"] }, dueDate: { $lte: new Date(today.getTime() + 3 * DAY + DAY) } })
    .populate({ path: "student", select: "user", populate: { path: "user", select: "firstName" } });

  let sent = 0;
  for (const inv of open) {
    const balance = Math.round((inv.totalAmount - inv.amountPaid) * 100) / 100;
    if (balance <= 0 || !inv.student) continue;
    const daysUntilDue = Math.round((dayKey(inv.dueDate) - today) / DAY);
    const daysOverdue = -daysUntilDue;
    const child = inv.student.user.firstName;

    let reminder = null;
    if (daysUntilDue === 3) {
      reminder = { key: `fee-soon:${inv._id}`, title: `Fees due in 3 days: ${inv.invoiceNumber}`, body: `${money(balance, settings.currency)} for ${child}'s ${inv.termLabel} fees is due on ${dateLong(inv.dueDate)}.` };
    } else if (daysOverdue >= 1 && (daysOverdue - 1) % 7 === 0) {
      reminder = { key: `fee-overdue:${inv._id}:${daysOverdue}`, title: `Fees overdue: ${inv.invoiceNumber}`, body: `${money(balance, settings.currency)} for ${child}'s ${inv.termLabel} fees was due on ${dateLong(inv.dueDate)}. Please arrange payment or contact the bursar.` };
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
  return { fees: await runFeeReminders(opts) };
}
