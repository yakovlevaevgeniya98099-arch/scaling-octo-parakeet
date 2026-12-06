/* ToolLens 3.0 — офлайн-оболочка.
   Исправление 2.3.1: навигации кэшируются по своему URL; ответы с ошибкой не кэшируются;
   офлайн-фолбэк отдаёт index.html только для маршрутов приложения. */

const CACHE_VERSION = "toollens-v3-2026-12-06T08:19:41.592Z";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./probe.html",
  "./install-check.html",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("toollens-") && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "GET_VERSION" && event.source) event.source.postMessage({ type: "VERSION", version: CACHE_VERSION });
});

function isAppRoute(url) {
  const path = url.pathname;
  return path.endsWith("/") || path.endsWith("/index.html") || path === "/";
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            const key = url.pathname + url.search;
            caches.open(CACHE_VERSION).then((cache) => {
              cache.put(request, copy).catch(() => {});
              if (isAppRoute(url)) cache.put("./index.html", response.clone()).catch(() => {});
            }).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request, { ignoreSearch: true });
          if (exact) return exact;
          if (isAppRoute(url)) {
            const shell = await caches.match("./index.html");
            if (shell) return shell;
          }
          return new Response("Офлайн: этой страницы нет в кэше.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy).catch(() => {})).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
