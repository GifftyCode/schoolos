import { useTNode } from "@/lib/i18n";
import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/cn";

type AlertType = "error" | "success" | "warning" | "info";

const config: Record<AlertType, { cls: string; Icon: typeof Info }> = {
  error: { cls: "border-danger/30 bg-danger-soft text-danger", Icon: AlertCircle },
  success: { cls: "border-success/30 bg-success-soft text-success", Icon: CheckCircle2 },
  warning: { cls: "border-warning/30 bg-warning-soft text-warning", Icon: AlertTriangle },
  info: { cls: "border-info/30 bg-info-soft text-info", Icon: Info },
};

interface AlertProps {
  type?: AlertType;
  title?: string;
  children?: ReactNode;
  className?: string;
}

/** Renders nothing when there is no message, so callers can pass state directly. */
export function Alert({ type = "error", title, children, className }: AlertProps) {
  const tn = useTNode();
  if (!children && !title) return null;
  const { cls, Icon } = config[type];
  return (
    <div
      role={type === "error" ? "alert" : "status"}
      className={cn("flex items-start gap-2.5 rounded-control border px-3.5 py-3 text-sm", cls, className)}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{tn(title)}</p>}
        {children && <div className={title ? "mt-0.5 opacity-90" : undefined}>{tn(children)}</div>}
      </div>
    </div>
  );
}
