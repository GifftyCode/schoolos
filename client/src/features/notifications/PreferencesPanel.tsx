import { useRichT, useT } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { Checkbox } from "@/components/ui/Checkbox";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { toast } from "@/components/ui/toast";
import { getErrorMessage } from "@/utils/getErrorMessage";
import type { ChannelPrefs } from "@/types/notifications";
import { usePreferences, useSavePreferences } from "./hooks";

export function PreferencesPanel() {
  const t = useT();
  const rich = useRichT();
  const { data, isLoading, isError } = usePreferences();
  const save = useSavePreferences();
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string>();

  useEffect(() => { if (data) setPhone(data.phone); }, [data?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !data) return <Alert type="error">{t("Couldn't load your preferences. Please refresh.")}</Alert>;

  const toggle = (id: string, channel: keyof ChannelPrefs, value: boolean) =>
    save.mutate({ preferences: { [id]: { [channel]: value } } }, { onError: (e) => toast.error(getErrorMessage(e)) });

  const savePhone = () => {
    setPhoneError(undefined);
    save.mutate(
      { phone },
      {
        onSuccess: () => toast.success(t("Phone number saved")),
        onError: (e) => setPhoneError(getErrorMessage(e)),
      }
    );
  };

  const consent = (agree: boolean) =>
    save.mutate({ whatsappConsent: agree }, { onSuccess: () => toast.success(t(agree ? "WhatsApp messages are on" : "WhatsApp messages are off")), onError: (e) => toast.error(getErrorMessage(e)) });
  const channels = (["inApp", "email", "sms", ...(data.whatsappAvailable || data.whatsappConsent ? ["whatsapp"] : [])] as const) as readonly (keyof ChannelPrefs)[];
  const NAME: Record<keyof ChannelPrefs, string> = { inApp: "In app", email: "Email", sms: "SMS", whatsapp: "WhatsApp" };

  return (
    <div className="space-y-6">
      {!data.emailAvailable && (
        <Alert type="warning">{t("Email delivery isn't set up for this school yet, so email alerts won't be sent. In-app alerts still work.")}</Alert>
      )}

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div>
            <h2 className="font-display text-base font-medium text-fg">{t("Text messages")}</h2>
            <p className="text-sm text-fg-muted">
              {data.smsAvailable
                ? t("Add your mobile number to get urgent alerts by SMS. Switch SMS on per topic below.")
                : t("SMS alerts aren't switched on for this school yet. You can save your number now and turn topics on when they are.")}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <TextField
              label={t("Mobile number")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0803 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              error={phoneError}
              hint={data.phone && !data.phoneUsable ? t("This number doesn't look right. Please update it.") : undefined}
              className="sm:max-w-xs"
            />
            <Button variant="secondary" onClick={savePhone} loading={save.isPending && save.variables?.phone !== undefined} disabled={phone === data.phone}>
              {t("Save number")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {data.whatsappAvailable && (
        <Card>
          <CardContent className="space-y-3 pt-6">
            <div>
              <h2 className="font-display text-base font-medium text-fg">WhatsApp</h2>
              <p className="text-sm text-fg-muted">{t("Get the school's updates on WhatsApp, where you already are. It's optional and you stay in control.")}</p>
            </div>
            <Checkbox
              checked={data.whatsappConsent}
              disabled={save.isPending || (!data.whatsappConsent && !data.phoneUsable)}
              onCheckedChange={(v) => consent(v === true)}
              label={t("Yes, message me on WhatsApp")}
              description={data.phoneUsable ? <>{rich("The school will message {phone} about the topics you choose below. Reply STOP to any message, or untick this box, to stop them at any time.", { phone: <strong className="text-fg">{data.phone}</strong> })}</> : t("Add and save your mobile number above first. WhatsApp messages go to that number.")}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-6">
          <h2 className="font-display text-base font-medium text-fg">{t("What you hear about, and how")}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <caption className="sr-only">{t("Notification channels for each topic")}</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-fg-subtle">
                  <th scope="col" className="py-2 pr-4 font-medium">{t("Topic")}</th>
                  {channels.map((ch) => <th key={ch} scope="col" className="w-20 px-2 py-2 text-center font-medium">{t(NAME[ch])}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.categories.map((c) => (
                  <tr key={c.id} className="border-b border-line last:border-0">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">
                      <span className="block font-medium text-fg">{t(c.label)}</span>
                      <span className="block text-xs text-fg-subtle">{t(c.description)}</span>
                    </th>
                    {channels.map((ch) => (
                      <td key={ch} className="px-2 py-3">
                        <div className="flex justify-center">
                          <Switch
                            aria-label={t("{topic} by {channel}", { topic: t(c.label), channel: t(ch === "inApp" ? "in-app notification" : ch === "whatsapp" ? "WhatsApp" : ch) })}
                            checked={c.channels[ch]}
                            disabled={save.isPending || (ch === "whatsapp" && !data.whatsappConsent)}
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
