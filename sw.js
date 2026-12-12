// 오프라인용 서비스 워커: 앱 파일과 여행 데이터를 캐시해 두고,
// 온라인이면 항상 최신 파일을 먼저 받고(network-first), 안 되면 캐시를 쓴다.
const CACHE = "cm2026-v114";
const ASSETS = [
  "./",
  "index.html",
  "css/style.css",
  "js/store.js",
  "js/app.js",
  "config.js",
  "data/trip.json",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 날씨·Firebase 등 외부 요청은 그대로
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = () => cache.match(req, { ignoreSearch: true });
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000); // 느린 해외 데이터면 4초 뒤 캐시 사용
        const res = await fetch(req.mode === "navigate" ? req.url : req, { cache: "no-cache", signal: ctrl.signal });
        clearTimeout(timer);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        return (await cached()) || Response.error();
      }
    })
  );
});
