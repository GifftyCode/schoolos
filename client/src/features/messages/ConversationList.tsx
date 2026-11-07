import { displayLocale } from "@/lib/region";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/Avatar";
import type { ConversationItem } from "@/types/messages";

const when = (iso: string, now = Date.now()) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date(now).toDateString();
  if (sameDay) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (now - d.getTime() < 7 * 86_400_000) return d.toLocaleDateString(displayLocale(), { weekday: "short" });
  return d.toLocaleDateString(displayLocale(), { day: "numeric", month: "short" });
};

export function ConversationList({ items, activeId, onSelect }: { items: ConversationItem[]; activeId: string | null; onSelect: (id: string) => void }) {
  const t = useT();
  return (
    <ul className="divide-y divide-line" aria-label={t("Conversations")}>
      {items.map((c) => (
        <li key={c._id}>
          <button
            type="button"
            onClick={() => onSelect(c._id)}
            aria-current={c._id === activeId ? "true" : undefined}
            className={cn("flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-sunken", c._id === activeId && "bg-accent-soft/50")}
          >
            <Avatar name={c.with.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className={cn("truncate text-sm text-fg", c.unread > 0 ? "font-semibold" : "font-medium")}>{c.with.name}</span>
                <span className="shrink-0 text-xs text-fg-subtle">{when(c.lastMessageAt)}</span>
              </span>
              <span className="block truncate text-xs text-fg-subtle">{t("About {name}", { name: c.student.name })}</span>
              <span className="mt-0.5 flex items-center gap-2">
                <span className={cn("min-w-0 flex-1 truncate text-sm", c.unread > 0 ? "text-fg" : "text-fg-muted")}>
                  {c.lastFromMe && `${t("You")}: `}{c.lastMessagePreview}
                </span>
                {c.unread > 0 && (
                  <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-fg">
                    {c.unread}<span className="sr-only"> {t("unread")}</span>
                  </span>
                )}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
