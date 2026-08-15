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
