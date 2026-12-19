const CACHE = "tlschool-shell-15";
const scope = new URL("./", self.location.href);
const core = [
  "./",
  "./index.html",
  "./style.css?v=15",
  "./script.js?v=15",
  "./data.js?v=5",
  "./manifest.webmanifest?v=15",
  "./pwa-icon.png",
  "./mark.svg",
  "./student.webp",
  "./fonts/manrope-latin-wght-normal.woff2",
  "./fonts/manrope-cyrillic-wght-normal.woff2",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE);
      await c.addAll(
        core.map((p) => new Request(new URL(p, scope), { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("tlschool-shell-") && k !== CACHE)
          await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const r = e.request,
    u = new URL(r.url);
  if (
    r.method !== "GET" ||
    u.origin !== scope.origin ||
    !u.pathname.startsWith(scope.pathname)
  )
    return;
  if (r.mode === "navigate") {
    e.respondWith(
      (async () => {
        try {
          return await fetch(r);
        } catch {
          const c = await caches.open(CACHE);
          return (
            (await c.match(new URL("./index.html", scope))) ||
            new Response(
              "<meta charset=utf-8><h1>Нет подключения</h1><p>Откройте TLSchool при наличии сети.</p>",
              { headers: { "Content-Type": "text/html;charset=utf-8" } },
            )
          );
        }
      })(),
    );
    return;
  }
  if (!core.some((p) => new URL(p, scope).href === u.href)) return;
  e.respondWith(
    (async () => {
      try {
        const response = await fetch(r);
        if (response.ok) {
          const c = await caches.open(CACHE);
          await c.put(r, response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match(r);
        return cached || Response.error();
      }
    })(),
  );
});
