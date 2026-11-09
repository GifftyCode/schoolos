// What kinds of notification exist, what each is called in the settings screen, and
// the sensible defaults. People can override every channel per category (except where
// `locked` is true), so nobody is spammed and nothing important is missed by default.

export const CATEGORIES = {
  attendance: { label: "Attendance", description: "When your child is marked absent or misses a lesson.", defaults: { inApp: true, email: true, sms: false } },
  results: { label: "Results and report cards", description: "When new results or a report card are published.", defaults: { inApp: true, email: true, sms: false } },
  fees: { label: "Fees and payments", description: "New invoices, payments received and reminders.", defaults: { inApp: true, email: true, sms: false } },
  admissions: { label: "Admissions", description: "Updates on an application: review, interview, decision.", defaults: { inApp: true, email: true, sms: false } },
  assignments: { label: "Homework", description: "When new assignments are set.", defaults: { inApp: true, email: false, sms: false } },
  behaviour: { label: "Behaviour", description: "Merits, concerns and sanctions recorded for your child.", defaults: { inApp: true, email: false, sms: false } },
  announcements: { label: "School announcements", description: "News and notices from the school.", defaults: { inApp: true, email: true, sms: false } },
  leave: { label: "Staff leave", description: "Leave requests, approvals and decisions.", defaults: { inApp: true, email: true, sms: false } },
  payroll: { label: "Payslips", description: "When your payslip is ready.", defaults: { inApp: true, email: true, sms: false } },
  library: { label: "Library", description: "Books due, overdue, reserved books that are ready, and fines.", defaults: { inApp: true, email: false, sms: false } },
  transport: { label: "School bus", description: "When your child boards or leaves the bus, and route delays.", defaults: { inApp: true, email: false, sms: false } },
  health: { label: "Health and sick bay", description: "When your child is treated at the school clinic, sent home or needs you urgently.", defaults: { inApp: true, email: true, sms: false } },
  inventory: { label: "Stores and supplies", description: "Supply requests, low stock and warranty reminders.", defaults: { inApp: true, email: false, sms: false } },
  boarding: { label: "Boarding", description: "Exeat decisions, when your child leaves or returns, and roll-call alerts.", defaults: { inApp: true, email: true, sms: false } },
  privacy: { label: "Your data", description: "Requests to export or erase personal data, and the school's decision.", defaults: { inApp: true, email: true, sms: false } },
  meetings: { label: "Parent-teacher meetings", description: "When a meeting is booked or cancelled.", defaults: { inApp: true, email: true, sms: false } },
  visitors: { label: "Visitors and collections", description: "When your child is collected from school, or someone not on your authorised list arrives to collect them.", defaults: { inApp: true, email: true, sms: false } },
  messages: { label: "Messages", description: "When a teacher or parent sends you a message.", defaults: { inApp: true, email: true, sms: false } },
};

export const CATEGORY_IDS = Object.keys(CATEGORIES);
export const CHANNELS = ["inApp", "email", "sms", "whatsapp"];

/** Merge a person's saved overrides over the defaults. Unknown categories/channels are ignored. */
export function resolvePrefs(saved = {}) {
  const out = {};
  for (const id of CATEGORY_IDS) {
    out[id] = { whatsapp: false, ...CATEGORIES[id].defaults }; // WhatsApp is always opt-in
    for (const ch of CHANNELS) {
      if (typeof saved?.[id]?.[ch] === "boolean") out[id][ch] = saved[id][ch];
    }
  }
  return out;
}
