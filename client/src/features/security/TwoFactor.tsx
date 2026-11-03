import { useEffect, useState } from "react";
import { Copy, Download, ShieldCheck, ShieldAlert } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { twoFactorApi } from "@/api/authApi";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useSecurityMutation, useTwoFactorStatus } from "./hooks";

/** Backup codes are shown exactly once. Make that obvious, and make them easy to keep. */
function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = codes.join("\n");
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Backup codes for two-factor sign-in\nEach code works once.\n\n${text}\n`], { type: "text/plain" }));
    const a = document.createElement("a"); a.href = url; a.download = "backup-codes.txt"; a.click(); URL.revokeObjectURL(url);
    setSaved(true);
  };
  return (
    <div className="space-y-4">
      <Alert type="warning" title="Save these now">If you lose your phone, these are the only way back in. They are shown only this once, and each works a single time.</Alert>
      <ul aria-label="Backup codes" className="grid grid-cols-2 gap-2 rounded-card border border-line bg-sunken p-4 font-mono text-sm text-fg">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(text).then(() => { setSaved(true); toast.success("Copied"); })}><Copy className="h-4 w-4" aria-hidden="true" /> Copy</Button>
        <Button variant="secondary" onClick={download}><Download className="h-4 w-4" aria-hidden="true" /> Download</Button>
      </div>
      <Button onClick={onDone} disabled={!saved} className="w-full">{saved ? "I've saved them" : "Copy or download them first"}</Button>
    </div>
  );
}

function Enrol({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [codes, setCodes] = useState<string[] | null>(null);
  const enable = useSecurityMutation((c: string) => twoFactorApi.enable(c));
  // Ask for a fresh secret once, when the dialog opens.
  useEffect(() => {
    let cancelled = false;
    twoFactorApi.setup().then((d) => { if (!cancelled) setData(d); }, (e) => { if (!cancelled) setError(getErrorMessage(e)); });
    return () => { cancelled = true; };
  }, []);

  return (
    <Modal open onClose={codes ? () => undefined : onClose} title={codes ? "Two-factor sign-in is on" : "Set up two-factor sign-in"} description={codes ? undefined : "You'll need an authenticator app such as Google Authenticator, Microsoft Authenticator or Authy."}>
      {codes ? <BackupCodes codes={codes} onDone={onClose} /> : (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); setError(undefined); enable.mutate(code, { onSuccess: (r) => setCodes(r.backupCodes), onError: (err) => setError(getErrorMessage(err)) }); }}>
          {error && <Alert type="error">{error}</Alert>}
          {!data ? <Skeleton className="mx-auto h-56 w-56" /> : (
            <>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-muted"><li>Open your authenticator app and add an account.</li><li>Scan this picture, or type the key below.</li><li>Enter the 6-digit code the app shows.</li></ol>
              <img src={data.qr} alt="QR code to scan with your authenticator app" width={224} height={224} className="mx-auto rounded-card border border-line bg-white p-2" />
              <p className="text-center text-sm text-fg-muted">Can&apos;t scan? Type this key: <span className="block select-all font-mono text-fg">{data.secret}</span></p>
              <TextField label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} required />
              <Button type="submit" loading={enable.isPending} className="w-full">Turn on</Button>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}

function CodeModal({ title, description, needPassword, submitLabel, onSubmit, onClose }: { title: string; description: string; needPassword?: boolean; submitLabel: string; onSubmit: (password: string, code: string) => Promise<unknown>; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={title} description={description}>
      <form className="space-y-4" noValidate onSubmit={async (e) => { e.preventDefault(); setError(undefined); setBusy(true); try { await onSubmit(password, code); } catch (err) { setError(getErrorMessage(err)); setBusy(false); } }}>
        {error && <Alert type="error">{error}</Alert>}
        {needPassword && <TextField label="Your password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
        <TextField label="Code from your app (or a backup code)" autoComplete="one-time-code" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} required />
        <Button type="submit" loading={busy} className="w-full">{submitLabel}</Button>
      </form>
    </Modal>
  );
}

export function TwoFactor() {
  const q = useTwoFactorStatus();
  const [modal, setModal] = useState<"enrol" | "disable" | "renew" | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const disable = useSecurityMutation((a: { password: string; code: string }) => twoFactorApi.disable(a.password, a.code));
  const renew = useSecurityMutation((code: string) => twoFactorApi.renewBackupCodes(code));
  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.isError || !q.data) return <Alert type="error">{getErrorMessage(q.error)}</Alert>;
  const s = q.data;
  return (
    <Card><CardContent className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-full bg-accent-soft p-2 text-accent-strong">{s.enabled ? <ShieldCheck className="h-5 w-5" aria-hidden="true" /> : <ShieldAlert className="h-5 w-5" aria-hidden="true" />}</span>
          <div>
            <h2 className="font-display text-lg font-medium text-fg">Two-factor sign-in</h2>
            <p className="text-sm text-fg-muted">After your password, sign in with a code from your phone. Even if someone learns your password, they can&apos;t get in.</p>
          </div>
        </div>
        <Badge tone={s.enabled ? "success" : s.required ? "danger" : "neutral"}>{s.enabled ? "On" : s.required ? "Required" : "Off"}</Badge>
      </div>

      {!s.enabled && s.required && <Alert type="warning" title="Your role requires two-factor sign-in">Set it up now to continue using the portal.</Alert>}
      {s.enabled && <p className="text-sm text-fg-muted">Turned on{s.enabledAt ? ` ${formatDay(s.enabledAt)}` : ""}. {s.backupCodesLeft} backup code{s.backupCodesLeft === 1 ? "" : "s"} left.{s.backupCodesLeft <= 2 && <strong className="text-warning"> Get new ones soon.</strong>}</p>}

      <div className="flex flex-wrap gap-2">
        {!s.enabled && <Button onClick={() => setModal("enrol")}>Set up two-factor</Button>}
        {s.enabled && <Button variant="secondary" onClick={() => setModal("renew")}>Get new backup codes</Button>}
        {s.enabled && !s.required && <Button variant="ghost" onClick={() => setModal("disable")}>Turn off</Button>}
      </div>
      {s.enabled && s.required && <p className="text-xs text-fg-subtle">Your role must keep this on. If you lose your phone and backup codes, another administrator can reset it for you.</p>}

      {modal === "enrol" && <Enrol onClose={() => setModal(null)} />}
      {modal === "disable" && <CodeModal title="Turn off two-factor sign-in?" description="Your account will be protected by your password alone." needPassword submitLabel="Turn off" onClose={() => setModal(null)} onSubmit={async (password, code) => { await disable.mutateAsync({ password, code }); toast.success("Two-factor sign-in is off"); setModal(null); }} />}
      {modal === "renew" && !newCodes && <CodeModal title="Get new backup codes" description="Your old backup codes will stop working." submitLabel="Get new codes" onClose={() => setModal(null)} onSubmit={async (_, code) => { setNewCodes((await renew.mutateAsync(code)).backupCodes); }} />}
      {modal === "renew" && newCodes && <Modal open onClose={() => undefined} title="Your new backup codes"><BackupCodes codes={newCodes} onDone={() => { setNewCodes(null); setModal(null); }} /></Modal>}
    </CardContent></Card>
  );
}
