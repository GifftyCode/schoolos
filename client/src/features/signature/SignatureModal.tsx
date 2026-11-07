import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { signatureApi } from "@/api/signatureApi";
import { SignaturePad, type PadHandle } from "./SignaturePad";

export const useMySignature = (enabled = true) => useQuery({ queryKey: ["signature", "mine"], queryFn: signatureApi.mine, enabled, staleTime: 60_000 });

const readAsDataUrl = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("Couldn't read that file")); r.readAsDataURL(f); });

/** Keep a signature on file: draw it, or upload a PNG. It is what gets stamped on report cards you sign. */
export function SignatureModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const pad = useRef<PadHandle>(null);
  const mine = useMySignature(open);
  const [current, setCurrent] = useState<string | null>(null);
  const [inked, setInked] = useState(false);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !mine.data?.has) { setCurrent(null); return; }
    let url: string | null = null;
    void signatureApi.image().then((u) => { url = u; setCurrent(u); }).catch(() => setCurrent(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [open, mine.data?.has, mine.data?.updatedAt]);
  useEffect(() => { if (open) { setError(""); setUploaded(null); setInked(false); } }, [open]);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ["signature"] }); };
  const save = async () => {
    const image = uploaded ?? pad.current?.toDataUrl();
    if (!image) { setError(t("Draw your signature or upload an image first.")); return; }
    setBusy(true); setError("");
    try { await signatureApi.save(image); toast.success(t("Signature saved")); refresh(); onSaved?.(); onClose(); } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(t("Remove your signature? Cards you've signed keep their signature on file but you can't sign new ones until you add it again."))) return;
    try { await signatureApi.remove(); toast.success(t("Signature removed")); refresh(); } catch (err) { setError(getErrorMessage(err)); }
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    if (f.type !== "image/png") { setError(t("Please choose a PNG image.")); return; }
    setError(""); setUploaded(await readAsDataUrl(f));
  };

  return (
    <Modal open={open} onClose={onClose} title="My signature" description="Used on the report cards you sign. Only you can see or change it."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void save()} loading={busy} disabled={!uploaded && !inked}>Save signature</Button></>}>
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        {mine.isLoading && <Skeleton className="h-16" />}
        {current && (
          <div className="flex items-center justify-between gap-3 rounded-control border border-line p-3">
            <div><p className="text-xs uppercase tracking-wider text-fg-subtle">{t("Your signature on file")}</p><img src={current} alt={t("Your saved signature")} className="mt-1 h-14 max-w-full bg-white" /></div>
            <Button size="sm" variant="ghost" onClick={() => void remove()}>Remove</Button>
          </div>
        )}
        <div>
          <p className="mb-2 text-sm font-medium text-fg">{t(current ? "Replace it" : "Draw your signature")}</p>
          <SignaturePad ref={pad} onChange={(v) => { setInked(v); if (v) setUploaded(null); }} />
        </div>
        <div>
          <label htmlFor="sig-file" className="mb-1.5 block text-sm font-medium text-fg">{t("Or upload an image of your signature (PNG)")}</label>
          <input id="sig-file" type="file" accept="image/png" onChange={(e) => void onFile(e.target.files?.[0])} className="block w-full text-sm text-fg-muted file:mr-3 file:rounded-control file:border-0 file:bg-sunken file:px-3.5 file:py-2 file:text-sm file:font-medium file:text-fg hover:file:bg-line" />
          {uploaded && <img src={uploaded} alt={t("Preview of the uploaded signature")} className="mt-2 h-14 max-w-full bg-white" />}
        </div>
      </div>
    </Modal>
  );
}
