import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, XCircle, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { financeApi } from "@/api/financeApi";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { useRichT, useT } from "@/lib/i18n";

interface Result { status: "pending" | "processing" | "paid" | "failed" | "review"; amount: number; currency: string; receiptNumber: string | null; invoice: { number: string }; review: string | null }

const POLL_MS = 3000;
const MAX_POLLS = 10; // the webhook usually beats us; if not, we keep asking for ~30 seconds

/** Where Paystack sends the parent back to. We never trust the redirect itself: we ask the server to confirm. */
export default function PaymentCompletePage() {
  const t = useT();
  const rich = useRichT();
  const [params] = useSearchParams();
  const reference = params.get("reference") || params.get("trxref");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string>();
  const [gaveUp, setGaveUp] = useState(false);
  const polls = useRef(0);

  useEffect(() => {
    if (!reference) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const { data } = await financeApi.verifyOnline(reference);
        if (cancelled) return;
        setResult(data.payment);
        const waiting = data.payment.status === "pending" || data.payment.status === "processing";
        if (waiting && ++polls.current < MAX_POLLS) timer = setTimeout(check, POLL_MS);
        else if (waiting) setGaveUp(true);
      } catch (err) {
        if (!cancelled) setError(getErrorMessage(err));
      }
    };
    void check();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [reference]);

  const waiting = result && (result.status === "pending" || result.status === "processing") && !gaveUp;

  let body;
  if (!reference) body = <Alert type="warning">{t("We couldn't find a payment to check. If you just paid, open Fees to see your balance.")}</Alert>;
  else if (error) body = <Alert type="error">{error}</Alert>;
  else if (!result || waiting) body = (
    <div role="status" aria-live="polite" className="flex items-center gap-3 text-sm text-fg-muted">
      <Clock className="h-5 w-5" aria-hidden="true" /> {t(result ? "Waiting for your bank to confirm the payment…" : "Confirming your payment…")}
      {!result && <Skeleton className="h-4 w-32" />}
    </div>
  );
  else if (result.status === "paid") body = (
    <div role="status" className="space-y-3">
      <div className="flex items-center gap-3"><CheckCircle2 className="h-7 w-7 text-success" aria-hidden="true" /><h2 className="font-display text-xl font-medium text-fg">{t("Payment received")}</h2></div>
      <p className="text-sm text-fg-muted">
        {rich("Thank you. We received {amount} towards invoice {number}.", { amount: <strong className="text-fg">{formatCurrency(result.amount, result.currency)}</strong>, number: result.invoice.number })}
        {result.receiptNumber && <> {rich("Your receipt number is {receipt}.", { receipt: <strong className="text-fg">{result.receiptNumber}</strong> })}</>}
      </p>
      {result.review === "overpaid" && <Alert type="info">{t("The invoice was settled while you were paying, so the school will refund or credit the extra amount.")}</Alert>}
    </div>
  );
  else if (result.status === "failed") body = (
    <div role="status" className="space-y-3">
      <div className="flex items-center gap-3"><XCircle className="h-7 w-7 text-danger" aria-hidden="true" /><h2 className="font-display text-xl font-medium text-fg">{t("Payment didn't go through")}</h2></div>
      <p className="text-sm text-fg-muted">{t("You haven't been charged for this attempt. You can try again from your Fees page.")}</p>
    </div>
  );
  else if (result.status === "review") body = (
    <div role="status" className="space-y-3">
      <div className="flex items-center gap-3"><AlertTriangle className="h-7 w-7 text-warning" aria-hidden="true" /><h2 className="font-display text-xl font-medium text-fg">{t("We're checking your payment")}</h2></div>
      <p className="text-sm text-fg-muted">{rich("Your payment reached us but needs a quick look from the bursar before it shows on your invoice. If you were charged, you won't lose that money. Please contact the school office and quote reference {reference}.", { reference: <strong className="text-fg">{reference}</strong> })}</p>
    </div>
  );
  else body = (
    <div role="status" className="space-y-3">
      <div className="flex items-center gap-3"><Clock className="h-7 w-7 text-warning" aria-hidden="true" /><h2 className="font-display text-xl font-medium text-fg">{t("Still confirming")}</h2></div>
      <p className="text-sm text-fg-muted">{t("Your bank hasn't confirmed this payment yet. If you were charged, it will appear on your invoice automatically, usually within a few minutes, and you'll get a notification.")}</p>
    </div>
  );

  return (
    <>
      <PageHeader title="Payment" description="The result of your online fee payment." />
      <Card className="max-w-xl"><CardContent className="space-y-5 pt-6">
        {body}
        <Button asChild variant="secondary"><Link to="/dashboard/fees">{t("Back to Fees")}</Link></Button>
      </CardContent></Card>
    </>
  );
}
