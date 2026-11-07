import { useState } from "react";
import { CheckCircle2, PenLine, ShieldAlert } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/toast";
import { formatDay } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { reportCardApi } from "@/api/reportCardApi";
import { SignatureModal, useMySignature } from "./SignatureModal";

export interface CardSignature { as: "classTeacher" | "principal"; title: string; name: string; at: string; valid: boolean; mine: boolean }
interface Props {
  studentId: string; academicYearId: string; termId: string;
  signatures: CardSignature[]; signAs: ("classTeacher" | "principal")[]; verifyCode?: string | null;
  onChanged: () => void;
}
const TITLE = { classTeacher: "Class teacher", principal: "Principal" } as const;

/** The signatures on a report card, and the buttons to sign it or take your signature back. */
export function SignPanel({ studentId, academicYearId, termId, signatures, signAs, verifyCode, onChanged }: Props) {
  const t = useT();
  const mine = useMySignature(signAs.length > 0);
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const body = (as: string) => ({ academicYearId, termId, as });

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setError("");
    try { await fn(); toast.success(t(done)); onChanged(); } catch (err) { setError(getErrorMessage(err)); } finally { setBusy(false); }
  };
  const outdated = signatures.some((s) => !s.valid);

  if (signatures.length === 0 && signAs.length === 0) return null;
  return (
    <section aria-labelledby="sig-h" className="mt-5 space-y-3 rounded-card border border-line p-4">
      <h3 id="sig-h" className="flex items-center gap-2 text-sm font-semibold text-fg"><PenLine className="h-4 w-4" aria-hidden="true" /> {t("Signatures")}</h3>
      {error && <Alert type="error">{error}</Alert>}
      {outdated && <Alert type="warning">{t("The marks or comments changed after someone signed, so that signature no longer counts. It needs to be signed again.")}</Alert>}
      <ul className="space-y-1.5 text-sm">
        {signatures.map((s) => (
          <li key={s.as} className="flex flex-wrap items-center gap-2">
            {s.valid ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" /> : <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />}
            <span className="text-fg">{t(s.title)}: {s.name}</span><span className="text-fg-subtle">· {formatDay(s.at)}</span>
            {!s.valid && <Badge tone="warning">{t("needs signing again")}</Badge>}
            {s.mine && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => reportCardApi.unsign(studentId, body(s.as)), "Signature withdrawn")}>{t("Withdraw")}</Button>}
          </li>
        ))}
      </ul>
      {signAs.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {mine.data && !mine.data.has && <Button size="sm" variant="secondary" onClick={() => setSetup(true)}>{t("Add my signature first")}</Button>}
          {mine.data?.has && signAs.map((as) => {
            const existing = signatures.find((s) => s.as === as);
            return <Button key={as} size="sm" loading={busy} disabled={Boolean(existing?.valid)} onClick={() => void run(() => reportCardApi.sign(studentId, body(as)), "Report card signed")}>{existing?.valid ? t("Signed as {title}", { title: t(TITLE[as]) }) : t(existing ? "Sign again as {title}" : "Sign as {title}", { title: t(TITLE[as]) })}</Button>;
          })}
          {mine.data?.has && <Button size="sm" variant="ghost" onClick={() => setSetup(true)}>{t("My signature")}</Button>}
        </div>
      )}
      {verifyCode && signatures.some((s) => s.valid) && <p className="text-xs text-fg-subtle">{t("Verification code printed on the card")}: <span className="font-mono text-fg">{verifyCode}</span></p>}
      <SignatureModal open={setup} onClose={() => setSetup(false)} />
    </section>
  );
}
