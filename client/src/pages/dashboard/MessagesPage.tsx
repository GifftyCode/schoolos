import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MessageSquare, PenSquare } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/context/AuthContext";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { ConversationList } from "@/features/messages/ConversationList";
import { NewMessageModal } from "@/features/messages/NewMessageModal";
import { ThreadView } from "@/features/messages/ThreadView";
import { useConversations } from "@/features/messages/hooks";

export default function MessagesPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const active = params.get("c");
  const [composing, setComposing] = useState(false);
  const { data, isLoading, isError, error } = useConversations();
  const items = data?.conversations ?? [];

  const open = (id: string | null) => setParams(id ? { c: id } : {}, { replace: false });
  const intro = user?.role === "parent" ? "Private messages with your children's teachers." : "Private messages with parents and guardians.";

  return (
    <>
      <PageHeader
        title="Messages"
        description={intro}
        actions={<Button onClick={() => setComposing(true)}><PenSquare className="h-4 w-4" aria-hidden="true" /> New message</Button>}
      />

      {isError ? (
        <Alert type="error">{getErrorMessage(error)}</Alert>
      ) : (
        <Card className="grid h-[calc(100dvh-16rem)] min-h-[28rem] overflow-hidden p-0 lg:grid-cols-[22rem_1fr]">
          <div className={`min-h-0 overflow-y-auto border-line lg:border-r ${active ? "hidden lg:block" : ""}`}>
            {isLoading ? (
              <div className="space-y-3 p-4"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
            ) : items.length === 0 ? (
              <EmptyState headingLevel={2} icon={MessageSquare} title="No conversations yet" description="Start one with a teacher or parent. Replies arrive here and in your notifications." />
            ) : (
              <ConversationList items={items} activeId={active} onSelect={open} />
            )}
          </div>
          <div className={`min-h-0 ${active ? "" : "hidden lg:block"}`}>
            {active ? (
              <ThreadView id={active} onBack={() => open(null)} />
            ) : (
              <EmptyState headingLevel={2} icon={MessageSquare} title="Select a conversation" description="Choose one from the list, or start a new message." className="h-full justify-center" />
            )}
          </div>
        </Card>
      )}

      <NewMessageModal open={composing} onClose={() => setComposing(false)} onStarted={(id) => open(id)} />
    </>
  );
}
