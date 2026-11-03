/* Ivory Hall service worker.
 *
 * What it does: makes the app open instantly and still open with no signal, by keeping the app's own files
 * (scripts, styles, fonts, icons) on the device.
 *
 * What it deliberately does NOT do: it never stores anything from the API. Student records, fees, messages and
 * every other piece of personal data always come fresh from the server and are never written to the device's
 * cache, so a shared or lost phone can't leak them.
 */
const SHELL = "ih-shell-v1";      // the page that boots the app, plus the offline notice
const ASSETS = "ih-assets-v1";    // fingerprinted files that never change
const MAX_ASSETS = 150;           // keep storage modest on small phones

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/offline.html", "/favicon.svg"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL && key !== ASSETS) await caches.delete(key); // old versions
    await self.clients.claim();
  })());
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]); // oldest first
}

// Pages: always try the network first (so a new release is picked up at once); with no signal, fall back to the
// last app page we saw, or the offline notice if this device has never loaded the app.
async function page(request) {
  try {
    const fresh = await fetch(request);
    if (fresh.ok && fresh.headers.get("content-type")?.includes("text/html")) (await caches.open(SHELL)).put("/app-shell", fresh.clone());
    return fresh;
  } catch {
    return (await caches.match("/app-shell")) || (await caches.match("/offline.html")) || Response.error();
  }
}

// Fingerprinted files never change, so a saved copy is always right: serve it instantly and skip the network.
async function asset(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) { cache.put(request, fresh.clone()); trim(ASSETS, MAX_ASSETS); }
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                 // other sites (payments, images): not ours
  if (url.pathname.startsWith("/api/")) return;                    // personal data: network only, never cached
  if (req.mode === "navigate") return void event.respondWith(page(req));
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || url.pathname === "/favicon.svg") return void event.respondWith(asset(req));
});
