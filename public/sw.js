/* IHS Attendance service worker.
 * - Static assets (/_next/static, icons, wasm, pdfjs): cache-first (content-hashed or versioned).
 * - Public non-auth pages (/, /status): network-first, falling back to cached copy or /offline.
 * - Authenticated, API, and redirecting routes (/portal, /login, /dashboard, /scan, /d, /s):
 *   pass straight through to the browser so redirects never break on iOS/Safari/in-app browsers.
 */
const VERSION = "v3";
const STATIC = `static-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const PRECACHE = ["/offline", "/icons/icon-192.png", "/ihs-logo.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC)
      .then((c) => Promise.allSettled(PRECACHE.map((url) => c.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isStatic =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/wasm/") ||
    url.pathname.startsWith("/pdfjs/") ||
    url.pathname === "/pdf.worker.min.mjs" ||
    url.pathname === "/ihs-logo.png" ||
    url.pathname.startsWith("/avatars/");

  if (isStatic) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok && res.type === "basic") caches.open(STATIC).then((c) => c.put(request, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Only handle public static-shell navigations offline; never intercept auth/portal/redirecting routes.
  const isPublicPage = url.pathname === "/status" || url.pathname === "/offline";
  if (request.mode === "navigate" && isPublicPage) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && !res.redirected && res.type === "basic") caches.open(PAGES).then((c) => c.put(request, res.clone()));
          return res;
        })
        .catch(async () => {
          const hit = (await caches.match(request)) || (await caches.match("/offline"));
          return hit || new Response("You are offline. Please check your internet connection.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }),
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = { title: "IHS Attendance", body: "", url: "/portal", tag: "ihs-push" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag,
      data: { url: data.url || "/portal" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/portal";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ("focus" in c && c.url.includes(self.location.origin)) {
          return c.focus().then(() => ("navigate" in c ? c.navigate(target) : c));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
