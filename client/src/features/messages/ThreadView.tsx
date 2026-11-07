import { useT } from "@/lib/i18n";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Send } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ROLE_LABELS, type Role } from "@/utils/roles";
import { useMarkThreadRead, useSend, useThread } from "./hooks";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");

export function ThreadView({ id, onBack }: { id: string; onBack: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const { data, isLoading, isError, error } = useThread(id);
  const send = useSend();
  const markRead = useMarkThreadRead();
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;

  useEffect(() => { setDraft(""); send.reset(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [count, id]);
  // Opening a thread (or a message arriving while it's open) reads it.
  const unread = data?.conversation.unread ?? 0;
  useEffect(() => {
    if (unread > 0 && data?.conversation._id === id && !markRead.isPending) markRead.mutate(id);
  }, [unread, id, data?.conversation._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    const body = draft.trim();
    if (!body) return;
    try {
      await send.mutateAsync({ id, body });
      setDraft("");
    } catch { /* shown inline; the draft is kept */ }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
  };

  if (isLoading) return <div className="space-y-3 p-6"><Skeleton className="h-12" /><Skeleton className="h-12 w-2/3" /><Skeleton className="h-12" /></div>;
  if (isError || !data) return <div className="p-6"><Alert type="error">{getErrorMessage(error)}</Alert></div>;

  const { conversation: c, messages } = data;
  let lastDay = "";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onBack} aria-label={t("Back to conversations")}><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Button>
        <div className="min-w-0">
          <h2 className="truncate font-display text-base font-medium text-fg">{c.with.name}</h2>
          <p className="truncate text-xs text-fg-subtle">{t(ROLE_LABELS[c.with.role as Role] ?? c.with.role)} · {t("about {name}", { name: c.student.name })}{c.student.className ? ` (${c.student.className})` : ""}</p>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-4" role="log" aria-live="polite" aria-label={t("Messages with {name}", { name: c.with.name })}>
        {data.hasMore && <p className="pb-2 text-center text-xs text-fg-subtle">{t("Showing the most recent messages")}</p>}
        {messages.map((m) => {
          const mine = m.sender === user?._id;
          const day = dayKey(m.createdAt);
          const header = day !== lastDay ? formatDate(m.createdAt, { weekday: "long", day: "numeric", month: "long" }) : null;
          lastDay = day;
          return (
            <div key={m._id}>
              {header && <p className="my-3 text-center text-xs font-medium text-fg-subtle">{header}</p>}
              <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm sm:max-w-[70%]", mine ? "rounded-br-md bg-primary text-primary-fg" : "rounded-bl-md bg-sunken text-fg")}>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className={cn("mt-1 text-right text-[0.6875rem]", mine ? "text-primary-fg/70" : "text-fg-subtle")}>
                    <span className="sr-only">{mine ? `${t("You")}, ` : `${c.with.name}, `}</span>{time(m.createdAt)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="border-t border-line p-3">
        {send.isError && <Alert type="error" className="mb-2">{getErrorMessage(send.error)}</Alert>}
        <div className="flex items-end gap-2">
          <Textarea aria-label={t("Message")} rows={2} maxLength={2000} placeholder={t("Write a message…")} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} className="flex-1" />
          <Button type="submit" loading={send.isPending} disabled={!draft.trim()} aria-label={t("Send message")}><Send className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
        <p className="mt-1.5 text-xs text-fg-subtle">{t("Enter to send · Shift+Enter for a new line")}</p>
      </form>
    </div>
  );
}
