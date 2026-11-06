import { useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TextField } from "@/components/ui/TextField";
import { financeApi } from "@/api/financeApi";
import { formatCurrency } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { getRegion } from "@/lib/region";

interface Props {
  open: boolean;
  onClose: () => void;
  invoice: { _id: string; invoiceNumber: string; balance: number; dueNow?: number } | null;
  currency?: string;
  minimum?: number;
}

/** Pay all of an invoice or part of it, then hand over to Paystack's secure checkout. */
export function PayOnlineModal({ open, onClose, invoice, currency = getRegion().currency, minimum = 100 }: Props) {
  const t = useT();
  const [mode, setMode] = useState<"full" | "due" | "part">("full");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setMode("full"); setAmount(""); setError(undefined); setBusy(false); } }, [open]);
  if (!invoice) return null;

  const balance = invoice.balance;
  // On a payment plan: what should have been paid by today (offered only when it is less than the whole balance).
  const dueNow = invoice.dueNow && invoice.dueNow > 0 && invoice.dueNow < balance - 0.004 ? invoice.dueNow : undefined;
  const floor = Math.min(minimum, balance);
  const go = async () => {
    setError(undefined);
    let value: number | undefined;
    if (mode === "due") value = dueNow;
    if (mode === "part") {
      value = Number(amount);
      if (!Number.isFinite(value) || value <= 0) return setError(t("Enter how much you want to pay"));
      if (value < floor) return setError(t("The smallest online payment is {amount}", { amount: formatCurrency(floor, currency) }));
      if (value > balance) return setError(t("That's more than the balance of {amount}", { amount: formatCurrency(balance, currency) }));
    }
    setBusy(true);
    try {
      const { data } = await financeApi.payOnline(invoice._id, value);
      window.location.assign(data.authorizationUrl); // leave for Paystack; they send the parent back to us
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("Pay {number}", { number: invoice.invoiceNumber })}
      description={t("Outstanding balance: {amount}", { amount: formatCurrency(balance, currency) })}
      footer={<><Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button><Button onClick={go} loading={busy}><Lock className="h-4 w-4" aria-hidden="true" /> {t("Continue to secure payment")}</Button></>}
    >
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        <fieldset className="space-y-2">
          <legend className="sr-only">{t("How much would you like to pay?")}</legend>
          <label className="flex cursor-pointer items-center gap-3 rounded-control border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40">
            <input type="radio" name="mode" checked={mode === "full"} onChange={() => setMode("full")} className="h-4 w-4 accent-[var(--color-primary)]" />
            <span className="text-sm"><span className="font-medium text-fg">{t("Pay the full balance")}</span> <span className="text-fg-muted">· {formatCurrency(balance, currency)}</span></span>
          </label>
          {dueNow !== undefined && (
            <label className="flex cursor-pointer items-center gap-3 rounded-control border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40">
              <input type="radio" name="mode" checked={mode === "due"} onChange={() => setMode("due")} className="h-4 w-4 accent-[var(--color-primary)]" />
              <span className="text-sm"><span className="font-medium text-fg">{t("Pay what's due now")}</span> <span className="text-fg-muted">· {formatCurrency(dueNow, currency)}</span></span>
            </label>
          )}
          {balance > floor && (
            <label className="flex cursor-pointer items-center gap-3 rounded-control border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40">
              <input type="radio" name="mode" checked={mode === "part"} onChange={() => setMode("part")} className="h-4 w-4 accent-[var(--color-primary)]" />
              <span className="text-sm font-medium text-fg">{t("Pay part now")}</span>
            </label>
          )}
        </fieldset>
        {mode === "part" && (
          <TextField label={t("Amount")} type="number" inputMode="decimal" min={floor} max={balance} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)}
            hint={t("Between {min} and {max}.", { min: formatCurrency(floor, currency), max: formatCurrency(balance, currency) })} />
        )}
        <p className="text-xs text-fg-subtle">{t("You'll be taken to Paystack to pay by card, bank transfer or USSD. We never see or store your card details. Your receipt is issued as soon as the payment is confirmed.")}</p>
      </div>
    </Modal>
  );
}
