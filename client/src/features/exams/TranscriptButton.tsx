import { useState } from "react";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/toast";
import { downloadFile } from "@/lib/download";
import { getErrorMessage } from "@/utils/getErrorMessage";

/** Official transcript (all published terms) as a PDF. */
export function TranscriptButton({ studentId }: { studentId: string }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await downloadFile(`/report-cards/${studentId}/transcript`, undefined, "Transcript.pdf");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="secondary" onClick={go} loading={busy}>
      <FileDown className="h-4 w-4" aria-hidden="true" /> Transcript
    </Button>
  );
}
