import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { ChannelPrefs } from "@/types/notifications";
import { usePreferences, useSavePreferences } from "./hooks";

export function PreferencesPanel() {
  const { data, isLoading, isError } = usePreferences();
  const save = useSavePreferences();
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string>();

  useEffect(() => { if (data) setPhone(data.phone); }, [data?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !data) return <Alert type="error">Couldn&apos;t load your preferences. Please refresh.</Alert>;

  const toggle = (id: string, channel: keyof ChannelPrefs, value: boolean) =>
    save.mutate({ preferences: { [id]: { [channel]: value } } }, { onError: (e) => toast.error(getErrorMessage(e)) });

  const savePhone = () => {
    setPhoneError(undefined);
    save.mutate(
      { phone },
      {
        onSuccess: () => toast.success("Phone number saved"),
        onError: (e) => setPhoneError(getErrorMessage(e)),
      }
    );
  };

  return (
    <div className="space-y-6">
      {!data.emailAvailable && (
        <Alert type="warning">Email delivery isn&apos;t set up for this school yet, so email alerts won&apos;t be sent. In-app alerts still work.</Alert>
      )}

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div>
            <h2 className="font-display text-base font-medium text-fg">Text messages</h2>
            <p className="text-sm text-fg-muted">
              {data.smsAvailable
                ? "Add your mobile number to get urgent alerts by SMS. Switch SMS on per topic below."
                : "SMS alerts aren't switched on for this school yet. You can save your number now and turn topics on when they are."}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <TextField
              label="Mobile number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0803 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={phoneError}
              hint={data.phone && !data.phoneUsable ? "This number doesn't look right. Please update it." : undefined}
              className="sm:max-w-xs"
            />
            <Button variant="secondary" onClick={savePhone} loading={save.isPending && save.variables?.phone !== undefined} disabled={phone === data.phone}>
              Save number
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <h2 className="font-display text-base font-medium text-fg">What you hear about, and how</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <caption className="sr-only">Notification channels for each topic</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-fg-subtle">
                  <th scope="col" className="py-2 pr-4 font-medium">Topic</th>
                  <th scope="col" className="w-20 px-2 py-2 text-center font-medium">In app</th>
                  <th scope="col" className="w-20 px-2 py-2 text-center font-medium">Email</th>
                  <th scope="col" className="w-20 px-2 py-2 text-center font-medium">SMS</th>
                </tr>
              </thead>
              <tbody>
                {data.categories.map((c) => (
                  <tr key={c.id} className="border-b border-line last:border-0">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">
                      <span className="block font-medium text-fg">{c.label}</span>
                      <span className="block text-xs text-fg-subtle">{c.description}</span>
                    </th>
                    {(["inApp", "email", "sms"] as const).map((ch) => (
                      <td key={ch} className="px-2 py-3">
                        <div className="flex justify-center">
                          <Switch
                            aria-label={`${c.label} by ${ch === "inApp" ? "in-app notification" : ch}`}
                            checked={c.channels[ch]}
                            disabled={save.isPending}
                            onCheckedChange={(v) => toggle(c.id, ch, v)}
                          />
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
