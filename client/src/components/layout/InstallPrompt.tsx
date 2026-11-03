import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

const KEY = "ih-install-dismissed";
interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
const dismissedBefore = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/**
 * Offers to put the app on the home screen. Chrome and Edge (Android and desktop) give us a real install button;
 * iPhone's Safari has none, so we show how to do it by hand. Hidden once installed or dismissed.
 */
export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [hidden, setHidden] = useState(() => dismissedBefore() || standalone());
  const [ios] = useState(() => isIos());

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const onInstalled = () => setHidden(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (hidden || (!event && !ios)) return null;
  const dismiss = () => { setHidden(true); try { localStorage.setItem(KEY, "1"); } catch { /* it will just ask again next time */ } };
  const install = async () => { if (!event) return; await event.prompt(); const { outcome } = await event.userChoice; if (outcome === "accepted") setHidden(true); setEvent(null); };

  return (
    <section aria-label="Install the app" className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-soft">
      <span className="rounded-full bg-accent-soft p-2 text-accent-strong"><Download className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-fg">Add Ivory Hall to your home screen</p>
        <p className="text-fg-muted">
          {event ? "Opens like an app, loads faster, and works better on a weak connection." : (<>Tap <Share className="inline h-4 w-4 align-text-bottom" aria-label="Share" /> in Safari, then &ldquo;Add to Home Screen&rdquo;.</>)}
        </p>
      </div>
      {event && <Button size="sm" onClick={() => void install()}>Install</Button>}
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="rounded-control p-2 text-fg-subtle hover:bg-sunken hover:text-fg"><X className="h-4 w-4" aria-hidden="true" /></button>
    </section>
  );
}
