import { useMemo, useState } from "react";
import { Megaphone, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { toast } from "@/components/ui/toast";
import { useAuth } from "@/context/AuthContext";
import { announcementApi } from "@/api/announcementApi";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLES } from "@/utils/roles";
import type { Announcement, AnnouncementStatus } from "@/types/announcements";
import { useClasses } from "@/features/timetable/hooks";
import { AnnouncementCard } from "@/features/announcements/AnnouncementCard";
import { ComposeModal } from "@/features/announcements/ComposeModal";
import { useAnnouncementMutation, useAnnouncements } from "@/features/announcements/hooks";

const MANAGERS: string[] = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL];
const TABS = [
  { value: "all", label: "All" },
  { value: "published", label: "Sent" },
  { value: "draft", label: "Drafts" },
  { value: "archived", label: "Withdrawn" },
];

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const canManage = user ? MANAGERS.includes(user.role) : false;
  const [tab, setTab] = useState("all");
  const [limit, setLimit] = useState(20);
  const [compose, setCompose] = useState<{ item: Announcement | null } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const status = tab === "all" ? undefined : (tab as AnnouncementStatus);
  const { data, isLoading, isError, error } = useAnnouncements(status, limit);
  const classes = useClasses();
  const classNames = useMemo(() => Object.fromEntries((classes.data ?? []).map((c) => [c._id, c.name])), [classes.data]);

  const act = useAnnouncementMutation(async ({ id, kind }: { id: string; kind: "send" | "archive" | "delete" }) => {
    if (kind === "send") return announcementApi.publish(id);
    if (kind === "archive") return announcementApi.archive(id);
    return announcementApi.remove(id);
  });
  const run = async (item: Announcement, kind: "send" | "archive" | "delete") => {
    const ask = {
      send: `Send "${item.title}" now? People will be notified straight away and it can't be unsent.`,
      archive: `Withdraw "${item.title}"? It disappears from everyone's feed. Notifications already sent stay.`,
      delete: `Delete the draft "${item.title}"?`,
    }[kind];
    if (!window.confirm(ask)) return;
    setBusyId(item._id);
    try {
      await act.mutateAsync({ id: item._id, kind });
      toast.success({ send: "Announcement sent", archive: "Announcement withdrawn", delete: "Draft deleted" }[kind]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Announcements"
        description={canManage ? "Tell parents, students and staff what they need to know." : "News and notices from the school."}
        actions={canManage ? <Button onClick={() => setCompose({ item: null })}><Plus className="h-4 w-4" aria-hidden="true" /> New announcement</Button> : undefined}
      />

      {canManage && <Tabs tabs={TABS} active={tab} onChange={(v) => { setTab(v); setLimit(20); }} className="mb-6" />}

      {isLoading ? (
        <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
      ) : isError ? (
        <Alert type="error">{getErrorMessage(error)}</Alert>
      ) : data && data.items.length > 0 ? (
        <div className="space-y-4">
          {data.items.map((a) => (
            <AnnouncementCard
              key={a._id}
              item={a}
              classNames={classNames}
              manage={canManage ? {
                busy: busyId === a._id,
                onEdit: () => setCompose({ item: a }),
                onSend: () => void run(a, "send"),
                onArchive: () => void run(a, "archive"),
                onDelete: () => void run(a, "delete"),
              } : undefined}
            />
          ))}
          {data.hasMore && <div className="text-center"><Button variant="ghost" onClick={() => setLimit((l) => l + 20)}>Show older</Button></div>}
        </div>
      ) : (
        <EmptyState
          icon={Megaphone}
          title={canManage && tab !== "all" ? "Nothing here" : "No announcements yet"}
          description={canManage ? "Write one to reach parents, students and staff by app, email and text." : "When the school has news for you, it will appear here."}
          action={canManage ? <Button onClick={() => setCompose({ item: null })}><Plus className="h-4 w-4" aria-hidden="true" /> New announcement</Button> : undefined}
        />
      )}

      {canManage && <ComposeModal open={compose !== null} onClose={() => setCompose(null)} announcement={compose?.item ?? null} />}
    </>
  );
}
