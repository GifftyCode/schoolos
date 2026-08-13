import { Loader2 } from "lucide-react";

const variants = {
  primary: "bg-navy-900 text-ivory-50 hover:bg-navy-700",
  outline: "border border-navy-900 text-navy-900 hover:bg-navy-50",
  ghost: "text-navy-900 hover:bg-navy-50",
};

export function Button({
  children,
  variant = "primary",
  loading = false,
  className = "",
  disabled,
  ...props
}) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5
        text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60
        ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}
