import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/cn";
import type { NotificationItem } from "@/types/notifications";
import { CATEGORY_ICON, timeAgo } from "./meta";
import { useMarkRead } from "./hooks";

export function NotificationRow({ item, onOpen, compact }: { item: NotificationItem; onOpen?: () => void; compact?: boolean }) {
  const navigate = useNavigate();
  const markRead = useMarkRead();
  const Icon = CATEGORY_ICON[item.category] ?? CATEGORY_ICON.announcements;

  const open = () => {
    if (!item.read) markRead.mutate(item._id);
    onOpen?.();
    // Links are server-generated in-app paths; ignore anything that isn't one.
    if (item.link.startsWith("/")) navigate(item.link);
  };

  return (
    <button
      type="button"
      onClick={open}
      className={cn(
        "flex w-full items-start gap-3 rounded-control px-3 py-3 text-left transition-colors hover:bg-sunken focus-visible:bg-sunken",
        !item.read && "bg-accent-soft/40"
      )}
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-2">
          <span className={cn("min-w-0 flex-1 text-sm text-fg", !item.read && "font-semibold")}>{item.title}</span>
          {!item.read && (
            <>
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span className="sr-only">Unread</span>
            </>
          )}
        </span>
        {item.body && <span className={cn("mt-0.5 block text-xs text-fg-muted", compact && "line-clamp-2")}>{item.body}</span>}
        <span className="mt-1 block text-xs text-fg-subtle">{timeAgo(item.createdAt)}</span>
      </span>
    </button>
  );
}
