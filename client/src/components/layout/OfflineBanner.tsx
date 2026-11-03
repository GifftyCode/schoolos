import { WifiOff } from "lucide-react";
import { useOnline } from "@/lib/useOnline";

/** A calm notice when the connection drops, gone again the moment it returns. Announced to screen readers. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-sm text-warning">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>You&apos;re offline. What you see may be out of date, and changes can&apos;t be saved until you&apos;re back online.</span>
    </div>
  );
}
