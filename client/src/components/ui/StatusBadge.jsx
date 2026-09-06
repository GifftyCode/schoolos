const styles = {
  active: "bg-emerald-50 text-emerald-700",
  on_leave: "bg-amber-50 text-amber-700",
  inactive: "bg-navy-100 text-navy-500",
  graduated: "bg-navy-100 text-navy-700",
  withdrawn: "bg-red-50 text-red-700",
  present: "bg-emerald-50 text-emerald-700",
  late: "bg-amber-50 text-amber-700",
  absent: "bg-red-50 text-red-700",
  excused: "bg-navy-100 text-navy-600",
  submitted: "bg-emerald-50 text-emerald-700",
  graded: "bg-navy-900/10 text-navy-900",
  pending: "bg-navy-100 text-navy-500",
  missed: "bg-red-50 text-red-700",
  draft: "bg-navy-100 text-navy-500",
  under_review: "bg-amber-50 text-amber-700",
  documents_required: "bg-amber-50 text-amber-700",
  interview_scheduled: "bg-blue-50 text-blue-700",
  assessment_scheduled: "bg-blue-50 text-blue-700",
  accepted: "bg-emerald-50 text-emerald-700",
  waitlisted: "bg-amber-50 text-amber-700",
  rejected: "bg-red-50 text-red-700",
  withdrawn: "bg-navy-100 text-navy-500",
  enrolled: "bg-champagne-400/20 text-champagne-600",
  unpaid: "bg-red-50 text-red-700",
  waived: "bg-navy-100 text-navy-600",
  paid: "bg-emerald-50 text-emerald-700",
  verified: "bg-emerald-50 text-emerald-700",
  pending_verification: "bg-amber-50 text-amber-700",
  partially_paid: "bg-amber-50 text-amber-700",
  overdue: "bg-red-50 text-red-700",
  cancelled: "bg-navy-100 text-navy-500",
};

export function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
        styles[status] || "bg-navy-100 text-navy-600"
      }`}
    >
      {status?.replace("_", " ")}
    </span>
  );
}
