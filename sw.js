const CACHE = "burmaldep-shell-v12";
const STATIC_FILES = ["/", "/manifest.webmanifest", "/app-icon.svg", "/offline.html"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(STATIC_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("burmaldep-shell-") && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function networkAndUpdate(request, cache, cacheKey = request) {
  const response = await fetch(request);
  if (response && response.ok && response.type !== "opaque") {
    await cache.put(cacheKey, response.clone());
  }
  return response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match("/");
      const refresh = networkAndUpdate(request, cache, "/").catch(() => null);

      if (cached) {
        event.waitUntil(refresh);
        return cached;
      }

      const fresh = await refresh;
      if (fresh) return fresh;
      return (await cache.match("/offline.html")) || new Response("Нет подключения к интернету.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    })());
    return;
  }

  // Cache same-origin static assets (images, audio, video, fonts, styles, scripts).
  if (/\.(?:avif|webp|png|jpe?g|gif|svg|ico|mp3|mp4|ogg|wav|woff2?|ttf|css|js)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) {
        event.waitUntil(networkAndUpdate(request, cache).catch(() => null));
        return cached;
      }
      try {
        return await networkAndUpdate(request, cache);
      } catch {
        return new Response("", { status: 504, statusText: "Offline asset unavailable" });
      }
    })());
  }
});
