export function TextField({ label, error, className = "", ...props }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-medium text-navy-900">{label}</span>
      <input
        className={`w-full rounded-md border bg-white px-3.5 py-2.5 text-sm text-charcoal
          placeholder:text-navy-300 focus:border-navy-500 focus:outline-hidden focus:ring-1 focus:ring-navy-500
          ${error ? "border-red-400" : "border-navy-100"}`}
        {...props}
      />
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}
