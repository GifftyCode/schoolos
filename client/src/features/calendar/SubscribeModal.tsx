import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { calendarApi } from "@/api/calendarApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useQueryClient } from "@tanstack/react-query";

/** Personal, secret calendar link for Google / Apple / Outlook. */
export function SubscribeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const link = useQuery({ queryKey: ["calendar", "feed-link"], queryFn: calendarApi.feedLink, enabled: open, staleTime: Infinity });
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);

  const copy = async () => {
    if (!link.data) return;
    try { await navigator.clipboard.writeText(link.data); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { toast.error("Couldn't copy. Select the link and copy it manually."); }
  };
  const rotate = async () => {
    if (!window.confirm("Generate a new link? Calendars using the old one will stop updating.")) return;
    setRotating(true);
    try { qc.setQueryData(["calendar", "feed-link"], await calendarApi.rotateFeedLink()); toast.success("New link generated"); }
    catch (err) { toast.error(getErrorMessage(err)); }
    finally { setRotating(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Subscribe in your calendar app" description="Events appear alongside your own and stay up to date automatically." footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-5 text-sm">
        {link.isError && <Alert type="error">{getErrorMessage(link.error)}</Alert>}
        {link.isLoading ? <Skeleton className="h-11" /> : link.data && (
          <div>
            <label htmlFor="feed-url" className="mb-1.5 block font-medium text-fg">Your private link</label>
            <div className="flex gap-2">
              <input id="feed-url" readOnly value={link.data} onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-control border border-line bg-sunken px-3 py-2.5 text-xs text-fg-muted" />
              <Button variant="secondary" onClick={copy} aria-label="Copy link">
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}
        <Alert type="info">Anyone with this link can see the events you can see. Don't share it. If it leaks, generate a new one.</Alert>
        <ol className="list-decimal space-y-2 pl-5 text-fg-muted">
          <li><span className="font-medium text-fg">Google Calendar:</span> Other calendars → + → From URL, then paste the link.</li>
          <li><span className="font-medium text-fg">Apple Calendar:</span> File → New Calendar Subscription, then paste the link.</li>
          <li><span className="font-medium text-fg">Outlook:</span> Add calendar → Subscribe from web, then paste the link.</li>
        </ol>
        <Button variant="ghost" size="sm" onClick={rotate} loading={rotating}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Generate a new link</Button>
      </div>
    </Modal>
  );
}
