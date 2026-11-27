// Qonaq service worker: keeps the app shell and trip packs available offline (Kolsay has no stable signal).
const CACHE = "qonaq-v2";

// Precache the shell AND the hashed build assets referenced by index.html,
// so the very first visit is enough to work offline later.
async function precache() {
  const c = await caches.open(CACHE);
  const res = await fetch("/", { cache: "no-store" });
  const html = await res.clone().text();
  await c.put("/", res);
  const assets = Array.from(new Set(html.match(/\/assets\/[^"')\s]+/g) || []));
  await c.addAll([...assets, "/manifest.webmanifest", "/icon.svg"]);
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache());
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname === "/api/events") return;

  // Pages and booking data: network first, fall back to cache.
  if (req.mode === "navigate" || url.pathname.startsWith("/api/bookings/") || url.pathname === "/api/providers") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === "navigate" ? "/" : req, copy));
          return res;
        })
        .catch(() => caches.match(req.mode === "navigate" ? "/" : req).then((r) => r || Response.error())),
    );
    return;
  }

  // Static assets: cache first.
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
  }
});
