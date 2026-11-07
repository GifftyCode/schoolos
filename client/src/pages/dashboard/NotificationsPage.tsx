import { useT } from "@/lib/i18n";
import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { useMarkAllRead, useNotifications } from "@/features/notifications/hooks";
import { NotificationRow } from "@/features/notifications/NotificationRow";
import { PreferencesPanel } from "@/features/notifications/PreferencesPanel";

function Inbox() {
  const t = useT();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [limit, setLimit] = useState(20);
  const { data, isLoading, isError } = useNotifications({ unread: onlyUnread, limit });
  const markAll = useMarkAllRead();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-control border border-line p-0.5" role="group" aria-label={t("Filter notifications")}>
          {[{ v: false, l: "All" }, { v: true, l: "Unread" }].map((o) => (
            <button
              key={o.l}
              type="button"
              aria-pressed={onlyUnread === o.v}
              onClick={() => { setOnlyUnread(o.v); setLimit(20); }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${onlyUnread === o.v ? "bg-primary text-primary-fg" : "text-fg-muted hover:text-fg"}`}
            >
              {t(o.l)}
            </button>
          ))}
        </div>
        <Button variant="secondary" size="sm" onClick={() => markAll.mutate()} disabled={!data || data.unread === 0} loading={markAll.isPending}>
          <CheckCheck className="h-4 w-4" aria-hidden="true" /> {t("Mark all read")}
        </Button>
      </div>

      <Card className="p-1.5">
        {isLoading ? (
          <div className="space-y-2 p-3"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        ) : isError ? (
          <Alert type="error" className="m-3">{t("Couldn't load your notifications. Please refresh.")}</Alert>
        ) : data && data.items.length > 0 ? (
          <>
            <ul className="divide-y divide-line">
              {data.items.map((n) => <li key={n._id}><NotificationRow item={n} /></li>)}
            </ul>
            {data.hasMore && (
              <div className="p-3 text-center">
                <Button variant="ghost" onClick={() => setLimit((l) => l + 20)}>{t("Show older")}</Button>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            icon={Bell}
            title={onlyUnread ? "Nothing unread" : "No notifications yet"}
            description={onlyUnread ? "You've read everything." : "Alerts about attendance, results, fees and school news will appear here."}
          />
        )}
      </Card>
    </div>
  );
}

export default function NotificationsPage() {
  const [tab, setTab] = useState("inbox");
  return (
    <>
      <PageHeader title="Notifications" description="Everything the school has told you, and how you want to hear about it." />
      <Tabs
        tabs={[{ value: "inbox", label: "Inbox" }, { value: "preferences", label: "Preferences" }]}
        active={tab}
        onChange={setTab}
        className="mb-6"
      />
      {tab === "inbox" ? <Inbox /> : <PreferencesPanel />}
    </>
  );
}
