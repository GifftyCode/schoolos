/**
 * Lets the app open instantly and with no signal (see public/sw.js). Only in production builds: in development a
 * service worker would serve stale files and confuse every change, so any leftover one is removed instead.
 */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD) {
    void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister())).catch(() => undefined);
    return;
  }
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* the app works the same without it */
    });
  });
}
