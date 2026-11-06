import { WifiOff } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useOnline } from "@/lib/useOnline";
import { useT } from "@/lib/i18n";
import { ROLES } from "@/utils/roles";

/** A calm notice when the connection drops, gone again the moment it returns. Announced to screen readers. */
export function OfflineBanner() {
  const online = useOnline();
  const { user } = useAuth();
  const t = useT();
  if (online) return null;
  const takesRegisters = user?.role === ROLES.TEACHER || user?.role === ROLES.FORM_TUTOR;
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-sm text-warning">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{t(takesRegisters ? "You're offline. You can still take registers: they're saved on this device and sent when you're back online. Everything else needs a connection." : "You're offline. What you see may be out of date, and changes can't be saved until you're back online.")}</span>
    </div>
  );
}
