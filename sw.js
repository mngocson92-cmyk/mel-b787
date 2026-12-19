// Service worker: offline cache. VERSION is replaced at build time.
const VERSION = 'mel-fac335bf8a-080ecc24be70';
const CORE = ["./", "index.html", "app.css", "app.js", "manifest.webmanifest", "data/db.json", "vendor/pdf.min.mjs", "vendor/pdf.worker.min.mjs", "icons/icon-192.png", "icons/icon-180.png", "icons/icon-512.png", "img/pmm/PML-B787-1.png", "img/pmm/PML-B787-100.png", "img/pmm/PML-B787-101.png", "img/pmm/PML-B787-102.png", "img/pmm/PML-B787-103.png", "img/pmm/PML-B787-104.png", "img/pmm/PML-B787-105.png", "img/pmm/PML-B787-106.png", "img/pmm/PML-B787-107.png", "img/pmm/PML-B787-108.png", "img/pmm/PML-B787-109.png", "img/pmm/PML-B787-110.png", "img/pmm/PML-B787-111.png", "img/pmm/PML-B787-112.png", "img/pmm/PML-B787-113.png", "img/pmm/PML-B787-114.png", "img/pmm/PML-B787-115.png", "img/pmm/PML-B787-116.png", "img/pmm/PML-B787-117.png", "img/pmm/PML-B787-118.png", "img/pmm/PML-B787-119.png", "img/pmm/PML-B787-120.png", "img/pmm/PML-B787-121.png", "img/pmm/PML-B787-122.png", "img/pmm/PML-B787-123.png", "img/pmm/PML-B787-124.png", "img/pmm/PML-B787-125.png", "img/pmm/PML-B787-126.png", "img/pmm/PML-B787-127.png", "img/pmm/PML-B787-128.png", "img/pmm/PML-B787-129.png", "img/pmm/PML-B787-130.png", "img/pmm/PML-B787-131.png", "img/pmm/PML-B787-132.png", "img/pmm/PML-B787-133.png", "img/pmm/PML-B787-134.png", "img/pmm/PML-B787-135.png", "img/pmm/PML-B787-136.png", "img/pmm/PML-B787-137.png", "img/pmm/PML-B787-138.png", "img/pmm/PML-B787-139.png", "img/pmm/PML-B787-140.png", "img/pmm/PML-B787-141.png", "img/pmm/PML-B787-142.png", "img/pmm/PML-B787-143.png", "img/pmm/PML-B787-144.png", "img/pmm/PML-B787-15.png", "img/pmm/PML-B787-16.png", "img/pmm/PML-B787-17.png", "img/pmm/PML-B787-18.png", "img/pmm/PML-B787-19.png", "img/pmm/PML-B787-2.png", "img/pmm/PML-B787-20.png", "img/pmm/PML-B787-21.png", "img/pmm/PML-B787-22.png", "img/pmm/PML-B787-23.png", "img/pmm/PML-B787-24.png", "img/pmm/PML-B787-25.png", "img/pmm/PML-B787-26.png", "img/pmm/PML-B787-27.png", "img/pmm/PML-B787-28.png", "img/pmm/PML-B787-29.png", "img/pmm/PML-B787-3.png", "img/pmm/PML-B787-30.png", "img/pmm/PML-B787-31.png", "img/pmm/PML-B787-32.png", "img/pmm/PML-B787-33.png", "img/pmm/PML-B787-34.png", "img/pmm/PML-B787-35.png", "img/pmm/PML-B787-36.png", "img/pmm/PML-B787-37.png", "img/pmm/PML-B787-38.png", "img/pmm/PML-B787-39.png", "img/pmm/PML-B787-4.png", "img/pmm/PML-B787-40.png", "img/pmm/PML-B787-41.png", "img/pmm/PML-B787-42.png", "img/pmm/PML-B787-43.png", "img/pmm/PML-B787-44.png", "img/pmm/PML-B787-45.png", "img/pmm/PML-B787-46.png", "img/pmm/PML-B787-47.png", "img/pmm/PML-B787-48.png", "img/pmm/PML-B787-49.png", "img/pmm/PML-B787-5.png", "img/pmm/PML-B787-50.png", "img/pmm/PML-B787-51.png", "img/pmm/PML-B787-52.png", "img/pmm/PML-B787-53.png", "img/pmm/PML-B787-54.png", "img/pmm/PML-B787-55.png", "img/pmm/PML-B787-56.png", "img/pmm/PML-B787-57.png", "img/pmm/PML-B787-58.png", "img/pmm/PML-B787-59.png", "img/pmm/PML-B787-60.png", "img/pmm/PML-B787-61.png", "img/pmm/PML-B787-62.png", "img/pmm/PML-B787-63.png", "img/pmm/PML-B787-64.png", "img/pmm/PML-B787-65.png", "img/pmm/PML-B787-66.png", "img/pmm/PML-B787-67.png", "img/pmm/PML-B787-68.png", "img/pmm/PML-B787-69.png", "img/pmm/PML-B787-70.png", "img/pmm/PML-B787-71.png", "img/pmm/PML-B787-72.png", "img/pmm/PML-B787-73.png", "img/pmm/PML-B787-74.png", "img/pmm/PML-B787-75.png", "img/pmm/PML-B787-76.png", "img/pmm/PML-B787-77.png", "img/pmm/PML-B787-78.png", "img/pmm/PML-B787-79.png", "img/pmm/PML-B787-80.png", "img/pmm/PML-B787-81.png", "img/pmm/PML-B787-82.png", "img/pmm/PML-B787-83.png", "img/pmm/PML-B787-84.png", "img/pmm/PML-B787-85.png", "img/pmm/PML-B787-86.png", "img/pmm/PML-B787-87.png", "img/pmm/PML-B787-88.png", "img/pmm/PML-B787-89.png", "img/pmm/PML-B787-90.png", "img/pmm/PML-B787-91.png", "img/pmm/PML-B787-92.png", "img/pmm/PML-B787-93.png", "img/pmm/PML-B787-94.png", "img/pmm/PML-B787-95.png", "img/pmm/PML-B787-96.png", "img/pmm/PML-B787-97.png", "img/pmm/PML-B787-98.png", "img/pmm/PML-B787-99.png"];
const BIG = ['docs/MEL_B787.pdf'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keep = await caches.open(VERSION);
    for (const k of await caches.keys()) {
      if (k === VERSION) continue;
      // carry the big PDF over from an old cache if its file did not change
      if (k.startsWith('mel-')) {
        const old = await caches.open(k);
        for (const b of BIG) { const r = await old.match(b); if (r && !(await keep.match(b)) && k.endsWith('-080ecc24be70')) await keep.put(b, r); }
      }
      await caches.delete(k);
    }
    await self.clients.claim();
    // fetch the original PDF in the background for offline viewing
    for (const b of BIG) { if (!(await keep.match(b))) { try { const r = await fetch(b); if (r.ok) await keep.put(b, r); } catch (err) {} } }
  })());
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const path = url.pathname.slice(self.registration.scope.length - location.origin.length) || 'index.html';
    const hit = await c.match(e.request, { ignoreSearch: true }) || await c.match(path === '' ? 'index.html' : path);
    if (hit) return hit;
    try {
      const r = await fetch(e.request);
      if (r.ok && r.status === 200) c.put(e.request, r.clone());
      return r;
    } catch (err) {
      if (e.request.mode === 'navigate') return (await c.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
