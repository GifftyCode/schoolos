import { useT } from "@/lib/i18n";
import { Archive, CalendarClock, Pencil, Send, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ROLE_LABELS, type Role } from "@/utils/roles";
import { formatDate, formatDateTime } from "@/lib/format";
import type { Announcement } from "@/types/announcements";
import { getRegion, displayLocale } from "@/lib/region";

const n = (x: number) => x.toLocaleString(displayLocale());

interface Props {
  item: Announcement;
  /** Leaders get delivery figures and actions. */
  manage?: { onEdit: () => void; onSend: () => void; onArchive: () => void; onDelete: () => void; busy: boolean };
  classNames: Record<string, string>;
}

export function AnnouncementCard({ item, manage, classNames }: Props) {
  const t = useT();
  const audience = [
    ...item.audienceRoles.map((r) => t("{role}s", { role: t(ROLE_LABELS[r as Role] ?? r) })),
    ...item.classes.map((c) => classNames[c] ?? t("a class")),
  ];
  const when = item.status === "draft" ? t("Written {date}", { date: formatDateTime(item.createdAt) }) : formatDateTime(item.publishedAt ?? item.createdAt);
  const d = item.delivery;

  return (
    <Card role="article" aria-labelledby={`a-${item._id}`} className={item.priority === "urgent" && item.status === "published" ? "border-danger/40" : undefined}>
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          {item.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}
          {item.status === "draft" && <Badge tone="warning">Draft</Badge>}
          {item.status === "archived" && <Badge tone="neutral">Withdrawn</Badge>}
          <span className="text-xs text-fg-subtle">{when}</span>
        </div>
        <h2 id={`a-${item._id}`} className="mt-2 font-display text-lg font-medium text-fg">{item.title}</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-fg-muted">{item.body}</p>

        {item.expiresAt && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-fg-subtle">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> {t("Shown until {date}", { date: formatDate(item.expiresAt, { day: "numeric", month: "short", year: "numeric" }) })}
          </p>
        )}

        {manage && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-xs text-fg-subtle">
              <span className="font-medium text-fg-muted">{t("For")}:</span> {audience.length ? audience.join(", ") : t("Everyone")}
              {d && item.status !== "draft" && (
                <>
                  {" · "}Reached {n(d.audience)} · {n(item.readCount ?? 0)} read · {n(d.emails)} emailed{d.sms > 0 ? ` · ${n(d.sms)} texted` : ""}
                </>
              )}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {item.status !== "archived" && <Button size="sm" variant="secondary" onClick={manage.onEdit}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit</Button>}
              {item.status === "draft" && <Button size="sm" onClick={manage.onSend} loading={manage.busy}><Send className="h-3.5 w-3.5" aria-hidden="true" /> Send</Button>}
              {item.status === "published" && <Button size="sm" variant="ghost" onClick={manage.onArchive} loading={manage.busy}><Archive className="h-3.5 w-3.5" aria-hidden="true" /> Withdraw</Button>}
              {item.status === "draft" && <Button size="sm" variant="ghost" className="text-danger" onClick={manage.onDelete}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</Button>}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
