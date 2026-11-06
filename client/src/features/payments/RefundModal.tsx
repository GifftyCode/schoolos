import { useEffect, useState } from "react";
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
  onDone: () => void;
  /** A recorded payment (partial refunds allowed), or money held at Paystack with no receipt (refunded in full). */
  target: { kind: "payment"; id: string; label: string; refundable: number; online: boolean } | { kind: "held"; id: string; label: string; amount: number } | null;
  currency?: string;
}

export function RefundModal({ open, onClose, onDone, target, currency = getRegion().currency }: Props) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<"paystack" | "manual">("paystack");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !target) return;
    setAmount(target.kind === "payment" ? String(target.refundable) : String(target.amount));
    setReason(""); setError(undefined); setBusy(false);
    setMethod(target.kind === "payment" && !target.online ? "manual" : "paystack");
  }, [open, target]);
  if (!target) return null;

  const max = target.kind === "payment" ? target.refundable : target.amount;
  const submit = async () => {
    setError(undefined);
    const value = Number(amount);
    if (target.kind === "payment" && (!Number.isFinite(value) || value <= 0 || value > max)) return setError(`Enter an amount between 0 and ${formatCurrency(max, currency)}`);
    if (reason.trim().length < 3) return setError("Say why, so there's a record");
    setBusy(true);
    try {
      if (target.kind === "payment") await financeApi.refundPayment(target.id, { amount: value, reason: reason.trim(), method });
      else await financeApi.refundHeld(target.id, { reason: reason.trim() });
      onDone();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Refund"
      description={target.label}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy}>{method === "paystack" ? "Refund through Paystack" : "Record refund"}</Button></>}
    >
      <div className="space-y-4">
        {error && <Alert type="error">{error}</Alert>}
        {target.kind === "payment" ? (
          <>
            <TextField label="Amount to refund" type="number" min="0" max={max} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} hint={`Up to ${formatCurrency(max, currency)} can still be refunded.`} />
            {target.online && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium text-fg">How is it being returned?</legend>
                <label className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40">
                  <input type="radio" name="method" className="mt-1" checked={method === "paystack"} onChange={() => setMethod("paystack")} />
                  <span className="text-sm"><span className="font-medium text-fg">Back to the parent through Paystack</span><span className="block text-xs text-fg-muted">Paystack returns it to the original card or bank account. This can take a few working days.</span></span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft/40">
                  <input type="radio" name="method" className="mt-1" checked={method === "manual"} onChange={() => setMethod("manual")} />
                  <span className="text-sm"><span className="font-medium text-fg">I've returned it another way</span><span className="block text-xs text-fg-muted">Only record it here. No money moves through Paystack.</span></span>
                </label>
              </fieldset>
            )}
          </>
        ) : (
          <Alert type="info">Paystack took {formatCurrency(max, currency)} that was never applied to an invoice. The full amount will be returned to the parent.</Alert>
        )}
        <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Charged twice" hint="Kept on the record and shown to the family." />
      </div>
    </Modal>
  );
}
