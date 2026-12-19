// Knot Explorer service worker. Generated at build by vite.config.ts:
// VERSION and FILES are filled in for each deploy. Cache-first for the app's own
// files; a new version installs in the background and waits until the page asks
// it to take over (the Reload button), so nobody is reloaded mid-edit.
const VERSION = __VERSION__;
const FILES = __FILES__;
const CACHE = `knot-explorer-${VERSION}`;
const scope = new URL(self.registration.scope);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new URL(f, scope).href))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("knot-explorer-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (req.mode === "navigate") {
    // the app shell, whatever the query or hash; fall back to the network if not cached
    event.respondWith(caches.open(CACHE).then((c) => c.match(new URL("index.html", scope).href, { ignoreVary: true })).then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true, ignoreVary: true })).then((r) => r || fetch(req)));
});
