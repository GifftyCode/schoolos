import { useT } from "@/lib/i18n";
import { MapPin, Pencil, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDate } from "@/lib/format";
import { ROLE_LABELS, type Role } from "@/utils/roles";
import type { CalendarEvent } from "@/types/calendar";
import { useClasses } from "@/features/timetable/hooks";
import { TYPE_META } from "./meta";
import { rangeLabel, timeLabel } from "./dates";

interface Props {
  event: CalendarEvent | null;
  onClose: () => void;
  /** Leadership can edit; others only read. */
  onEdit?: (e: CalendarEvent) => void;
}

export function EventDetail({ event, onClose, onEdit }: Props) {
  const classes = useClasses();
  const t = useT();
  if (!event) return null;
  const meta = TYPE_META[event.type];
  const roles = event.audienceRoles.map((r) => t(ROLE_LABELS[r as Role] ?? r));
  const classNames = event.classes.map((id) => classes.data?.find((c) => c._id === id)?.name ?? t("A class"));
  const audience = roles.length || classNames.length ? [...roles, ...classNames].join(" · ") : t("Everyone");

  return (
    <Modal
      open
      onClose={onClose}
      title={event.title}
      footer={
        <>
          {onEdit && !event.derived && !event.managedBy && (
            <Button variant="secondary" onClick={() => onEdit(event)}><Pencil className="h-4 w-4" aria-hidden="true" /> {t("Edit")}</Button>
          )}
          <Button onClick={onClose}>{t("Close")}</Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={meta.chip}><meta.Icon className="h-3 w-3" aria-hidden="true" /> {t(meta.label)}</Badge>
          {event.derived && <span className="text-xs text-fg-subtle">{t("From the academic calendar in Settings")}</span>}
          {event.managedBy && <span className="text-xs text-fg-subtle">{t("Managed from the exam timetable")}</span>}
        </div>
        <p className="text-fg">
          <span className="font-medium">{rangeLabel(event, (d) => formatDate(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</span>
          <span className="text-fg-muted"> · {timeLabel(event)}</span>
        </p>
        {event.location && <p className="flex items-center gap-2 text-fg-muted"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /> {event.location}</p>}
        {event.description && <p className="whitespace-pre-line text-fg-muted">{event.description}</p>}
        {onEdit && !event.derived && !event.managedBy && (
          <p className="flex items-center gap-2 border-t border-line pt-3 text-xs text-fg-subtle"><Users className="h-4 w-4 shrink-0" aria-hidden="true" /> {t("Visible to")}: {audience}</p>
        )}
      </div>
    </Modal>
  );
}
