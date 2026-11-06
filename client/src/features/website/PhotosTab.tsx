import { useEffect, useRef, useState } from "react";
import { Home, ImagePlus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { PUBLIC_SITE_URL, websiteApi } from "@/api/websiteApi";
import { preparePhoto, type PreparedPhoto } from "@/lib/imageProcessing";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { Photo } from "@/types/website";
import { useImages, useWebsiteMutation } from "./hooks";

export const thumbUrl = (id: string) => `${PUBLIC_SITE_URL}/media/${id}/thumb`;

function AddPhoto({ file, onClose }: { file: File; onClose: () => void }) {
  const [prepared, setPrepared] = useState<PreparedPhoto | null>(null);
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const [gallery, setGallery] = useState(true);
  const [error, setError] = useState<string>();
  const add = useWebsiteMutation((p: PreparedPhoto) => websiteApi.uploadImage({ full: p.full, thumb: p.thumb, alt: alt.trim(), caption: caption.trim(), gallery }));

  useEffect(() => {
    let live = true;
    preparePhoto(file).then((p) => { if (live) setPrepared(p); }, (e: unknown) => { if (live) setError(e instanceof Error ? e.message : getErrorMessage(e)); });
    return () => { live = false; };
  }, [file]);
  useEffect(() => () => { if (prepared) URL.revokeObjectURL(prepared.previewUrl); }, [prepared]);

  const kb = (b: Blob) => Math.max(1, Math.round(b.size / 1024));
  const submit = () => {
    if (!prepared) return;
    if (alt.trim().length < 3) { setError("Describe the photo in a few words, for people who can't see it and for search engines."); return; }
    setError(undefined);
    add.mutate(prepared, { onSuccess: () => { toast.success("Photo added"); onClose(); }, onError: (e) => setError(getErrorMessage(e)) });
  };

  return (
    <Modal open onClose={onClose} title="Add a photo" description="Photos on the website are public: only upload ones you'd be happy to see in print."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={add.isPending} disabled={!prepared}>Add photo</Button></>}>
      <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {error && <Alert type="error">{error}</Alert>}
        {!prepared && !error && <Skeleton className="h-48 w-full" />}
        {prepared && (
          <>
            <img src={prepared.previewUrl} alt="Preview of your photo" className="max-h-56 w-full rounded-card border border-line object-cover" />
            <p className="text-xs text-fg-subtle">Prepared for the web: {prepared.width} pixels wide, {kb(prepared.full)} KB (preview {kb(prepared.thumb)} KB).</p>
          </>
        )}
        <TextField label="What does the photo show?" hint="Read aloud to people using screen readers, and used by search engines. For example: Year 7 pupils in the science lab." value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={160} required />
        <TextField label="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
        <Checkbox label="Show in the gallery" checked={gallery} onCheckedChange={(c) => setGallery(c === true)} />
      </form>
    </Modal>
  );
}

function EditPhoto({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const [alt, setAlt] = useState(photo.alt);
  const [caption, setCaption] = useState(photo.caption);
  const [gallery, setGallery] = useState(photo.gallery);
  const [error, setError] = useState<string>();
  const save = useWebsiteMutation(() => websiteApi.updateImage(photo.id, { alt: alt.trim(), caption: caption.trim(), gallery }));
  return (
    <Modal open onClose={onClose} title="Edit photo" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => { toast.success("Saved"); onClose(); }, onError: (e) => setError(getErrorMessage(e)) })}>Save</Button></>}>
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        <img src={thumbUrl(photo.id)} alt={photo.alt} className="max-h-48 w-full rounded-card border border-line object-cover" />
        <TextField label="What does the photo show?" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={160} required />
        <TextField label="Caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
        <Checkbox label="Show in the gallery" checked={gallery} onCheckedChange={(c) => setGallery(c === true)} />
      </div>
    </Modal>
  );
}

export function PhotosTab() {
  const q = useImages();
  const input = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<File | null>(null);
  const [editing, setEditing] = useState<Photo | null>(null);
  const hero = useWebsiteMutation((id: string | null) => websiteApi.setHero(id));
  const del = useWebsiteMutation((id: string) => websiteApi.deleteImage(id));

  if (q.isLoading) return <Skeleton className="h-48 w-full" />;
  if (q.isError || !q.data) return <Alert type="error">{getErrorMessage(q.error)}</Alert>;
  const { images, limit } = q.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-muted">{images.length} of {limit} photos. Choose one for the front page, and mark others for the gallery.</p>
        <Button onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" aria-hidden="true" /> Add a photo</Button>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a photo to add" onChange={(e) => { const f = e.target.files?.[0]; if (f) setAdding(f); e.target.value = ""; }} />
      </div>

      {images.length === 0 ? (
        <EmptyState icon={ImagePlus} title="No photos yet" description="Add a photo of the school for the front page, and others for the gallery. They're prepared for fast loading automatically." action={<Button onClick={() => input.current?.click()}>Add the first photo</Button>} />
      ) : (
        <ul aria-label="Photos" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((p) => (
            <li key={p.id} className="overflow-hidden rounded-card border border-line bg-surface shadow-soft">
              <img src={thumbUrl(p.id)} alt={p.alt} loading="lazy" width={p.width} height={p.height} className="aspect-[4/3] w-full object-cover" />
              <div className="space-y-3 p-4">
                <div>
                  <p className="line-clamp-2 text-sm font-medium text-fg">{p.alt}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {p.isHero && <Badge tone="success">Front page</Badge>}
                    {p.gallery && <Badge tone="info">Gallery</Badge>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant={p.isHero ? "secondary" : "primary"} aria-label={p.isHero ? `Remove ${p.alt} from the front page` : `Use ${p.alt} on the front page`}
                    onClick={() => hero.mutate(p.isHero ? null : p.id, { onSuccess: () => toast.success(p.isHero ? "Removed from the front page" : "Now on the front page"), onError: (e) => toast.error(getErrorMessage(e)) })}>
                    <Home className="h-4 w-4" aria-hidden="true" /> {p.isHero ? "Remove from front page" : "Use on front page"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(p)} aria-label={`Edit ${p.alt}`}>Edit</Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${p.alt}`} onClick={() => { if (window.confirm("Delete this photo? It disappears from the website, including any news post that uses it.")) del.mutate(p.id, { onSuccess: () => toast.success("Photo deleted"), onError: (e) => toast.error(getErrorMessage(e)) }); }}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {adding && <AddPhoto file={adding} onClose={() => setAdding(null)} />}
      {editing && <EditPhoto photo={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
