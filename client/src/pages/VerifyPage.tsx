import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDay } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { signatureApi } from "@/api/signatureApi";

/** Public page for checking that a printed report card is genuine and unchanged. */
export default function VerifyPage() {
  const t = useT();
  const { code = "" } = useParams();
  const { data, isLoading, isError } = useQuery({ queryKey: ["verify", code], queryFn: () => signatureApi.verify(code), retry: false, staleTime: 60_000 });

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-12">
      <h1 className="font-display text-2xl text-fg">{t("Check a report card")}</h1>
      <p className="mt-1 text-sm text-fg-muted">{t("Code")}: <span className="font-mono text-fg">{code.toUpperCase()}</span></p>
      <div className="mt-6" aria-live="polite">
        {isLoading && <Skeleton className="h-40 rounded-card" />}
        {isError && <Alert type="error" title={t("Not found")}>{t("We couldn't find a document with that code. Check the code printed on the report card.")}</Alert>}
        {data && (
          <div className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-soft">
            <p className={`flex items-center gap-2 text-lg font-semibold ${data.valid ? "text-success" : "text-danger"}`}>
              {data.valid ? <CheckCircle2 className="h-6 w-6" aria-hidden="true" /> : <XCircle className="h-6 w-6" aria-hidden="true" />}
              {data.valid ? t("This report card is genuine and unchanged.") : t("This report card can't be confirmed.")}
            </p>
            {!data.valid && <Alert type="warning">{t(data.published ? "It has been changed since it was signed, or a signature is missing. Ask the school to confirm." : "It is not currently published by the school. Ask the school to confirm.")}</Alert>}
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t("School")}</dt><dd className="text-fg">{data.school}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t("Student")}</dt><dd className="text-fg">{data.student}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t("Term")}</dt><dd className="text-fg">{data.term}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-fg-subtle">{t("Academic year")}</dt><dd className="text-fg">{data.year}</dd></div>
            </dl>
            <ul className="space-y-1 text-sm">
              {data.signatures.map((s) => (
                <li key={s.title} className="flex items-center gap-2">
                  {s.valid ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" /> : <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />}
                  <span className="text-fg">{t(s.title)}: {s.name}</span><span className="text-fg-subtle">· {formatDay(s.at)}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-fg-subtle">{t("For privacy, only the student's initials are shown.")}</p>
          </div>
        )}
      </div>
    </main>
  );
}
