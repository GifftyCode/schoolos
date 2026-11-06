import { useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { SelectField } from "@/components/ui/SelectField";
import { Skeleton } from "@/components/ui/Skeleton";
import { Textarea } from "@/components/ui/Textarea";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { PUBLIC_SITE_URL, websiteApi } from "@/api/websiteApi";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Post, PostKind } from "@/types/website";
import { useImages, useNews, useWebsiteMutation } from "./hooks";

const KINDS: Record<PostKind, string> = { news: "News", event: "Event", achievement: "Achievement" };
const dateInput = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

function PostModal({ post, onClose }: { post: Post | null; onClose: () => void }) {
  const [f, setF] = useState({ title: post?.title ?? "", kind: post?.kind ?? ("news" as PostKind), summary: post?.summary ?? "", body: post?.body ?? "", eventDate: dateInput(post?.eventDate ?? null), cover: post?.cover ?? "" });
  const photos = useImages().data?.images ?? [];
  const [error, setError] = useState<string>();
  const save = useWebsiteMutation((a: { publish?: boolean }) => websiteApi.savePost(post?.id ?? null, { ...f, cover: undefined, coverId: f.cover || null, eventDate: f.kind === "event" && f.eventDate ? new Date(`${f.eventDate}T09:00:00+01:00`).toISOString() : null, ...(a.publish === undefined ? {} : { publish: a.publish }) }));
  const published = post?.status === "published";
  const run = (publish?: boolean, msg = "Saved") => { setError(undefined); save.mutate({ publish }, { onSuccess: () => { toast.success(msg); onClose(); }, onError: (e) => setError(getErrorMessage(e)) }); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open onClose={onClose} title={post ? "Edit post" : "New post"} maxWidth="max-w-2xl"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        {published ? <><Button variant="secondary" onClick={() => run(false, "Moved back to drafts")} loading={save.isPending}>Unpublish</Button><Button onClick={() => run(undefined, "Saved")} loading={save.isPending}>Save changes</Button></>
          : <><Button variant="secondary" onClick={() => run(false, "Saved as a draft")} loading={save.isPending}>Save draft</Button><Button onClick={() => run(true, "Published")} loading={save.isPending}>Publish</Button></>}
      </>}>
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        <TextField label="Title" value={f.title} onChange={set("title")} maxLength={140} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Type" value={f.kind} onChange={set("kind")}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField>
          {f.kind === "event" && <TextField label="Event date" type="date" value={f.eventDate} onChange={set("eventDate")} />}
        </div>
        {photos.length > 0 && (
          <SelectField label="Picture (optional)" hint="Shown on the post, its card and in link previews. Add photos in the Photos tab." value={f.cover} onChange={set("cover")}>
            <option value="">No picture</option>
            {photos.map((p) => <option key={p.id} value={p.id}>{p.alt}</option>)}
          </SelectField>
        )}
        <Textarea label="Summary" hint="One or two sentences. Shown in lists and in Google." rows={2} value={f.summary} onChange={set("summary")} maxLength={240} required />
        <Textarea label="Full story" hint="Blank line between paragraphs. **bold**, *italic*, and lines starting with - make a list." rows={9} value={f.body} onChange={set("body")} maxLength={12000} required />
      </div>
    </Modal>
  );
}

export function NewsTab() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Post | "new" | null>(null);
  const q = useNews(status, page);
  const del = useWebsiteMutation((id: string) => websiteApi.deletePost(id));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SelectField label="Show" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-48"><option value="">Everything</option><option value="published">Published</option><option value="draft">Drafts</option></SelectField>
        <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" aria-hidden="true" /> New post</Button>
      </div>
      {q.isLoading ? <Skeleton className="h-40 w-full" /> : q.isError ? <Alert type="error">{getErrorMessage(q.error)}</Alert> : (q.data?.items.length ?? 0) === 0 ? (
        <EmptyState title="No posts yet" description="Share news, events and achievements with families and visitors." action={<Button onClick={() => setEditing("new")}>Write the first post</Button>} />
      ) : (
        <ul aria-label="Posts" className="divide-y divide-line rounded-card border border-line bg-surface shadow-soft">
          {q.data!.items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-medium text-fg">{p.title}</p>
                <p className="text-sm text-fg-muted">{KINDS[p.kind]} · {p.publishedAt ? `Published ${formatDay(p.publishedAt)}` : `Edited ${formatDay(p.updatedAt)}`}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={p.status === "published" ? "success" : "neutral"}>{p.status === "published" ? "Published" : "Draft"}</Badge>
                {p.status === "published" && <a href={`${PUBLIC_SITE_URL}/news/${p.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View ${p.title} on the website`} className="rounded-control p-2 text-fg-muted hover:bg-sunken hover:text-fg"><ExternalLink className="h-4 w-4" aria-hidden="true" /></a>}
                <Button size="sm" variant="secondary" onClick={() => setEditing(p)} aria-label={`Edit ${p.title}`}>Edit</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${p.title}`} onClick={() => { if (window.confirm(`Delete "${p.title}"? This can't be undone.`)) del.mutate(p.id, { onSuccess: () => toast.success("Deleted"), onError: (e) => toast.error(getErrorMessage(e)) }); }}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {q.data && <Pagination page={q.data.pagination.page} totalPages={q.data.pagination.totalPages} total={q.data.pagination.total} onPageChange={setPage} />}
      {editing && <PostModal post={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
