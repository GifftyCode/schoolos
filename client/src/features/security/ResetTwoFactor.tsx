import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { twoFactorApi } from "@/api/authApi";
import { usePeople } from "@/features/privacy/hooks";
import { getErrorMessage } from "@/utils/getErrorMessage";

/** For an administrator helping someone who lost their phone and their backup codes. */
export function ResetTwoFactor() {
  const [q, setQ] = useState("");
  const people = usePeople(q);
  const reset = (id: string, name: string) => {
    if (!window.confirm(`Reset two-factor sign-in for ${name}? They'll be signed out everywhere and will set it up again at their next sign-in.`)) return;
    twoFactorApi.reset(id).then((r) => toast.success(r.message ?? "Reset"), (e) => toast.error(getErrorMessage(e)));
  };
  return (
    <Card><CardContent className="space-y-3">
      <h2 className="font-display text-lg font-medium text-fg">Help someone who lost their phone</h2>
      <Alert type="info">Check you're really speaking to them first (call them, or see them in person). Resetting signs them out of every device.</Alert>
      <TextField label="Find a person" value={q} onChange={(e) => setQ(e.target.value)} hint="Type at least 2 letters of their name or email." />
      {(people.data ?? []).length > 0 && (
        <ul className="divide-y divide-line">
          {people.data!.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="font-medium text-fg">{p.name}</span> <span className="text-fg-subtle">{p.email}</span></span>
              <Button size="sm" variant="secondary" aria-label={`Reset two-factor for ${p.name}`} onClick={() => reset(p.id, p.name)}>Reset two-factor</Button>
            </li>
          ))}
        </ul>
      )}
    </CardContent></Card>
  );
}
