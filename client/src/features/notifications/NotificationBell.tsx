import { useT } from "@/lib/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/DropdownMenu";
import { useMarkAllRead, useNotifications, useUnreadCount } from "./hooks";
import { NotificationRow } from "./NotificationRow";

export function NotificationBell() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { data: unread = 0 } = useUnreadCount();
  const { data, isLoading, isError } = useNotifications({ limit: 6, enabled: open });
  const markAll = useMarkAllRead();
  const label = unread > 0 ? `Notifications, ${unread} unread` : "Notifications";

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="relative">
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unread > 0 && (
            <span
              aria-hidden="true"
              data-count={unread > 9 ? "9+" : String(unread)}
              className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[0.625rem] font-semibold leading-none text-primary-fg after:content-[attr(data-count)]"
            />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-fg">Notifications</h2>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending}
              className="inline-flex items-center gap-1 text-xs font-medium text-accent-strong hover:underline disabled:opacity-60"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> {t("Mark all read")}
            </button>
          )}
        </div>
        <div className="max-h-[26rem] overflow-y-auto p-1.5">
          {isLoading ? (
            <div className="space-y-2 p-2"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
          ) : isError ? (
            <p className="px-4 py-8 text-center text-sm text-fg-muted">{t("Couldn't load notifications. Try again shortly.")}</p>
          ) : data && data.items.length > 0 ? (
            data.items.map((n) => <NotificationRow key={n._id} item={n} compact onOpen={() => setOpen(false)} />)
          ) : (
            <div className="px-4 py-8 text-center">
              <Bell className="mx-auto mb-2 h-6 w-6 text-fg-subtle" aria-hidden="true" />
              <p className="text-sm font-medium text-fg">{t("You're all caught up")}</p>
              <p className="mt-1 text-xs text-fg-muted">{t("Alerts about attendance, results and fees will appear here.")}</p>
            </div>
          )}
        </div>
        <div className="border-t border-line p-1.5">
          <Link
            to="/dashboard/notifications"
            onClick={() => setOpen(false)}
            className="block rounded-control px-3 py-2 text-center text-sm font-medium text-accent-strong hover:bg-sunken"
          >
            {t("See all and manage preferences")}
          </Link>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
